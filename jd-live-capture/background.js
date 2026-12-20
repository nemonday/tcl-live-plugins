// 京东插件的后台脚本入口：装上或更新时找回绑定、把桥重新挂到开着的京东页面上；面板点「绑定直播间」「强制绑定」「解绑」时交给业务层；
// 京东后台页面里认出播放地址和弹幕时交给业务层上报；大屏页里的大盘指标交给业务层攒分钟上报
import { ENVIRONMENTS } from "./tools/environments.js";
import { loadSettings } from "./tools/settings.js";
import { bindRoom, checkIn, unbindRoom } from "./services/binding.js";
import { reportStream, resetLastReported } from "./services/stream.js";
import { reportComment } from "./services/danmaku.js";
import { reportOffline } from "./services/livestatus.js";
import { recordOverviewPart } from "./services/overview.js";
import { reinjectBridges, requestStreamRefetch } from "./services/bridges.js";
import { collectHealth, recordDanmakuHealth, recordPageAlive } from "./services/health.js";

// 用途：给设备码提供随机字节
const randomValues = (bytes) => crypto.getRandomValues(bytes);

// 用途：每 30 秒向后端报一次版本（后端在这台设备负责的直播间上更新版本，顺便带回本机负责的直播间）。
// 装上或更新时马上报一次并挂上闹钟；闹钟由 Chrome 持久化，关浏览器重开还会响
const CHECK_IN_ALARM = "check-in";
const HEALTH_ALARM = "plugin-health";
chrome.runtime.onInstalled.addListener(async () => {
  const settings = await loadSettings(chrome.storage.local);
  await checkIn(chrome, ENVIRONMENTS[settings.environment].baseUrl, chrome.runtime.getManifest().version, randomValues);
  // 更新插件后页面里的旧桥已失联，把桥重新挂一遍，运营就不用按 F5；挂完再请页面补问一次详情接口，把切换绑定时丢掉的地址补回来
  await reinjectBridges(chrome);
  await requestStreamRefetch(chrome);
  chrome.alarms.create(CHECK_IN_ALARM, { periodInMinutes: 0.5 });
  chrome.alarms.create(HEALTH_ALARM, { periodInMinutes: 1 });
});
// 用途：报到带回的房间里出现「后端已下播」（地址被清）→ 清掉本机的地址去重记忆，
// 这样重开中控台页面抓到同一场同一个地址时能重新报上来，房间才能恢复在播
function clearStreamMemoryIfOffline(result) {
  if ((result?.rooms ?? []).some((room) => room.currentStatus === 0)) resetLastReported();
}
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === CHECK_IN_ALARM) {
    loadSettings(chrome.storage.local)
      .then((settings) => checkIn(chrome, ENVIRONMENTS[settings.environment].baseUrl, chrome.runtime.getManifest().version, randomValues))
      .then((result) => { clearStreamMemoryIfOffline(result); });
    return;
  }
  if (alarm.name !== HEALTH_ALARM) return;
  loadSettings(chrome.storage.local)
    .then((settings) => collectHealth(chrome, ENVIRONMENTS[settings.environment].baseUrl, randomValues, Date.now()));
});

// 用途：京东后台页面里的脚本认出了播放地址（经 page-bridge.js 转来）：交给业务层上报。不需要回应
chrome.runtime.onMessage.addListener((message) => {
  if (message.type !== "page-stream") return false;
  loadSettings(chrome.storage.local)
    .then((settings) => reportStream(chrome, ENVIRONMENTS[settings.environment].baseUrl, message.url, randomValues));
  return false;
});

// 用途：大屏页里的脚本取到了大盘指标（经 page-bridge.js 转来）：交给业务层攒分钟，满一分钟报一次。不需要回应
chrome.runtime.onMessage.addListener((message) => {
  if (message.type !== "page-overview-core" && message.type !== "page-overview-last5m") return false;
  const part = message.type === "page-overview-core" ? "core" : "last5m";
  loadSettings(chrome.storage.local)
    .then((settings) => recordOverviewPart(chrome, ENVIRONMENTS[settings.environment].baseUrl, part, message.metrics, randomValues));
  return false;
});

// 用途：后台页面里的脚本解析出弹幕（经 page-bridge.js 转来）：一条一发交给业务层上报。不需要回应
chrome.runtime.onMessage.addListener((message) => {
  if (message.type !== "page-comment") return false;
  loadSettings(chrome.storage.local)
    .then((settings) => reportComment(chrome, ENVIRONMENTS[settings.environment].baseUrl, message.comment, randomValues));
  return false;
});

// 用途：后台页面里的脚本发现主播弹幕连接断开没重连（下播了）（经 page-bridge.js 转来）：交给业务层上报。不需要回应
chrome.runtime.onMessage.addListener((message) => {
  if (message.type !== "page-livestatus") return false;
  if (message.state !== "offline") return false;
  loadSettings(chrome.storage.local)
    .then((settings) => reportOffline(chrome, ENVIRONMENTS[settings.environment].baseUrl, randomValues));
  return false;
});

// 用途：面板发来的「绑定直播间」（force 为真是强制绑定）和「解绑」。返回 true 表示稍后异步回应
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type !== "bind-room" && message.type !== "unbind-room") return false;
  loadSettings(chrome.storage.local)
    .then((settings) => {
      const baseUrl = ENVIRONMENTS[settings.environment].baseUrl;
      const version = chrome.runtime.getManifest().version;
      if (message.type === "bind-room") {
        return bindRoom(chrome, baseUrl, message.liveRoomId, version, randomValues, message.force).then((result) => {
          if (result.ok) {
            // 绑定切换后：清掉「上次报成功」的去重记忆，并请已打开的后台页重问一次详情接口，把切换时丢掉的播放地址补回来
            resetLastReported();
            requestStreamRefetch(chrome);
          }
          return result;
        });
      }
      return unbindRoom(chrome, baseUrl, settings.liveRoomId, randomValues);
    })
    .then(sendResponse);
  return true;
});

// 用途：中控台/大屏页每 60 秒的存活心跳（经 page-bridge.js 转来）：记下最近一次收到的时间。不需要回应
chrome.runtime.onMessage.addListener((message) => {
  if (message.type !== "page-alive") return false;
  recordPageAlive(message.page, Date.now());
  return false;
});

// 用途：后台页里弹幕通道的现状（经 page-bridge.js 转来）：记下连没连、收了多少帧、最后一帧时间。不需要回应
chrome.runtime.onMessage.addListener((message) => {
  if (message.type !== "danmaku-health") return false;
  recordDanmakuHealth(message, Date.now());
  return false;
});
