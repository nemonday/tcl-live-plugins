// 桥接重挂的测试：插件装上或更新后，把桥重新挂到所有开着的京东页面上，运营不用按 F5
import test from "node:test";
import assert from "node:assert/strict";
import { reinjectBridges } from "../../jd-live-capture/services/bridges.js";

// 用途：记下每次注入的假 chrome；failTabIds 里的标签注入时报错（模拟正在关闭的页面）
function chromeWith(tabs, failTabIds = []) {
  const injections = [];
  return {
    injections,
    tabs: { query: async () => tabs },
    scripting: {
      executeScript: async ({ target, files }) => {
        if (failTabIds.includes(target.tabId)) throw new Error("无法注入");
        injections.push({ tabId: target.tabId, files });
      },
    },
  };
}

test("重挂桥：所有开着的京东页面都重新挂上桥接脚本", async () => {
  const chrome = chromeWith([
    { id: 11, url: "https://jlive.jd.com/my/room?id=1" },
    { id: 12, url: "https://jlive.jd.com/bigScreen?id=1" },
  ]);
  await reinjectBridges(chrome);
  assert.deepEqual(chrome.injections, [
    { tabId: 11, files: ["jd-page/page-bridge.js"] },
    { tabId: 12, files: ["jd-page/page-bridge.js"] },
  ]);
});

test("重挂桥：没有编号的标签跳过；注不进去的页面跳过、别的照挂", async () => {
  const chrome = chromeWith([
    { id: null, url: "https://jlive.jd.com/my/room?id=1" },
    { id: 13, url: "https://jlive.jd.com/bigScreen?id=1" },
    { id: 14, url: "https://jlive.jd.com/bigScreen?id=2" },
  ], [13]);
  await reinjectBridges(chrome);
  assert.deepEqual(chrome.injections, [{ tabId: 14, files: ["jd-page/page-bridge.js"] }]);
});

test("重挂桥：一个京东页面都没开，什么都不做", async () => {
  const chrome = chromeWith([]);
  await reinjectBridges(chrome);
  assert.deepEqual(chrome.injections, []);
});
