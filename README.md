# tcl-live-plugins

直播运营平台的浏览器插件。装在开播电脑的 Chrome 里，只做一件事：从京东直播页面抓数据，交给本机值守软件 `tcl-live-guard`。房间、绑定、转发后台都由值守软件负责（2026-12-29 方案，见 tcl-live-guard 的 ADR 0005）。

## 现状

京东插件只做页面适配与采集：

- 中控台页（`jlive.jd.com/my/room?id=…`）：从「直播详情」接口认播放地址，从「主播弹幕」长连接解析弹幕、报弹幕连接状态、判断下播。
- 大屏页（`jlive.jd.com/bigScreen?id=…`）：把核心指标 / 近 5 分钟指标请求的 targets 补全，返回的指标交给值守软件。
- 两个页面每 60 秒报一次「页面还开着」。
- 抓到就发到本机：`http://127.0.0.1:118765/events`（JSON），**不再认识后端**。

不再做：选采集服务、选房间、绑定/解绑/强制绑定、设备码/抽屉、拒绝标记、每 30 秒向后端报到、同 URL/消息去重、分钟聚合、健康统计、插件更新后重挂桥/重取流。这些都在值守软件里；换直播间只动值守软件。没有数据时由 agent 看值守软件的采集健康去开/刷新页面。

## 目录

```
jd-live-capture/        京东插件，Chrome 里加载的就是这个目录
  manifest.json         清单：名字、权限、哪些脚本跑在哪里
  background.js         后台入口：只把页面桥转来的消息发到本机值守软件
  backend/local.js      本机接收口 + 页面消息到事件的映射
  jd-page/              跑在京东直播后台页和大屏页里的脚本（钩子/桥/弹幕/大屏）
  popup/                只读状态面板（连接情况、绑定、采集状态）
  icons/                图标
tests/                  测试，目录和被测文件一一对应
```

业务层（`services/`）、基础层（`tools/`）已退役；面板保留为只读状态页。

## 安装（开发模式）

1. 先在开播电脑上运行值守软件 `tcl-live-guard` 的本机接收服务（默认 `127.0.0.1:118765`）。
2. Chrome 地址栏打开 `chrome://extensions/`，打开右上角的**开发者模式**。
3. 点**加载已解压的扩展程序**，选本仓库的 `jd-live-capture/` 目录。
4. 开播时打开京东直播后台页（`jlive.jd.com/my/room?id=…`）和大屏页（`jlive.jd.com/bigScreen?id=…`）。插件会自己把数据交给值守软件，不需要在插件里选房间或点绑定。
5. 点工具栏的「京东直播采集」图标可以打开只读状态面板：插件版本、值守软件是否连上、值守房间/绑定状态、中控台/大屏/弹幕状态和最近事件。
6. 换直播间只改值守软件里的值守单元，插件不用做动作。
7. 插件更新后，旧页面需要刷新（重挂桥/重取流已退役，由 agent 负责开/刷新页面）。

## 发布（GitHub Releases，软件从这里更新插件）

1. 只改 `jd-live-capture/manifest.json` 里的 `version`（例如 `0.8.1`）。
2. 提交后打 tag `v0.8.1` 并 push tag。
3. `.github/workflows/release.yml` 会自动跑测试、打出 `jd-live-capture.zip`（manifest 在 zip 根目录）和 `index.json`（含 version、sizeKB、sha256），创建 GitHub Release。
4. 值守软件读取固定地址 `https://github.com/nemonday/tcl-live-plugins/releases/latest/download/index.json`，和本机已装版本比较；`needs_update=true` 时再下载、校验 sha256、安装并重新加载扩展。

不再需要更新 `tcl-live-ops` 里的插件清单 / 版本文件；后端只接收数据。

## 测试

```bash
npm test
```

## 相关仓库

- `tcl-live-guard`：本机值守软件，接收本插件的数据、归属后转发后端。
- `tcl-live-ops`：后端和前端，由值守软件转发数据。
- `tcl-live`：老仓库，插件的上一版在 `extension/` 里。
