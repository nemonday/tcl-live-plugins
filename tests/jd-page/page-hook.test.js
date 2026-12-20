// 跑在京东后台页面里的脚本的测试：认地址的规则，以及页面发请求时脚本有没有把地址喊出来
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const source = readFileSync(fileURLToPath(new URL("../../jd-live-capture/jd-page/page-hook.js", import.meta.url)), "utf8");
// 京东后台页「直播详情」接口（live_pc_getLiveDetailV2）真实返回的形状，值是照真实格式造的
const FLV = "https://jdpull-las.jd.com/live/5DC1F1BA09BC2590AD9FCDBE1ABE6CC5_hd2000d.flv";
const detailResponse = (overrides = {}) => JSON.stringify({
  success: true, code: "0",
  liveDetail: {
    liveId: 49714559, status: 6, title: "购TCL冰箱 直播下单享好礼",
    httpUrl: "rtmp://jdpush-las.jd.com/live/49714559?auth_key=fake",
    pullUrl: "https://jdpull-las.jd.com/live/5DC1F1BA09BC2590AD9FCDBE1ABE6CC5_hd2000d.m3u8",
    liveUrl: "https://lives.jd.com/#/49714559?origin=3&appid=jdzb&id=49714559",
    fxUrl: "https://lives.jd.com/#/49714559?origin=233&custom=10001&convert=1",
    flvUrl: FLV,
    ...overrides,
  },
});
// 页面会调的另一个「详情」接口（live_pc_liveDetail）：里面只有推拉流的 rtmp 地址，没有网页能播的地址
const otherDetailResponse = JSON.stringify({ success: true, code: "0", liveDetailVo: { id: "49714559", status: "6", mpush: "rtmp://jdpush-las.jd.com/live/49714559?auth_key=fake", mpull: "rtmp://jdpull-las.jd.com/live/5DC1F1BA09BC2590AD9FCDBE1ABE6CC5_hd2000d" } });
const DETAIL_API = "https://api.m.jd.com/?functionId=live_pc_getLiveDetailV2&id=49714559";
const OTHER_DETAIL_API = "https://api.m.jd.com/?appid=plat-live-operate&functionId=live_pc_liveDetail&id=49714559";

// 用途：在一个假的京东后台页面环境里跑一遍页面脚本。喊出来的消息进 posted；respond 设定页面请求回来的内容
function runPageScript() {
  const posted = [];
  const timers = [];
  const xhrs = [];
  const messageListeners = {};
  let reply = "";
  let now = 1000000;
  // 假的 XMLHttpRequest，行为和页面上的一样：open 记下地址，send 之后由测试手动触发 load。每次新建，页面脚本的补丁才不会串到别的用例
  class FakeXHR {
    responseType = "";
    open(method, url) { this.url = url; this.method = method; }
    send(body) { this.body = body; xhrs.push(this); }
    addEventListener(type, listener) { this.listeners = { ...(this.listeners ?? {}), [type]: listener }; }
  }
  const context = vm.createContext({
    URL, console, XMLHttpRequest: FakeXHR, Date: { now: () => now },
    location: { href: "https://jlive.jd.com/my/room?id=49714559", origin: "https://jlive.jd.com" },
    postMessage: (message) => posted.push(message),
    setInterval: (fn, ms) => { const timer = { fn, ms }; timers.push(timer); return timer; },
    addEventListener: (type, listener) => { messageListeners[type] = listener; },
    // 假的 fetch：真实页面调直播详情接口不走它，脚本也不改写它。留着是为了验证页面用 fetch 调时脚本不会喊
    fetch: async () => ({ clone: () => ({ text: async () => reply }) }),
  });
  vm.runInContext("globalThis.window = globalThis;", context);
  vm.runInContext(source, context);
  return {
    context, posted, timers, xhrs,
    respond: (text) => { reply = text; },
    dispatch: (message) => messageListeners.message?.({ data: message, source: context.window, origin: "https://jlive.jd.com" }),
    setNow: (value) => { now = value; },
  };
}

// 用途：把页面环境里造出来的对象转成这边的普通对象，否则 deepEqual 会因为不是同一个 Object 而判不相等
const plain = (value) => JSON.parse(JSON.stringify(value));
// 用途：等页面脚本的异步步骤跑完
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

test("认地址：直播详情接口返回里 liveDetail.flvUrl 有值，就取它——不取 rtmp 推流地址、不取 m3u8、不取观众页和分享页地址", () => {
  const { context } = runPageScript();
  assert.equal(context.window.tclLivePage.pickStreamUrl(detailResponse()), FLV);
});

test("认地址：flvUrl 是空的或没有这一项，返回空串", () => {
  const { context } = runPageScript();
  assert.equal(context.window.tclLivePage.pickStreamUrl(detailResponse({ flvUrl: "" })), "");
  const noFlv = JSON.parse(detailResponse());
  delete noFlv.liveDetail.flvUrl;
  assert.equal(context.window.tclLivePage.pickStreamUrl(JSON.stringify(noFlv)), "");
});

test("认地址：返回不是 JSON、或者不是直播详情接口的形状，返回空串，不崩", () => {
  const { context } = runPageScript();
  assert.equal(context.window.tclLivePage.pickStreamUrl("<html>登录已过期</html>"), "");
  assert.equal(context.window.tclLivePage.pickStreamUrl(otherDetailResponse), "");
  assert.equal(context.window.tclLivePage.pickStreamUrl(JSON.stringify({ success: false, code: "605", errorMsg: "风控" })), "");
});

test("页面用 XMLHttpRequest 调直播详情接口：返回里有地址，就喊给插件", () => {
  const page = runPageScript();
  const xhr = new page.context.XMLHttpRequest();
  xhr.open("POST", DETAIL_API);
  xhr.send();
  xhr.responseText = detailResponse();
  xhr.listeners.load();
  assert.deepEqual(plain(page.posted), [{ source: "tcl-live-plugin", type: "stream", url: FLV }]);
});

test("页面用 XMLHttpRequest 调的不是直播详情接口（包括另一个没有网页地址的详情接口）：不看返回，不喊", () => {
  const page = runPageScript();
  for (const url of [OTHER_DETAIL_API, "https://api.m.jd.com/client.action?functionId=otherApi&id=49714559"]) {
    const xhr = new page.context.XMLHttpRequest();
    xhr.open("POST", url);
    xhr.send();
    xhr.responseText = detailResponse();
    xhr.listeners?.load?.();
  }
  assert.deepEqual(page.posted, []);
});

test("页面用 fetch 调直播详情接口：不看返回、不喊（真实页面调这个接口只用 XMLHttpRequest，脚本不改写 fetch）", async () => {
  const page = runPageScript();
  page.respond(detailResponse());
  await page.context.fetch(DETAIL_API);
  await settled(); await settled();
  assert.deepEqual(page.posted, []);
});

test("同版本重复注入跳过：版本标记相同就不重跑，页面上已挂的对象不被重建", () => {
  const page = runPageScript();
  page.context.window.tclLivePage.marker = "old";
  vm.runInContext("globalThis.__tclHookVersions = { page: '0.7.5' }; globalThis.__tclPageHookVersion = '0.7.5';", page.context);
  vm.runInContext(source, page.context);
  assert.equal(plain(page.context.window.tclLivePage.marker), "old");
});

test("收到重取指令：重放最近一次拦到的详情请求，把新返回里的地址喊给插件", () => {
  const page = runPageScript();
  const first = new page.context.XMLHttpRequest();
  first.open("POST", DETAIL_API);
  first.send("body=abc");
  first.responseText = detailResponse({ flvUrl: "" });
  first.listeners.load();
  assert.deepEqual(page.posted, []);

  page.dispatch({ source: "tcl-live-plugin", type: "refetch-stream" });
  const replayed = page.xhrs.at(-1);
  assert.equal(replayed.method, "POST");
  assert.equal(replayed.url, DETAIL_API);
  assert.equal(replayed.body, "body=abc");
  replayed.responseText = detailResponse();
  replayed.listeners.load();
  assert.deepEqual(plain(page.posted), [{ source: "tcl-live-plugin", type: "stream", url: FLV }]);
});

test("没拦到过详情请求时收到重取指令：不做事", () => {
  const page = runPageScript();
  page.dispatch({ source: "tcl-live-plugin", type: "refetch-stream" });
  assert.equal(page.xhrs.length, 0);
  assert.deepEqual(page.posted, []);
});

test("重取指令 10 秒内只放行一次，防止重复重放", () => {
  const page = runPageScript();
  const first = new page.context.XMLHttpRequest();
  first.open("POST", DETAIL_API);
  first.send("body=abc");
  page.dispatch({ source: "tcl-live-plugin", type: "refetch-stream" });
  page.dispatch({ source: "tcl-live-plugin", type: "refetch-stream" });
  assert.equal(page.xhrs.length, 2);
  page.setNow(1000000 + 11000);
  page.dispatch({ source: "tcl-live-plugin", type: "refetch-stream" });
  assert.equal(page.xhrs.length, 3);
});

test("页面脚本每 60 秒喊一次「中控台页还开着」给插件", () => {
  const page = runPageScript();
  const alive = page.timers.find((t) => t.ms === 60000);
  assert.ok(alive, "没挂 60 秒心跳定时器");
  alive.fn();
  assert.deepEqual(plain(page.posted), [{ source: "tcl-live-plugin", type: "page-alive", page: "myroom" }]);
});

test("钩子版本变化重跑后仍记得最近一次详情请求：补抓指令照样能重放", () => {
  const page = runPageScript();
  const first = new page.context.XMLHttpRequest();
  first.open("POST", DETAIL_API);
  first.send("body=abc");

  vm.runInContext("globalThis.__tclHookVersions = { page: '0.7.8' }; globalThis.__tclPageHookVersion = '0.7.7';", page.context);
  vm.runInContext(source, page.context);

  page.dispatch({ source: "tcl-live-plugin", type: "refetch-stream" });
  const replayed = page.xhrs.at(-1);
  assert.equal(replayed.url, DETAIL_API);
  assert.equal(replayed.body, "body=abc");
});
