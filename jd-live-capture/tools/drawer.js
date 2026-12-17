// 抽屉：借用采集服务网站的一个页面，把设备码存进那个网站的本地存储。它不属于插件，删插件也不会被清掉
export const DRAWER_PATH = "/api/plugin/drawer";
export const DEVICE_KEY = "tclLivePlugin.deviceId";

// 用途：在抽屉页面里读一个键。这个函数会被 Chrome 原样放进页面执行，不能引用外面任何变量
function readKey(key) {
  return localStorage.getItem(key);
}

// 用途：在抽屉页面里写一个键。同上，不能引用外面任何变量
function writeKey(key, value) {
  localStorage.setItem(key, value);
  return value;
}

// 用途：悄悄打开抽屉页面，往里放一段脚本读写，然后立刻关掉。失败返回 ok=false，不抛异常
export async function openDrawer(chrome, baseUrl, func, args) {
  let tabId = null;
  let listener = null;
  const loaded = new Promise((resolve) => {
    listener = (updatedTabId, changeInfo) => {
      if (updatedTabId === tabId && changeInfo.status === "complete") resolve();
    };
    chrome.tabs.onUpdated.addListener(listener);
  });
  try {
    tabId = (await chrome.tabs.create({ url: baseUrl + DRAWER_PATH, active: false })).id;
    await loaded;
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId }, func, args });
    return { ok: true, value: result === null ? "" : result };
  } catch (error) {
    return { ok: false, error: `打不开采集服务的页面（${baseUrl}），请确认后端已经启动` };
  } finally {
    chrome.tabs.onUpdated.removeListener(listener);
    if (tabId !== null) await chrome.tabs.remove(tabId);
  }
}

// 用途：读出抽屉里的设备码，没有就是空串
export function readDeviceId(chrome, baseUrl) {
  return openDrawer(chrome, baseUrl, readKey, [DEVICE_KEY]);
}

// 用途：把设备码写进抽屉
export function writeDeviceId(chrome, baseUrl, deviceId) {
  return openDrawer(chrome, baseUrl, writeKey, [DEVICE_KEY, deviceId]);
}
