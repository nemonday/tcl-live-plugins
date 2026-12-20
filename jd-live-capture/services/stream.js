// 上报播放地址：京东后台页面里认出来的播放地址，连同本机负责的房间和设备码报给后端。
// 本机没绑房间不报；同一个地址报过一次就不重复报；被后端拒绝过（被接手、房间被删）就不再报，直到重新绑定
import { ensureDeviceId } from "./device.js";
import { reportScene } from "../backend/report.js";
import { loadSettings, saveSettings } from "../tools/settings.js";

let lastReported = "";   // 上一次报成功的播放地址；浏览器收回后台脚本后会清空，顶多再报一次

// 用途：绑定切换后清掉「上次报成功」的记忆，解绑重绑同一房间时同样的地址能再报一次
export function resetLastReported() {
  lastReported = "";
}

// 用途：把页面里认出来的播放地址报给后端
export async function reportStream(chrome, baseUrl, streamUrl, randomValues) {
  const settings = await loadSettings(chrome.storage.local);
  if (settings.liveRoomId === null || settings.rejected || streamUrl === lastReported) return { ok: true, skipped: true };
  const device = await ensureDeviceId(chrome, baseUrl, randomValues);
  if (!device.ok) return device;
  const result = await reportScene(baseUrl, { deviceId: device.value, liveRoomId: settings.liveRoomId, streamUrl });
  if (result.status === 409 || result.status === 404) await saveSettings(chrome.storage.local, { rejected: result.error });
  if (result.ok) lastReported = streamUrl;
  return result;
}
