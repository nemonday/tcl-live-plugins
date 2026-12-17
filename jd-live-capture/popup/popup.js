// 面板入口：选采集服务、选直播间；只做页面接线，逻辑在 lib 里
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
const unbindRoomBtn = document.getElementById("unbindRoom");
const summaryEl = document.getElementById("summary");
const refreshBtn = document.getElementById("refresh");

let settings = await loadSettings(chrome.storage.local);
let roomsResult = { ok: false, error: "还没加载" };
let pickedRoomId = "";   // 下拉里当前选中的房间；点了「绑定直播间」才存进设置

for (const [key, { label }] of Object.entries(ENVIRONMENTS)) environmentSelect.append(new Option(label, key));
environmentSelect.addEventListener("change", changeEnvironment);
roomSelect.addEventListener("change", () => { pickedRoomId = roomSelect.value; render(); });
bindRoomBtn.addEventListener("click", bindRoom);
unbindRoomBtn.addEventListener("click", unbindRoom);
refreshBtn.addEventListener("click", loadRooms);
versionEl.textContent = `v${chrome.runtime.getManifest().version}`;
await loadRooms();

// 用途：向采集服务拉京东我品房间列表，然后重画面板
async function loadRooms() {
  roomsResult = await fetchOwnRooms(ENVIRONMENTS[settings.environment].baseUrl);
  pickedRoomId = settings.liveRoomId === null ? "" : String(settings.liveRoomId);
  render();
}

// 用途：换采集服务；已绑定时下拉是禁用的，所以走到这里一定是未绑定
async function changeEnvironment() {
  settings = await saveSettings(chrome.storage.local, { environment: environmentSelect.value });
  await loadRooms();
}

// 用途：把下拉里选中的房间记为本机负责的直播间
async function bindRoom() {
  settings = await saveSettings(chrome.storage.local, { liveRoomId: Number(pickedRoomId) });
  await loadRooms();
}

// 用途：解绑，清掉已选房间
async function unbindRoom() {
  if (!window.confirm("解绑后本机不再负责这间直播间，确定？")) return;
  settings = await saveSettings(chrome.storage.local, { liveRoomId: null });
  await loadRooms();
}

// 用途：按当前设置和房间列表重画面板
function render() {
  const environment = ENVIRONMENTS[settings.environment];
  const bound = settings.liveRoomId !== null;
  const boundRoom = roomsResult.ok ? roomsResult.rooms.find((room) => room.id === settings.liveRoomId) : undefined;
  const boundName = boundRoom ? boundRoom.name : bound ? `房间 #${settings.liveRoomId}（不在当前列表里）` : "";
  const pickedIsBound = pickedRoomId !== "" && Number(pickedRoomId) === settings.liveRoomId;

  stateBadgeEl.className = `badge ${bound ? "ok" : "off"}`;
  stateBadgeEl.textContent = bound ? "已绑定" : "待绑定";
  heroTitleEl.textContent = bound ? `已绑定：${boundName}` : "等待绑定直播间";
  heroSubtitleEl.textContent = bound
    ? "采集功能按环节逐步接入，目前只完成了选房间"
    : "选好采集服务和直播间，点「绑定直播间」";

  roomSelect.replaceChildren(...roomChoices(roomsResult).map((choice) => {
    const option = new Option(choice.label, choice.value);
    option.disabled = choice.disabled;
    return option;
  }));
  roomSelect.value = pickedRoomId;
  environmentSelect.value = settings.environment;
  environmentSelect.disabled = bound;
  bindRoomBtn.disabled = !pickedRoomId || pickedIsBound;
  bindRoomBtn.textContent = pickedIsBound ? "已绑定" : "绑定直播间";
  unbindRoomBtn.disabled = !bound;

  summaryEl.replaceChildren(
    summaryLine("采集服务", `${environment.label} · ${roomsResult.ok ? "连接正常" : "连不上"}`),
    summaryLine("直播间", boundName || "未绑定"),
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
