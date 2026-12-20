// 跑在京东直播后台页面（jlive.jd.com/my/room）里、和页面自己的代码在同一个环境的脚本：
// 页面自己连「主播弹幕」WebSocket（live-ws-anchor.jd.com），每收到一条观众发言帧，就解析出弹幕喊一声交给同页面里插件自己的脚本。
// 这里不能用 import，是普通脚本；解析规则挂在页面的全局对象 tclLiveDanmaku 上，测试直接调它
(function () {
  const HOOK_VERSION = (window.__tclHookVersions && window.__tclHookVersions.danmaku) || null;
  if (window.__tclDanmakuHookVersion === HOOK_VERSION && HOOK_VERSION !== null) return;
  window.__tclDanmakuHookVersion = HOOK_VERSION;
  const SOURCE = "tcl-live-plugin";
  const ANCHOR_WS_HOST = "live-ws-anchor.jd.com";
  const OFFLINE_GRACE_MS = 30 * 1000;
  const OFFLINE_REPEAT_MS = 60 * 1000;
  const PAGE_CHECK_MS = 10 * 1000;
  // 链路诊断计数：这条连接收到多少帧、解析出多少条弹幕、最后一帧什么时候。
  // 没人发弹幕时通道上还有统计/心跳帧，frames 在涨就说明在抓；挂在这里供只读诊断用
  const STATS = { wsConnected: false, frames: 0, danmaku: 0, lastAt: 0 };
  let graceTimer = null;
  let repeatTimer = null;
  let pageChecked = false;

  // 用途：给没有消息 id 的帧合成一个稳定的 id（同一内容同一时刻重放时 id 相同，后端按它去重）
  function syntheticMsgId(tsMs, nick, content) {
    const raw = `${tsMs}|${nick}|${content}`;
    let h = 5381;
    for (let i = 0; i < raw.length; i++) {
      h = ((h << 5) + h + raw.charCodeAt(i)) >>> 0;
    }
    return `jd-${tsMs}-${h.toString(36)}`;
  }

  // 用途：把一条 WS 帧解析成弹幕。京东的弹幕帧是 chat_group_message 包着 viewer_send_message；不是这个形状返回 null。
  // 字段照老插件在活系统里验证过的 schema：昵称 body.nickName、内容 body.content、消息 id 优先信封 msgId/id 其次 body 的 msgId/id、
  // 发言时刻 payload.datetime（毫秒），没有就用收到帧的时刻
  function parseComment(text, nowMs) {
    let payload;
    try { payload = JSON.parse(text); } catch { return null; }
    if (!payload || payload.type !== "chat_group_message") return null;
    const body = payload.body;
    if (!body || typeof body !== "object" || body.type !== "viewer_send_message") return null;
    const nick = body.nickName || "";
    const content = body.content || "";
    if (!content) return null;
    const msgId = payload.msgId || payload.id || body.msgId || body.id || "";
    const atMs = Number(payload.datetime);
    const tsSec = atMs > 0 ? atMs / 1000 : nowMs / 1000;
    return {
      msgId: msgId ? String(msgId) : syntheticMsgId(nowMs, nick, content),
      nick,
      content,
      occurredAt: new Date(Math.round(tsSec * 1000)).toISOString(),
    };
  }

  // 用途：把解析出来的弹幕喊给同页面里插件自己的脚本。不是文本的帧（二进制）跳过；
  // 每个文本帧都计进 STATS（没人说话时通道上还有统计/心跳帧，frames 在涨就说明在抓）
  function announce(event, nowMs) {
    const data = event.data;
    if (typeof data !== "string") return;
    STATS.frames += 1;
    STATS.lastAt = nowMs;
    announceHealth();
    const comment = parseComment(data, nowMs);
    if (comment) {
      STATS.danmaku += 1;
      window.postMessage({ source: SOURCE, type: "danmaku", ...comment }, window.location.origin);
    }
  }

  // 用途：把弹幕通道现状（连没连、收了多少帧、最后一帧什么时候）喊给同页面里插件自己的脚本
  function announceHealth() {
    window.postMessage({
      source: SOURCE, type: "danmaku-health",
      ws_connected: STATS.wsConnected, frames: STATS.frames, lastAt: STATS.lastAt,
    }, window.location.origin);
  }

  // 用途：主播弹幕连接连上了：记下通道通着、清掉下播计时、喊一次通道现状
  function onWsOpen() {
    STATS.wsConnected = true;
    cancelOfflineTimers();
    announceHealth();
  }

  // 用途：主播弹幕连接断了：记下通道不通、按下播的宽限计时、喊一次通道现状
  function onWsClose() {
    STATS.wsConnected = false;
    scheduleOfflineGrace();
    announceHealth();
  }

  // 用途：喊一声「下播了」给同页面里插件自己的脚本
  function announceOffline() {
    window.postMessage({ source: SOURCE, type: "livestatus", state: "offline" }, window.location.origin);
  }

  // 用途：停掉下播相关的两个定时器（页面重连了，或要重新计时）
  function cancelOfflineTimers() {
    if (graceTimer !== null) { clearTimeout(graceTimer); graceTimer = null; }
    if (repeatTimer !== null) { clearInterval(repeatTimer); repeatTimer = null; }
  }

  // 用途：主播弹幕连接断开后给 30 秒宽限（网络抖动时页面自己会重连）；宽限期内没重连才算下播，
  // 喊一声之后每 60 秒再喊一次，直到页面重连为止
  function scheduleOfflineGrace() {
    cancelOfflineTimers();
    graceTimer = setTimeout(() => {
      announceOffline();
      repeatTimer = setInterval(announceOffline, OFFLINE_REPEAT_MS);
    }, OFFLINE_GRACE_MS);
  }

  // 用途：页面在「已结束」状态下加载时，京东不会建主播弹幕连接，等不到断开信号——加载 10 秒后看一眼页面自己写的状态，
  // 写着已结束就喊「下播」；只查一次
  function checkPageEnded() {
    if (pageChecked) return;
    pageChecked = true;
    const text = (document.body && document.body.innerText) || "";
    if (/已结束|直播已结束/.test(text)) announceOffline();
  }
  setTimeout(checkPageEnded, PAGE_CHECK_MS);

  const OriginalWebSocket = window.WebSocket;
  function PatchedWebSocket(url, protocols) {
    const ws = protocols ? new OriginalWebSocket(url, protocols) : new OriginalWebSocket(url);
    if (!String(url).includes(ANCHOR_WS_HOST)) return ws;
    ws.addEventListener("message", (event) => announce(event, Date.now()));
    ws.addEventListener("open", onWsOpen);
    ws.addEventListener("close", onWsClose);
    return ws;
  }
  PatchedWebSocket.prototype = OriginalWebSocket.prototype;
  PatchedWebSocket.CONNECTING = OriginalWebSocket.CONNECTING;
  PatchedWebSocket.OPEN = OriginalWebSocket.OPEN;
  PatchedWebSocket.CLOSING = OriginalWebSocket.CLOSING;
  PatchedWebSocket.CLOSED = OriginalWebSocket.CLOSED;
  window.WebSocket = PatchedWebSocket;

  window.tclLiveDanmaku = { parseComment, syntheticMsgId, checkPageEnded, stats: STATS };
})();
