// 面板入口：选采集服务、选直播间、绑定、强制绑定、解绑，显示上报有没有被后端拒绝；只做页面接线，逻辑在 services 里
import { ENVIRONMENTS } from "../tools/environments.js";
import { loadSettings, saveSettings } from "../tools/settings.js";
import { fetchOwnRooms } from "../backend/rooms.js";
import { roomChoices } from "./roomChoices.js";

const versionEl = document.getElementById("version");
const heroTitleEl = document.getElementById("heroTitle");
const heroSubtitleEl = document.getElementById("heroSubtitle");
const stateBadgeEl = document.getElementById("stateBadge");
const environmentSelect = document.getElementById("environment");
const roomSelect = document.getElementById("roomSelect");
const bindRoomBtn = document.getElementById("bindRoom");
const forceBindBtn = document.getElementById("forceBind");
const unbindRoomBtn = document.getElementById("unbindRoom");
const summaryEl = document.getElementById("summary");
const refreshBtn = document.getElementById("refresh");

let settings = await loadSettings(chrome.storage.local);
let roomsResult = { ok: false, error: "还没加载" };
let pickedRoomId = "";   // 下拉里当前选中的房间；点了「绑定直播间」才存进设置
let bindError = "";      // 上一次绑定或解绑失败的原因，成功或换采集服务后清掉
let refusedRoomId = null; // 刚才绑定被后端拒绝的那间直播间（被别的电脑占着）

for (const [key, { label }] of Object.entries(ENVIRONMENTS)) environmentSelect.append(new Option(label, key));
environmentSelect.addEventListener("change", changeEnvironment);
roomSelect.addEventListener("change", () => { pickedRoomId = roomSelect.value; render(); });
bindRoomBtn.addEventListener("click", () => bindRoom(false));
forceBindBtn.addEventListener("click", forceBind);
unbindRoomBtn.addEventListener("click", unbindRoom);
refreshBtn.addEventListener("click", loadRooms);
versionEl.textContent = `v${chrome.runtime.getManifest().version}`;
await loadRooms();

// 用途：向采集服务拉京东我品房间列表，然后重画面板。本机绑着某间时下拉选中它，否则保留下拉里当前选中的（绑定被拒后还要知道运营想绑哪间）
async function loadRooms() {
  roomsResult = await fetchOwnRooms(ENVIRONMENTS[settings.environment].baseUrl);
  if (settings.liveRoomId !== null) pickedRoomId = String(settings.liveRoomId);
  render();
}

// 用途：换采集服务；已绑定时下拉是禁用的，所以走到这里一定是未绑定
async function changeEnvironment() {
  bindError = "";
  refusedRoomId = null;
  pickedRoomId = "";
  settings = await saveSettings(chrome.storage.local, { environment: environmentSelect.value });
  await loadRooms();
}

// 用途：把下拉里选中的房间记为本机负责的直播间：通知后台去绑定（后台会向后端登记），再把结果画出来。force 为真是强制绑定
async function bindRoom(force) {
  heroTitleEl.textContent = "正在绑定…";
  const result = await chrome.runtime.sendMessage({ type: "bind-room", liveRoomId: Number(pickedRoomId), force });
  bindError = result.ok ? "" : failureText(result);
  refusedRoomId = result.status === 409 ? Number(pickedRoomId) : null;
  if (result.ok) settings = result.settings;
  await loadRooms();
}

// 用途：下拉里选中的那间直播间在后端记着的设备码；没选或取不到列表是空串
function pickedRoomHolder() {
  if (!roomsResult.ok || pickedRoomId === "") return "";
  const room = roomsResult.rooms.find((item) => String(item.id) === pickedRoomId);
  return room ? room.pluginDeviceId : "";
}

// 用途：强制绑定（换电脑直播用）：运营确认后，带着 force 把这间被占着的直播间绑到本机
async function forceBind() {
  const name = roomSelect.selectedOptions[0].textContent;
  const tail = pickedRoomHolder().slice(-4);
  if (!window.confirm(`强制绑定「${name}」？\n\n会直接让现在负责这间直播间的设备（尾号 ${tail}）停止采集，改由本机负责。`)) return;
  await bindRoom(true);
}

// 用途：解绑：通知后台（后台先让后端清掉这间直播间的绑定，再清本机设置），再把结果画出来
async function unbindRoom() {
  if (!window.confirm("解绑后本机不再负责这间直播间，确定？")) return;
  heroTitleEl.textContent = "正在解绑…";
  const result = await chrome.runtime.sendMessage({ type: "unbind-room" });
  bindError = result.ok ? "" : failureText(result);
  if (result.ok) { pickedRoomId = ""; refusedRoomId = null; }
  if (result.ok) settings = result.settings;
  await loadRooms();
}

// 用途：把失败的原因说给运营听；被别的电脑占着时带上那台设备的尾号和下一步该做什么
function failureText(result) {
  if (result.status === 409) return `${result.error}（设备尾号 ${result.data.holderDeviceId.slice(-4)}）。如果是你自己的旧电脑，点「强制绑定」接手`;
  return result.error;
}

// 用途：按当前设置、房间列表和刚才的绑定结果重画面板
function render() {
  const environment = ENVIRONMENTS[settings.environment];
  const bound = settings.liveRoomId !== null;
  const boundRoom = roomsResult.ok ? roomsResult.rooms.find((room) => room.id === settings.liveRoomId) : undefined;
  const boundName = boundRoom ? boundRoom.name : bound ? `房间 #${settings.liveRoomId}（不在当前列表里）` : "";
  // 本机以为绑着，后端却记着别的设备：说明被别的电脑强制绑定了
  const takenOver = boundRoom ? boundRoom.pluginDeviceId !== "" && boundRoom.pluginDeviceId !== settings.deviceId : false;
  // 上报播放地址被后端拒绝过（被接手、或房间被删）：后台已不再上报
  const stopped = settings.rejected !== "";
  const pickedIsBound = pickedRoomId !== "" && Number(pickedRoomId) === settings.liveRoomId;
  const refused = refusedRoomId !== null && refusedRoomId === Number(pickedRoomId);
  // 选中的这间被别的电脑占着：绑定按钮置灰，直接亮出「强制绑定」。
  // 被接手的情况多一步：先给「重新绑定」，点了被拒之后才亮出「强制绑定」
  const holder = pickedRoomHolder();
  const occupiedPicked = holder !== "" && holder !== settings.deviceId && !(takenOver && !refused);

  stateBadgeEl.className = `badge ${takenOver || stopped ? "bad" : bound ? "ok" : "off"}`;
  stateBadgeEl.textContent = takenOver ? "已被接管" : stopped ? "已停止上报" : bound ? "已绑定" : "待绑定";
  heroTitleEl.textContent = takenOver ? `已被其他电脑接管：${boundName}` : stopped ? `已停止上报：${boundName}` : bound ? `已绑定：${boundName}` : "等待绑定直播间";
  heroSubtitleEl.textContent = bindError
    || (takenOver
      ? `本机已停止采集。这间直播间现在由另一台设备（尾号 ${boundRoom.pluginDeviceId.slice(-4)}）负责，点「重新绑定」可以夺回来`
      : stopped
        ? `${settings.rejected}。本机已停止上报，重新绑定后恢复`
      : occupiedPicked
        ? `这间直播间正由另一台设备采集（设备尾号 ${holder.slice(-4)}）。如果是你自己的旧电脑，点「强制绑定」接手`
      : bound ? "已向后端登记：这间直播间由本机负责" : "选好采集服务和直播间，点「绑定直播间」");

  roomSelect.replaceChildren(...roomChoices(roomsResult).map((choice) => {
    const option = new Option(choice.label, choice.value);
    option.disabled = choice.disabled;
    return option;
  }));
  roomSelect.value = pickedRoomId;
  environmentSelect.value = settings.environment;
  environmentSelect.disabled = bound;
  bindRoomBtn.disabled = takenOver ? refused : !pickedRoomId || (pickedIsBound && !stopped) || occupiedPicked;
  bindRoomBtn.textContent = takenOver || (stopped && pickedIsBound) ? "重新绑定" : pickedIsBound ? "已绑定" : "绑定直播间";
  unbindRoomBtn.disabled = !bound;
  forceBindBtn.hidden = !occupiedPicked;

  summaryEl.replaceChildren(
    summaryLine("采集服务", `${environment.label} · ${roomsResult.ok ? "连接正常" : "连不上"}`),
    summaryLine("直播间", takenOver ? `${boundName}（已被其他电脑接管）` : stopped ? `${boundName}（已停止上报）` : boundName || "未绑定"),
    summaryLine("可选房间", roomsResult.ok ? `${roomsResult.rooms.length} 间京东我品直播间` : "-"),
  );
}

// 用途：汇总区的一行「标签：内容」
function summaryLine(label, value) {
  const line = document.createElement("div");
  const name = document.createElement("strong");
  name.textContent = `${label}：`;
  line.append(name, value);
  return line;
}
