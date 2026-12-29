// 京东采集插件的后台脚本：只把页面里抓到的数据转发给本机值守软件。不记房间、不绑定、不存设备、不选环境、不重试、不刷新页面
import { postLocalEvent, toLocalEvent } from "./backend/local.js";

// 用途：收页面桥转来的消息，转成本机值守软件认的事件并发过去；返回 true 保住消息通道直到发出结果
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const event = toLocalEvent(message, chrome.runtime.getManifest().version);
  if (!event) return false;
  postLocalEvent(event).then(sendResponse);
  return true;
});
