// 跑在京东直播大屏页（jlive.jd.com/bigScreen）里、和页面自己的代码在同一个环境的脚本：
// 页面调「核心指标」和「近5分钟」两个大盘接口，核心指标的请求在出门前把 targets 补成全部 24 个指标（页面勾不到这么多），
// 两个接口的返回都把指标喊一声交给同页面里插件自己的脚本（page-bridge.js）。
// 这里不能用 import，是普通脚本；补全点菜单的规则挂在页面的全局对象 tclBigScreen 上，测试直接调它
// 只改写页面的 XMLHttpRequest、不改写 fetch：2026-12-17 在真实的大屏页上核实过，页面调大盘接口只用 XMLHttpRequest
(function () {
  const HOOK_VERSION = (window.__tclHookVersions && window.__tclHookVersions.overview) || null;
  if (window.__tclOverviewHookVersion === HOOK_VERSION && HOOK_VERSION !== null) return;
  window.__tclOverviewHookVersion = HOOK_VERSION;
  const SOURCE = "tcl-live-plugin";
  const ALIVE_INTERVAL_MS = 60 * 1000;
  const CORE_API = "queryCoreIndexNamesData";
  const LAST5M_API = "queryOverviewLastFiveMinData";
  // 核心指标的全部 24 个指标名：页面勾不到的（京东配置一次只让勾 15 个）也在里面。
  // 名单里混进无效名字京东会整个返回空（2026-12-17 实测），所以只能写验证过的名字；京东以后加了新指标要到这里补
  const FULL_TARGETS = [
    "dealSaleQtty", "dealParent", "dealSaleRate", "uvValue", "uv", "pv", "clickExposureRate", "quotationRate",
    "stayTime", "newFans", "commentPv", "likePv", "sharePv", "fanVisits", "fanTransactions",
    "dealChild", "dealSaleUv", "gpm", "quotationUv", "trafficDrainageUserQtty", "trafficDrainageTimeQtty", "trafficPerStayTime",
    "onlineUv", "dealAmt",
  ];

  // 用途：把核心指标请求体里的 targets 换成全名单。请求体是表单编码的字符串，body 参数里是一段 JSON；
  // 不是这个形状就原样返回，不碰其它请求
  function rewriteBody(rawBody) {
    if (typeof rawBody !== "string") return rawBody;
    const parts = rawBody.split("&");
    let changed = false;
    const rebuilt = parts.map((part) => {
      const eq = part.indexOf("=");
      if (eq === -1) return part;
      const key = decodeURIComponent(part.slice(0, eq));
      if (key !== "body") return part;
      let payload;
      try { payload = JSON.parse(decodeURIComponent(part.slice(eq + 1))); } catch { return part; }
      payload.targets = FULL_TARGETS.join(",");
      changed = true;
      return `body=${encodeURIComponent(JSON.stringify(payload))}`;
    });
    return changed ? rebuilt.join("&") : rawBody;
  }

  // 用途：从大盘接口返回里取出指标对象（剥掉 status 这个状态字段），喊给同页面里插件自己的脚本。
  // 京东对无效名单的回应是 result 为 null，那就不喊
  function announce(text, type) {
    let payload;
    try { payload = JSON.parse(text); } catch { return; }
    const result = payload?.result;
    if (!result || typeof result !== "object" || Array.isArray(result)) return;
    const metrics = { ...result };
    delete metrics.status;
    window.postMessage({ source: SOURCE, type, metrics }, window.location.origin);
  }

  // 用途：每 60 秒喊一声「大屏页还开着」给同页面里插件自己的脚本。页面关了脚本自然没了，停发就是「没开」
  function announceAlive() {
    window.postMessage({ source: SOURCE, type: "page-alive", page: "bigscreen", page_url: window.location.href }, window.location.origin);
  }
  setInterval(announceAlive, ALIVE_INTERVAL_MS);

  // 用途：这个请求在调哪个大盘接口（都不是返回空串）
  function bigScreenApi(rawUrl) {
    const url = new URL(String(rawUrl), window.location.href);
    if (url.origin !== "https://api.m.jd.com") return "";
    return url.searchParams.get("functionId") === CORE_API ? CORE_API
      : url.searchParams.get("functionId") === LAST5M_API ? LAST5M_API : "";
  }

  const originalOpen = XMLHttpRequest.prototype.open;
  const originalSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.overviewApi = bigScreenApi(url);
    return originalOpen.call(this, method, url, ...rest);
  };
  XMLHttpRequest.prototype.send = function (...args) {
    if (this.overviewApi === CORE_API) args[0] = rewriteBody(args[0]);
    if (this.overviewApi && (this.responseType === "" || this.responseType === "text")) {
      this.addEventListener("load", () => announce(this.responseText, this.overviewApi === CORE_API ? "overview-core" : "overview-last5m"));
    }
    return originalSend.apply(this, args);
  };

  window.tclBigScreen = { fullTargets: FULL_TARGETS, rewriteBody };
})();
