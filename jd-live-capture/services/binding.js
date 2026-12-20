// 绑定、强制绑定、解绑与定时报到（找回）：拿到设备码（见 services/device.js），向后端报到，把结果记进本机设置。浏览器接口都由调用方传进来
import { ensureDeviceId } from "./device.js";
import { loadSettings, saveSettings } from "../tools/settings.js";
import { report, unbind } from "../backend/report.js";

// 用途：运营点了「绑定直播间」（force 为真是「强制绑定」）：向后端报到成功才记进本机设置；
// 直播间被别的电脑占着就把原因原样交给面板。绑成功同时清掉之前被后端拒绝的原因，恢复上报播放地址
export async function bindRoom(chrome, baseUrl, liveRoomId, pluginVersion, randomValues, force = false) {
  const device = await ensureDeviceId(chrome, baseUrl, randomValues);
  if (!device.ok) return device;
  const result = await report(baseUrl, { platform: "jd", deviceId: device.value, pluginVersion, liveRoomId, force });
  if (!result.ok) return result;
  return { ok: true, settings: await saveSettings(chrome.storage.local, { liveRoomId, rejected: "" }) };
}

// 用途：运营点了解绑：先让后端清掉这间直播间的绑定，再清本机设置里的房间。后端说这间已经是别的设备在管（本机早被接手），本机照清；
// 其它失败就不清，让运营看到原因。设备码不动，下次绑别的直播间直接用
export async function unbindRoom(chrome, baseUrl, liveRoomId, randomValues) {
  const device = await ensureDeviceId(chrome, baseUrl, randomValues);
  if (!device.ok) return device;
  const result = await unbind(baseUrl, { platform: "jd", deviceId: device.value, liveRoomId });
  if (!result.ok && result.status !== 409) return result;
  return { ok: true, settings: await saveSettings(chrome.storage.local, { liveRoomId: null, rejected: "" }) };
}

// 用途：插件装上或更新后马上报一次、之后每 30 秒报一次：报本机版本（后端在这台设备负责的直播间上更新版本），
// 顺便把本机负责的直播间带回来——本机没绑而恰好一间就自动绑上；本机绑着而后端说一间都没有（被接手或被解绑），就记下停止上报
export async function checkIn(chrome, baseUrl, pluginVersion, randomValues) {
  const device = await ensureDeviceId(chrome, baseUrl, randomValues);
  if (!device.ok) return device;
  const settings = await loadSettings(chrome.storage.local);
  const result = await report(baseUrl, { platform: "jd", deviceId: device.value, pluginVersion });
  if (!result.ok) return result;
  const rooms = result.data.rooms;
  if (rooms.length === 1) {
    return { ok: true, rooms, settings: await saveSettings(chrome.storage.local, { liveRoomId: rooms[0].id, rejected: "" }) };
  }
  if (rooms.length === 0 && settings.liveRoomId !== null) {
    return { ok: true, rooms, settings: await saveSettings(chrome.storage.local, { rejected: "已被其他电脑接管，本机已停止采集。要接手回这间直播间，请点「重新绑定」" }) };
  }
  return { ok: true, rooms, settings: null };
}
