// 跑在京东大屏页里的脚本的测试：补全核心指标点菜单的规则、把两个大盘接口的返回喊出来
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const source = readFileSync(fileURLToPath(new URL("../../jd-live-capture/jd-page/overview-hook.js", import.meta.url)), "utf8");
const CORE_API = "https://api.m.jd.com/?functionId=queryCoreIndexNamesData&appid=plat-live-operate";
const LAST5M_API = "https://api.m.jd.com/?appid=plat-live-operate&functionId=queryOverviewLastFiveMinData";
const OTHER_API = "https://api.m.jd.com/client.action?functionId=otherApi";

// 大屏页真实请求体的形状：表单编码，body 是一段 JSON（核心指标带 targets，近5分钟不带）
const coreBody = (targets) => `appid=plat-live-operate&functionId=queryCoreIndexNamesData&body=${encodeURIComponent(JSON.stringify({ liveId: "49714559", targets }))}`;
const last5mBody = `appid=plat-live-operate&functionId=queryOverviewLastFiveMinData&body=${encodeURIComponent(JSON.stringify({ liveId: "49714559" }))}`;
const coreResponse = JSON.stringify({ code: 0, result: { uv: 3780, onlineUv: 10, status: 1 } });
const last5mResponse = JSON.stringify({ code: 0, result: { uv: "18", uvChain: "20.0" } });
const emptyResponse = JSON.stringify({ code: 0, result: null });

// 用途：在一个假的大屏页环境里跑一遍页面脚本。喊出来的消息进 posted
function runPageScript() {
  const posted = [];
  const timers = [];
  let reply = "";
  class FakeXHR {
    responseType = "";
    open(method, url) { this.url = url; }
    send(...args) { this.sentBody = args[0]; }
    addEventListener(type, listener) { this.listeners = { ...(this.listeners ?? {}), [type]: listener }; }
  }
  const context = vm.createContext({
    URL, console, XMLHttpRequest: FakeXHR,
    location: { href: "https://jlive.jd.com/bigScreen?id=49714559", origin: "https://jlive.jd.com" },
    postMessage: (message) => posted.push(message),
    setInterval: (fn, ms) => { const timer = { fn, ms }; timers.push(timer); return timer; },
    fetch: async () => ({ clone: () => ({ text: async () => reply }) }),
  });
  vm.runInContext("globalThis.window = globalThis;", context);
  vm.runInContext(source, context);
  return { context, posted, timers, respond: (text) => { reply = text; } };
}

// 用途：把表单编码的请求体拆成「参数名 → 解码后的值」
function formParts(rawBody) {
  return Object.fromEntries(rawBody.split("&").map((part) => {
    const eq = part.indexOf("=");
    return [part.slice(0, eq), decodeURIComponent(part.slice(eq + 1))];
  }));
}

const plain = (value) => JSON.parse(JSON.stringify(value));

test("点菜单：全名单是 24 个指标，包含页面勾不到的两个", () => {
  const { context } = runPageScript();
  assert.equal(context.window.tclBigScreen.fullTargets.length, 24);
  assert.ok(context.window.tclBigScreen.fullTargets.includes("onlineUv"));
  assert.ok(context.window.tclBigScreen.fullTargets.includes("dealAmt"));
});

test("点菜单：核心指标请求的 targets 换成全名单，其余参数不动", () => {
  const { context } = runPageScript();
  const rewritten = context.window.tclBigScreen.rewriteBody(coreBody("uv,onlineUv"));
  const parts = formParts(rewritten);
  assert.equal(parts.appid, "plat-live-operate");
  assert.equal(parts.functionId, "queryCoreIndexNamesData");
  assert.equal(JSON.parse(parts.body).targets, context.window.tclBigScreen.fullTargets.join(","));
});

test("点菜单：body 参数不是合法 JSON、或者没有 body 参数、或者 body 不是字符串，都原样返回", () => {
  const { context } = runPageScript();
  assert.equal(context.window.tclBigScreen.rewriteBody("appid=plat-live-operate&body=%7B%22liveId%22"), "appid=plat-live-operate&body=%7B%22liveId%22");
  assert.equal(context.window.tclBigScreen.rewriteBody("appid=plat-live-operate&functionId=queryCoreIndexNamesData"), "appid=plat-live-operate&functionId=queryCoreIndexNamesData");
  assert.equal(context.window.tclBigScreen.rewriteBody(null), null);
});

test("页面用 XMLHttpRequest 调核心指标接口：发出去的 targets 被换成全名单，返回喊给插件且不带 status", () => {
  const page = runPageScript();
  const xhr = new page.context.XMLHttpRequest();
  xhr.open("POST", CORE_API);
  xhr.send(coreBody("uv"));
  assert.equal(JSON.parse(formParts(xhr.sentBody).body).targets, page.context.window.tclBigScreen.fullTargets.join(","));
  xhr.responseText = coreResponse;
  xhr.listeners.load();
  assert.deepEqual(plain(page.posted), [{ source: "tcl-live-plugin", type: "overview-core", metrics: { uv: 3780, onlineUv: 10 } }]);
});

test("页面用 XMLHttpRequest 调近5分钟接口：请求体不动，返回原样喊给插件", () => {
  const page = runPageScript();
  const xhr = new page.context.XMLHttpRequest();
  xhr.open("POST", LAST5M_API);
  xhr.send(last5mBody);
  assert.equal(xhr.sentBody, last5mBody);
  xhr.responseText = last5mResponse;
  xhr.listeners.load();
  assert.deepEqual(plain(page.posted), [{ source: "tcl-live-plugin", type: "overview-last5m", metrics: { uv: "18", uvChain: "20.0" } }]);
});

test("页面调的既不是核心指标也不是近5分钟接口：请求体不动、返回不看", () => {
  const page = runPageScript();
  const xhr = new page.context.XMLHttpRequest();
  xhr.open("POST", OTHER_API);
  xhr.send(coreBody("uv"));
  assert.equal(xhr.sentBody, coreBody("uv"));
  xhr.responseText = coreResponse;
  xhr.listeners?.load?.();
  assert.deepEqual(page.posted, []);
});

test("核心指标返回是空（京东对无效 targets 的回应）：不喊", () => {
  const page = runPageScript();
  const xhr = new page.context.XMLHttpRequest();
  xhr.open("POST", CORE_API);
  xhr.send(coreBody("uv"));
  xhr.responseText = emptyResponse;
  xhr.listeners.load();
  assert.deepEqual(page.posted, []);
});

test("页面用 fetch 调核心指标接口：不看返回、不喊（大屏页调大盘接口只用 XMLHttpRequest，脚本不改写 fetch）", async () => {
  const page = runPageScript();
  page.respond(coreResponse);
  await page.context.fetch(CORE_API);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(page.posted, []);
});

test("同版本重复注入跳过：版本标记相同就不重跑，页面上已挂的对象不被重建", () => {
  const page = runPageScript();
  page.context.window.tclBigScreen.marker = "old";
  vm.runInContext("globalThis.__tclHookVersions = { overview: '0.7.5' }; globalThis.__tclOverviewHookVersion = '0.7.5';", page.context);
  vm.runInContext(source, page.context);
  assert.equal(plain(page.context.window.tclBigScreen.marker), "old");
});

test("页面脚本每 60 秒喊一次「大屏页还开着」给插件", () => {
  const page = runPageScript();
  const alive = page.timers.find((t) => t.ms === 60000);
  assert.ok(alive, "没挂 60 秒心跳定时器");
  alive.fn();
  assert.deepEqual(plain(page.posted), [{ source: "tcl-live-plugin", type: "page-alive", page: "bigscreen", page_url: "https://jlive.jd.com/bigScreen?id=49714559" }]);
});
