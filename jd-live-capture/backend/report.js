// 和后端打交道：插件报到接口（带房间号是绑定或强制绑定，不带是按设备码找回绑定）、解绑接口、上报播放地址接口
// 用途：向后端发一个 JSON 请求并统一整理回应：成功返回 ok 和 data；失败返回 ok 为 false 加状态码、错误码、原因；连不上说人话，不抛异常
async function post(baseUrl, path, payload) {
  try {
    const response = await fetch(`${baseUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = await response.json();
    if (response.ok) return { ok: true, data: body.data };
    return { ok: false, status: response.status, code: body.code, error: body.message, data: body.data };
  } catch (error) {
    return { ok: false, error: `连不上采集服务（${baseUrl}），请确认后端已经启动` };
  }
}

// 用途：发一次报到。force 为真表示直播间被别的设备占着也要接手（换电脑直播用）
export function report(baseUrl, { platform, deviceId, pluginVersion, liveRoomId = null, force = false }) {
  return post(baseUrl, "/api/plugin/report", { platform, device_id: deviceId, plugin_version: pluginVersion, live_room_id: liveRoomId, force });
}

// 用途：告诉后端「我不绑这间直播间了」
export function unbind(baseUrl, { platform, deviceId, liveRoomId }) {
  return post(baseUrl, "/api/plugin/unbind", { platform, device_id: deviceId, live_room_id: liveRoomId });
}

// 用途：报「我负责的房间在播，播放地址是这个」
export function reportScene(baseUrl, { deviceId, liveRoomId, streamUrl }) {
  return post(baseUrl, "/api/plugin/scene", { device_id: deviceId, live_room_id: liveRoomId, stream_url: streamUrl });
}

// 用途：报「这一分钟的大盘数据」
export function reportOverview(baseUrl, { deviceId, liveRoomId, minuteTs, metrics }) {
  return post(baseUrl, "/api/plugin/overview", { device_id: deviceId, live_room_id: liveRoomId, minute_ts: minuteTs, metrics });
}

// 用途：报「来了一条弹幕」
export function reportComment(baseUrl, { deviceId, liveRoomId, msgId, nick, content, occurredAt }) {
  return post(baseUrl, "/api/plugin/comments", { device_id: deviceId, live_room_id: liveRoomId, msg_id: msgId, nick, content, occurred_at: occurredAt });
}

// 用途：报「我负责的房间下播了」
export function reportStatus(baseUrl, { deviceId, liveRoomId, state }) {
  return post(baseUrl, "/api/plugin/status", { device_id: deviceId, live_room_id: liveRoomId, state });
}

// 用途：报「现场结论」：哪些页面开着、弹幕通道通不通（插件每 60 秒一份，后端据此告诉运营数据为什么没进来）
export function reportHealth(baseUrl, { deviceId, liveRoomId, pages, danmaku }) {
  return post(baseUrl, "/api/plugin/health", {
    device_id: deviceId, live_room_id: liveRoomId, pages,
    danmaku: { ws_connected: danmaku.wsConnected, frames: danmaku.frames, last_frame_at: danmaku.lastFrameAt },
  });
}
