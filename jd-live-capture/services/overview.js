// 大盘数据：大屏页每次返回就攒进当前这一分钟（后到的覆盖先到的），跨分钟时把上一分钟的两块指标打包报给后端，一行一分钟。
// 本机没绑房间不报；被后端拒绝过（被接手、房间被删）就不再报，直到重新绑定；只是连不上就丢那一分钟，不记原因、不重试
import { ensureDeviceId } from "./device.js";
import { reportOverview } from "../backend/report.js";
import { loadSettings, saveSettings } from "../tools/settings.js";

// 当前正在攒的这一分钟：key 是分钟编号（时间戳除以 60000 取整），core 和 last5m 是这两块指标各自的末值。
// 浏览器收回后台脚本后会清空，正在攒的那一分钟丢掉，下一分钟照常
const state = { minuteKey: null, core: null, last5m: null };

// 用途：把大屏页给的指标并进当前这一分钟；到了新的分钟，先把上一分钟报出去再重新攒。
// nowMs 是测试传进来的「现在」，真实运行用 Date.now()
export async function recordOverviewPart(chrome, baseUrl, part, metrics, randomValues, nowMs = Date.now()) {
  const minuteKey = Math.floor(nowMs / 60000);
  if (state.minuteKey !== null && state.minuteKey !== minuteKey) await flushMinute(chrome, baseUrl, randomValues);
  state.minuteKey = minuteKey;
  if (state.core === null) state.core = {};
  if (state.last5m === null) state.last5m = {};
  Object.assign(state[part], metrics);
}

// 用途：把攒好的上一分钟报给后端（攒到多少报多少，一分钟里页面没调过的接口那块就是空对象）；报失败丢这一分钟不重试
async function flushMinute(chrome, baseUrl, randomValues) {
  const done = { minuteKey: state.minuteKey, core: state.core, last5m: state.last5m };
  state.minuteKey = null;
  state.core = null;
  state.last5m = null;
  const settings = await loadSettings(chrome.storage.local);
  if (settings.liveRoomId === null || settings.rejected) return;
  const device = await ensureDeviceId(chrome, baseUrl, randomValues);
  if (!device.ok) return;
  const result = await reportOverview(baseUrl, {
    deviceId: device.value,
    liveRoomId: settings.liveRoomId,
    minuteTs: new Date(done.minuteKey * 60000).toISOString(),
    metrics: { core: done.core ?? {}, last5m: done.last5m ?? {} },
  });
  if (result.status === 409 || result.status === 404) await saveSettings(chrome.storage.local, { rejected: result.error });
}
