// 本文件职责：插件面板接线——读本机值守软件的 /health，只读显示连接、绑定和采集状态
import { LOCAL_HEALTH_URL } from "../backend/local.js";
import { describeHealth } from "./status.js";

const versionEl = document.getElementById("version");
const heroTitleEl = document.getElementById("heroTitle");
const heroSubtitleEl = document.getElementById("heroSubtitle");
const stateBadgeEl = document.getElementById("stateBadge");
const summaryEl = document.getElementById("summary");
const refreshBtn = document.getElementById("refresh");

versionEl.textContent = `v${chrome.runtime.getManifest().version}`;

// 用途：按这份状态画面板（不改任何东西）
function render(view) {
  heroTitleEl.textContent = view.title;
  heroSubtitleEl.textContent = view.subtitle;
  stateBadgeEl.textContent = view.badge;
  stateBadgeEl.className = `badge ${view.badgeClass}`;
  summaryEl.replaceChildren(...view.lines.map(([label, value]) => {
    const line = document.createElement("div");
    line.className = "status-line";
    const name = document.createElement("strong");
    name.textContent = `${label}：`;
    line.append(name, value);
    return line;
  }));
}

// 用途：从本机值守软件读 /health；连不上也只是显示「未连接」，不报错不重试
async function load() {
  refreshBtn.disabled = true;
  let health = null;
  try {
    const response = await fetch(LOCAL_HEALTH_URL, { cache: "no-store" });
    if (response.ok) health = await response.json();
  } catch {
    health = null;
  }
  render(describeHealth(health));
  refreshBtn.disabled = false;
}

refreshBtn.addEventListener("click", load);
load();
setInterval(() => { if (!document.hidden) load(); }, 5000);
