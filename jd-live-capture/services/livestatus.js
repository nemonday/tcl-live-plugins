// 上报直播间下播：后台页面里「主播弹幕」连接断开超过 30 秒没重连，就告诉后端「下播了」。
// 本机没绑房间不报；被后端拒绝过（被接手、房间被删）就不再报，直到重新绑定；
// 只是连不上后端不记原因，页面钩子每 60 秒会再喊一次
import { ensureDeviceId } from "./device.js";
import { reportStatus as postStatus } from "../backend/report.js";
import { loadSettings, saveSettings } from "../tools/settings.js";

// 用途：把「下播」报给后端
export async function reportOffline(chrome, baseUrl, randomValues) {
  const settings = await loadSettings(chrome.storage.local);
  if (settings.liveRoomId === null || settings.rejected) return { ok: true, skipped: true };
  const device = await ensureDeviceId(chrome, baseUrl, randomValues);
  if (!device.ok) return device;
  const result = await postStatus(baseUrl, {
    deviceId: device.value,
    liveRoomId: settings.liveRoomId,
    state: "offline",
  });
  if (result.status === 409 || result.status === 404) await saveSettings(chrome.storage.local, { rejected: result.error });
  return result;
}
