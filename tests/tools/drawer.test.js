// 抽屉读写的测试：用假的 chrome 和假的页面本地存储
import test from "node:test";
import assert from "node:assert/strict";
import { DEVICE_KEY, readDeviceId, writeDeviceId } from "../../jd-live-capture/tools/drawer.js";

const baseUrl = "http://127.0.0.1:8000";

// 用途：假的页面本地存储，行为和浏览器里的一样：没有的键返回 null
function fakePageStorage() {
  const data = {};
  Object.defineProperty(globalThis, "localStorage", {
    value: { getItem: (key) => data[key] ?? null, setItem: (key, value) => { data[key] = String(value); } },
    configurable: true,
    writable: true,
  });
  return data;
}

// 用途：和 chrome 的标签页、脚本接口签名一致的假对象，记下开过哪些标签页、关过哪些
function fakeChrome() {
  const listeners = new Set();
  const chrome = {
    opened: [],
    removed: [],
    listenerCount: () => listeners.size,
    tabs: {
      onUpdated: { addListener: (fn) => listeners.add(fn), removeListener: (fn) => listeners.delete(fn) },
      create: async ({ url, active }) => {
        const tab = { id: chrome.opened.length + 1, url, active };
        chrome.opened.push(tab);
        setTimeout(() => { for (const fn of listeners) fn(tab.id, { status: "complete" }); }, 0);
        return tab;
      },
      remove: async (tabId) => { chrome.removed.push(tabId); },
    },
    scripting: { executeScript: async ({ func, args }) => [{ result: func(...args) }] },
  };
  return chrome;
}

test("抽屉：读的时候悄悄打开采集服务上的抽屉页面，读完立刻关掉", async () => {
  const page = fakePageStorage();
  const chrome = fakeChrome();
  const result = await readDeviceId(chrome, baseUrl);
  assert.deepEqual(result, { ok: true, value: "" });
  assert.equal(chrome.opened.length, 1);
  assert.equal(chrome.opened[0].url, `${baseUrl}/api/plugin/drawer`);
  assert.equal(chrome.opened[0].active, false);
  assert.deepEqual(chrome.removed, [chrome.opened[0].id]);
  assert.equal(chrome.listenerCount(), 0);
  assert.deepEqual(page, {});
});

test("抽屉：写进去的设备码，下一次读出来还是它；存的是字符串", async () => {
  const page = fakePageStorage();
  const chrome = fakeChrome();
  assert.deepEqual(await writeDeviceId(chrome, baseUrl, "a1b2c3d4e5f6"), { ok: true, value: "a1b2c3d4e5f6" });
  assert.equal(page[DEVICE_KEY], "a1b2c3d4e5f6");
  assert.deepEqual(await readDeviceId(chrome, baseUrl), { ok: true, value: "a1b2c3d4e5f6" });
  assert.equal(chrome.opened.length, 2);
  assert.deepEqual(chrome.removed, [1, 2]);
});

test("抽屉：采集服务的页面打不开时说人话，不抛异常，也不留下标签页", async () => {
  const chrome = fakeChrome();
  chrome.tabs.create = async () => { throw new Error("No window"); };
  const result = await readDeviceId(chrome, baseUrl);
  assert.equal(result.ok, false);
  assert.match(result.error, /打不开采集服务的页面/);
  assert.match(result.error, /127\.0\.0\.1:8000/);
  assert.equal(chrome.listenerCount(), 0);
});

test("抽屉：往页面里放脚本失败时也说人话，并且把已经打开的标签页关掉", async () => {
  const chrome = fakeChrome();
  chrome.scripting.executeScript = async () => { throw new Error("cannot access"); };
  const result = await writeDeviceId(chrome, baseUrl, "a1b2c3d4e5f6");
  assert.equal(result.ok, false);
  assert.match(result.error, /打不开采集服务的页面/);
  assert.deepEqual(chrome.removed, [1]);
});
