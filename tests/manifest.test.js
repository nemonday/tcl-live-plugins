// 清单文件的守卫测试：引用的文件都在、申请的主机和采集服务对得上
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ENVIRONMENTS } from "../jd-live-capture/tools/environments.js";

const pluginDir = fileURLToPath(new URL("../jd-live-capture/", import.meta.url));
const manifest = JSON.parse(readFileSync(`${pluginDir}manifest.json`, "utf8"));

test("清单：后台脚本、面板页面、图标都存在", () => {
  assert.ok(existsSync(pluginDir + manifest.background.service_worker));
  assert.ok(existsSync(pluginDir + manifest.action.default_popup));
  for (const icon of Object.values(manifest.icons)) assert.ok(existsSync(pluginDir + icon));
  for (const icon of Object.values(manifest.action.default_icon)) assert.ok(existsSync(pluginDir + icon));
});

test("清单：每个脚本 import 的文件都存在", () => {
  const scripts = readdirSync(pluginDir, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".js"));
  assert.ok(scripts.length >= 4, `只找到 ${scripts.length} 个脚本，遍历可能没生效`);
  for (const script of scripts) {
    for (const [, specifier] of readFileSync(pluginDir + script, "utf8").matchAll(/from "(\.{1,2}\/[^"]+)"/g)) {
      const target = new URL(specifier, `file://${pluginDir}${script}`).pathname;
      assert.ok(existsSync(target), `${script} 引用的 ${specifier} 不存在`);
    }
  }
});

test("清单：每个采集服务的地址都已申请访问权限，否则面板连不上", () => {
  for (const { baseUrl } of Object.values(ENVIRONMENTS)) {
    assert.ok(manifest.host_permissions.includes(`${new URL(baseUrl).origin}/*`), `${baseUrl} 不在 host_permissions 里`);
  }
});
