// 桥接重挂的测试：插件装上或更新后，把桥和新版主环境钩子重新挂到所有开着的京东页面上，运营不用按 F5
import test from "node:test";
import assert from "node:assert/strict";
import { reinjectBridges } from "../../jd-live-capture/services/bridges.js";

// 用途：记下每次注入的假 chrome；failTabIds 里的标签注入时报错（模拟正在关闭的页面）
function chromeWith(tabs, failTabIds = []) {
  const injections = [];
  return {
    injections,
    runtime: { getManifest: () => ({ version: "0.7.5" }) },
    tabs: { query: async () => tabs },
    scripting: {
      executeScript: async ({ target, files, world, func, args }) => {
        if (failTabIds.includes(target.tabId)) throw new Error("无法注入");
        injections.push({
          tabId: target.tabId,
          files: files ? [...files] : null,
          world: world || "ISOLATED",
          hasFunc: typeof func === "function",
          args: args || [],
        });
      },
    },
  };
}

test("重挂桥和钩子：后台页挂桥+版本标记+两个钩子，大屏页挂桥+版本标记+大屏钩子，其它京东页只挂桥", async () => {
  const chrome = chromeWith([
    { id: 11, url: "https://jlive.jd.com/my/room?id=1" },
    { id: 12, url: "https://jlive.jd.com/bigScreen?id=1" },
    { id: 13, url: "https://jlive.jd.com/my/listNew" },
  ]);
  await reinjectBridges(chrome);
  assert.deepEqual(chrome.injections, [
    { tabId: 11, files: ["jd-page/page-bridge.js"], world: "ISOLATED", hasFunc: false, args: [] },
    { tabId: 11, files: null, world: "MAIN", hasFunc: true, args: ["0.7.5"] },
    { tabId: 11, files: ["jd-page/page-hook.js", "jd-page/danmaku-hook.js"], world: "MAIN", hasFunc: false, args: [] },
    { tabId: 12, files: ["jd-page/page-bridge.js"], world: "ISOLATED", hasFunc: false, args: [] },
    { tabId: 12, files: null, world: "MAIN", hasFunc: true, args: ["0.7.5"] },
    { tabId: 12, files: ["jd-page/overview-hook.js"], world: "MAIN", hasFunc: false, args: [] },
    { tabId: 13, files: ["jd-page/page-bridge.js"], world: "ISOLATED", hasFunc: false, args: [] },
  ]);
});

test("重挂桥和钩子：没有编号的标签跳过；注不进去的标签跳过、别的照挂", async () => {
  const chrome = chromeWith([
    { id: null, url: "https://jlive.jd.com/my/room?id=1" },
    { id: 13, url: "https://jlive.jd.com/bigScreen?id=1" },
    { id: 14, url: "https://jlive.jd.com/bigScreen?id=2" },
  ], [13]);
  await reinjectBridges(chrome);
  assert.deepEqual(chrome.injections, [
    { tabId: 14, files: ["jd-page/page-bridge.js"], world: "ISOLATED", hasFunc: false, args: [] },
    { tabId: 14, files: null, world: "MAIN", hasFunc: true, args: ["0.7.5"] },
    { tabId: 14, files: ["jd-page/overview-hook.js"], world: "MAIN", hasFunc: false, args: [] },
  ]);
});

test("重挂桥和钩子：一个京东页面都没开，什么都不做", async () => {
  const chrome = chromeWith([]);
  await reinjectBridges(chrome);
  assert.deepEqual(chrome.injections, []);
});
