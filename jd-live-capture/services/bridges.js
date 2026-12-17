// 桥接重挂：插件装上或更新后，把桥接脚本重新挂到所有开着的京东页面上。
// 页面里旧桥已和新插件失联（消息送不出去），主环境钩子还在正常发消息——换上新桥链路立刻恢复，运营不用按 F5。
// 只重挂桥、不重挂主环境钩子：钩子版本很少变，页面第二天重开时自然加载新代码
// 用途：找出所有开着的京东页面并逐个重挂桥；注不进去的（正在关闭的标签等）跳过，下次重开自然挂上
export async function reinjectBridges(chrome) {
  const tabs = await chrome.tabs.query({ url: "https://jlive.jd.com/*" });
  for (const tab of tabs) {
    if (!tab.id || !tab.url) continue;
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["jd-page/page-bridge.js"] });
    } catch {
      // 注不进去的页面跳过
    }
  }
}
