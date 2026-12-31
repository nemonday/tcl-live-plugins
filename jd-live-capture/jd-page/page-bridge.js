// 跑在京东直播后台页和大屏页里、属于插件自己的脚本：把页面脚本认出来的播放地址、大盘指标、弹幕转交插件后台（background.js）
window.addEventListener("message", (event) => {
  const data = event.data;
  if (event.source !== window || event.origin !== location.origin) return;
  if (data?.source !== "tcl-live-plugin") return;
  if (data.type === "stream") chrome.runtime.sendMessage({ type: "page-stream", url: data.url });
  if (data.type === "overview-core") chrome.runtime.sendMessage({ type: "page-overview-core", metrics: data.metrics });
  if (data.type === "overview-last5m") chrome.runtime.sendMessage({ type: "page-overview-last5m", metrics: data.metrics });
  if (data.type === "danmaku") chrome.runtime.sendMessage({
    type: "page-comment",
    comment: { msgId: data.msgId, nick: data.nick, content: data.content, occurredAt: data.occurredAt },
  });
  if (data.type === "livestatus") chrome.runtime.sendMessage({ type: "page-livestatus", state: data.state });
  if (data.type === "page-alive") chrome.runtime.sendMessage({ type: "page-alive", page: data.page, pageUrl: data.page_url });
  if (data.type === "danmaku-health") chrome.runtime.sendMessage({
    type: "danmaku-health",
    wsConnected: data.ws_connected, frames: data.frames, lastFrameAt: data.lastAt,
  });
});

