// 桥接重挂：插件装上或更新后，把桥接脚本和新版主环境钩子重新挂到所有开着的京东页面上。
// 页面里旧桥已和新插件失联（消息送不出去），旧钩子还跑着旧逻辑——换上新桥、塞进新钩子，旧页面立刻用上新逻辑，运营不用按 F5。
// 钩子带版本标记防重：版本相同就不重跑，版本不同或从没跑过才重跑
// 用途：找出所有开着的京东页面，逐个重挂桥、写下新版本、按页面类型塞进对应主环境钩子；
// 每一步注不进去的（正在关闭的标签等）跳过，下次重开自然挂上
export async function reinjectBridges(chrome) {
  const version = chrome.runtime.getManifest().version;
  const tabs = await chrome.tabs.query({ url: "https://jlive.jd.com/*" });
  for (const tab of tabs) {
    if (!tab.id || !tab.url) continue;
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["jd-page/page-bridge.js"] });
    } catch {
      // 注不进去的页面跳过
    }
    const hookFiles = tab.url.includes("/my/room") ? ["jd-page/page-hook.js", "jd-page/danmaku-hook.js"]
      : tab.url.includes("/bigScreen") ? ["jd-page/overview-hook.js"] : [];
    if (hookFiles.length === 0) continue;
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, world: "MAIN", func: markVersions, args: [version] });
    } catch {
      // 注不进去的页面跳过
    }
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, world: "MAIN", files: hookFiles });
    } catch {
      // 注不进去的页面跳过
    }
  }
}

// 用途：在页面主环境里写下这版插件的版本号，钩子脚本据此判断要不要重跑。这个函数会被 Chrome 原样放进页面执行，不能引用外面任何变量
function markVersions(version) {
  window.__tclHookVersions = Object.assign(window.__tclHookVersions || {}, { page: version, danmaku: version, overview: version });
}


// 用途：绑定切换后，请所有开着的后台页里的钩子重问一次直播详情接口，把切换绑定时丢掉的播放地址补回来
export async function requestStreamRefetch(chrome) {
  const tabs = await chrome.tabs.query({ url: "https://jlive.jd.com/*" });
  for (const tab of tabs) {
    if (!tab.id || !tab.url || !tab.url.includes("/my/room")) continue;
    try {
      await chrome.tabs.sendMessage(tab.id, { type: "refetch-stream" });
    } catch {
      // 正在关闭的页面跳过
    }
  }
}
