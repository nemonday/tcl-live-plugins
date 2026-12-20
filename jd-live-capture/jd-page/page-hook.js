// 跑在京东直播后台页面（jlive.jd.com/my/room）里、和页面自己的代码在同一个环境的脚本：页面调「直播详情」接口拿到返回时，
// 从返回里取出网页能播的地址，喊一声交给同页面里插件自己的脚本（page-bridge.js）。
// 这里不能用 import，是普通脚本；取地址的规则挂在页面的全局对象 tclLivePage 上，测试直接调它
// 只改写页面的 XMLHttpRequest、不改写 fetch：2026-12-17 在真实的京东后台页上核实过，页面调「直播详情」接口只用 XMLHttpRequest
(function () {
  const HOOK_VERSION = (window.__tclHookVersions && window.__tclHookVersions.page) || null;
  if (window.__tclPageHookVersion === HOOK_VERSION && HOOK_VERSION !== null) return;
  window.__tclPageHookVersion = HOOK_VERSION;
  const SOURCE = "tcl-live-plugin";
  const ALIVE_INTERVAL_MS = 60 * 1000;
  // 京东后台页的「直播详情」接口。页面还会调另一个详情接口 live_pc_liveDetail，那里面只有推拉流的 rtmp 地址，不看它
  const DETAIL_API = "live_pc_getLiveDetailV2";

  // 用途：从「直播详情」接口的返回里取出网页能播的地址 liveDetail.flvUrl。
  // 同一份返回里还有 m3u8 的 pullUrl、rtmp 的推流地址 httpUrl、观众页 liveUrl，都不取。
  // 返回是京东页面给的，解析失败只当没有：不是 JSON 或没有这一项，返回空串
  function pickStreamUrl(text) {
    let payload;
    try { payload = JSON.parse(text); } catch { return ""; }
    return payload.liveDetail?.flvUrl || "";
  }

  // 用途：把返回里认出来的播放地址喊给同页面里插件自己的脚本
  function announce(text) {
    const url = pickStreamUrl(text);
    if (url) window.postMessage({ source: SOURCE, type: "stream", url }, window.location.origin);
  }

  // 用途：每 60 秒喊一声「中控台页还开着」给同页面里插件自己的脚本。页面关了脚本自然没了，停发就是「没开」
  function announceAlive() {
    window.postMessage({ source: SOURCE, type: "page-alive", page: "myroom" }, window.location.origin);
  }
  setInterval(announceAlive, ALIVE_INTERVAL_MS);

  // 用途：这个请求是不是在调京东的「直播详情」接口
  function isDetailApi(rawUrl) {
    const url = new URL(String(rawUrl), window.location.href);
    return url.origin === "https://api.m.jd.com" && url.searchParams.get("functionId") === DETAIL_API;
  }

  // 用途：记住最近一次调详情接口的请求，绑定切换后插件发「重取」指令时照着重放一次，补抓刚丢掉的地址。
  // 记忆挂在 window 上：更新插件换新钩子时也能接着用，补抓指令来了照样重放
  let lastDetail = null;
  try {
    if (window.__tclPageLastDetail) lastDetail = JSON.parse(window.__tclPageLastDetail);
  } catch { lastDetail = null; }
  let lastRefetchAt = 0;
  const REFETCH_QUIET_MS = 10 * 1000;

  const originalOpen = XMLHttpRequest.prototype.open;
  const originalSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.detailApi = isDetailApi(url);
    this.detailMethod = method;
    this.detailUrl = url;
    return originalOpen.call(this, method, url, ...rest);
  };
  XMLHttpRequest.prototype.send = function (...args) {
    if (this.detailApi && (this.responseType === "" || this.responseType === "text")) {
      this.addEventListener("load", () => announce(this.responseText));
      lastDetail = { method: this.detailMethod, url: this.detailUrl, body: args[0] ?? "" };
      window.__tclPageLastDetail = JSON.stringify(lastDetail);
    }
    return originalSend.apply(this, args);
  };

  // 用途：插件绑定切换后发来的「重取」指令：重放最近一次详情请求，返回里的地址照常喊出去。
  // 10 秒内只放行一次，防止桥重复转发时连着重放
  window.addEventListener("message", (event) => {
    const data = event.data;
    if (event.source !== window || event.origin !== window.location.origin) return;
    if (data?.source !== SOURCE || data?.type !== "refetch-stream") return;
    if (!lastDetail) return;
    if (Date.now() - lastRefetchAt < REFETCH_QUIET_MS) return;
    lastRefetchAt = Date.now();
    const xhr = new XMLHttpRequest();
    xhr.open(lastDetail.method, lastDetail.url);
    xhr.send(lastDetail.body);
  });

  window.tclLivePage = { pickStreamUrl };
})();
