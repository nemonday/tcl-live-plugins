// 上报弹幕：后台页面里认出来的弹幕，抓到一条就立刻带上本机负责的房间和设备码报给后端（大家电弹幕量不大，一条一发，质检要的就是实时）。
// 本机没绑房间不报；被后端拒绝过（被接手、房间被删）就不再报，直到重新绑定
import { ensureDeviceId } from "./device.js";
import { reportComment as postComment } from "../backend/report.js";
import { loadSettings, saveSettings } from "../tools/settings.js";

// 用途：把一条弹幕报给后端
export async function reportComment(chrome, baseUrl, comment, randomValues) {
  const settings = await loadSettings(chrome.storage.local);
  if (settings.liveRoomId === null || settings.rejected) return { ok: true, skipped: true };
  const device = await ensureDeviceId(chrome, baseUrl, randomValues);
  if (!device.ok) return device;
  const result = await postComment(baseUrl, {
    deviceId: device.value,
    liveRoomId: settings.liveRoomId,
    msgId: comment.msgId,
    nick: comment.nick,
    content: comment.content,
    occurredAt: comment.occurredAt,
  });
  if (result.status === 409 || result.status === 404) await saveSettings(chrome.storage.local, { rejected: result.error });
  return result;
}
