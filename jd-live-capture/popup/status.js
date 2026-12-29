// 本文件职责：把值守软件 /health 转成插件状态面板要显示的中文状态（纯函数，方便 Node 测试）

const EVENT_LABELS = {
  "page-alive": "页面心跳",
  "danmaku-health": "弹幕健康",
  stream: "播放地址",
  "overview-core": "大盘指标",
  "overview-last5m": "近5分钟",
  comment: "弹幕",
  offline: "下播",
};

function bindingText(binding = {}) {
  if (binding.status === "bound") return "已绑定";
  if (binding.status === "conflict") {
    return `被其他电脑占用${binding.holder ? `（尾号 ${String(binding.holder).slice(-4)}）` : ""}`;
  }
  if (binding.status === "error") return `绑定失败：${binding.error || "未知原因"}`;
  if (binding.status === "uninitialized") return "还没初始化";
  if (binding.status === "unknown") return "还没检查";
  return binding.status || "未知";
}

function formatTime(value) {
  const time = new Date(value);
  if (Number.isNaN(time.getTime())) return String(value);
  return time.toLocaleTimeString("zh-CN", { hour12: false });
}

function eventsText(lastEvents = {}) {
  const items = Object.entries(lastEvents)
    .filter(([, when]) => when)
    .sort((a, b) => String(b[1]).localeCompare(String(a[1])))
    .slice(0, 3)
    .map(([type, when]) => `${EVENT_LABELS[type] || type} ${formatTime(when)}`);
  return items.length ? items.join(" / ") : "还没有收到数据";
}

// 用途：把 /health 响应转成面板 title / subtitle / badge / lines
export function describeHealth(health) {
  if (!health || typeof health !== "object") {
    return {
      connected: false,
      title: "连不上本机值守软件",
      subtitle: "请确认本机值守软件正在运行（采集接收 127.0.0.1:18765）",
      badge: "未连接",
      badgeClass: "bad",
      lines: [],
    };
  }
  const target = health.target || {};
  const binding = health.binding || {};
  const pages = health.pages || {};
  const danmaku = health.danmaku || {};
  const lines = [];
  lines.push(["值守房间", target.initialized ? target.room_name || `房间 #${target.room_id}` : "还没初始化"]);
  lines.push(["绑定状态", bindingText(binding)]);
  lines.push(["中控台页面", pages.myroom ? "已打开" : "未打开"]);
  lines.push(["大屏页面", pages.bigscreen ? "已打开" : "未打开"]);
  lines.push(["弹幕通道", danmaku.ws_connected ? `已连接（收帧 ${Number(danmaku.frames) || 0}）` : "未连接"]);
  lines.push(["最近事件", eventsText(health.last_events)]);
  if (health.last_error) lines.push(["最近错误", String(health.last_error)]);
  return {
    connected: true,
    title: "本机值守软件已连接",
    subtitle: "插件只负责采集，数据交给值守软件；换直播间由值守软件负责",
    badge: "已连接",
    badgeClass: "ok",
    lines,
  };
}
