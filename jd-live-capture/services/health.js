// 插件数据健康：把中控台/大屏页的存活心跳和弹幕通道现状攒进内存，每 60 秒收集一份「现场结论」发给后端，
// 让后端房间列表能告诉运营「大盘/弹幕为什么没进来」。页面开没开看最近一次心跳；浏览器接口都由调用方传进来
import { ensureDeviceId } from "./device.js";
import { loadSettings } from "../tools/settings.js";
import { reportHealth } from "../backend/report.js";

const ALIVE_WINDOW_MS = 150 * 1000;
export const healthState = {
  myroomAliveAt: 0,
  bigscreenAliveAt: 0,
  danmaku: { wsConnected: false, frames: 0, lastFrameAt: 0 },
};

// 用途：页面心跳进来就记下时刻（page 只会是 myroom 或 bigscreen，别的当没看见）
export function recordPageAlive(page, nowMs) {
  if (page === "myroom") healthState.myroomAliveAt = nowMs;
  if (page === "bigscreen") healthState.bigscreenAliveAt = nowMs;
}

// 用途：弹幕通道现状进来就记下（连没连、收了多少帧、最后一帧什么时候）
export function recordDanmakuHealth(payload, nowMs) {
  healthState.danmaku.wsConnected = payload.wsConnected === true;
  healthState.danmaku.frames = Number(payload.frames) || 0;
  healthState.danmaku.lastFrameAt = Number(payload.lastFrameAt) || 0;
}

// 用途：每 60 秒收集一次现场结论发给后端：哪个页面最近 150 秒内还活着、弹幕通道通不通。
// 窗口取 150 秒：大屏页常年在后台标签，Chrome 会把它的 60 秒心跳节流到约 120 秒一次，90 秒窗口会误判「没开」
// 没绑定房间或被后端拒绝时不上报（报了后端也拒）；上报失败原样返回原因
export async function collectHealth(chrome, baseUrl, randomValues, nowMs) {
  const settings = await loadSettings(chrome.storage.local);
  if (settings.liveRoomId === null || settings.rejected) return { ok: true, reported: false };
  const device = await ensureDeviceId(chrome, baseUrl, randomValues);
  if (!device.ok) return device;
  const pages = {
    myroom: nowMs - healthState.myroomAliveAt < ALIVE_WINDOW_MS,
    bigscreen: nowMs - healthState.bigscreenAliveAt < ALIVE_WINDOW_MS,
  };
  const danmaku = {
    wsConnected: healthState.danmaku.wsConnected,
    frames: healthState.danmaku.frames,
    lastFrameAt: healthState.danmaku.lastFrameAt > 0 ? new Date(healthState.danmaku.lastFrameAt).toISOString() : null,
  };
  const result = await reportHealth(baseUrl, { deviceId: device.value, liveRoomId: settings.liveRoomId, pages, danmaku });
  if (!result.ok) return result;
  return { ok: true, reported: true };
}
