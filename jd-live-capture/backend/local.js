// 本机值守软件的采集接收口：插件抓到什么就往这里发；不再认识后端、房间、环境、设备码

export const LOCAL_CAPTURE_URL = "http://127.0.0.1:18765/events";
export const LOCAL_HEALTH_URL = "http://127.0.0.1:18765/health";

// 用途：把插件后台收到的页面消息转成值守软件认的事件（类型 + 字段）；不认识的消息返回 null
export function toLocalEvent(message, pluginVersion) {
  if (!message || typeof message !== "object") return null;
  switch (message.type) {
    case "page-stream":
      return { type: "stream", stream_url: message.url, plugin_version: pluginVersion };
    case "page-overview-core":
      return { type: "overview-core", metrics: message.metrics, plugin_version: pluginVersion };
    case "page-overview-last5m":
      return { type: "overview-last5m", metrics: message.metrics, plugin_version: pluginVersion };
    case "page-comment": {
      const comment = message.comment || {};
      return {
        type: "comment", msg_id: comment.msgId, nick: comment.nick ?? "", content: comment.content,
        occurred_at: comment.occurredAt, plugin_version: pluginVersion,
      };
    }
    case "page-livestatus":
      return message.state === "offline" ? { type: "offline", plugin_version: pluginVersion } : null;
    case "page-alive":
      return { type: "page-alive", page: message.page, page_url: message.pageUrl || "", plugin_version: pluginVersion };
    case "danmaku-health":
      return {
        type: "danmaku-health", ws_connected: message.wsConnected === true,
        frames: Number(message.frames) || 0, last_frame_at: message.lastFrameAt || null,
        plugin_version: pluginVersion,
      };
    default:
      return null;
  }
}

// 用途：把事件发到本机值守软件；发不出去只返回失败，不抛异常，不保留、不自愈（由 agent 看现场处理）
export async function postLocalEvent(event, url = LOCAL_CAPTURE_URL, fetchImpl = fetch) {
  try {
    const response = await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(event),
      keepalive: true,
    });
    return { ok: response.ok };
  } catch (error) {
    return { ok: false, error: String(error) };
  }
}
