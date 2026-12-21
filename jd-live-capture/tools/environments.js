// 采集服务清单：面板「采集服务」下拉的选项，键会存进本机设置；新增地址时要同步加进 manifest 的 host_permissions
export const ENVIRONMENTS = {
  prod: { label: "线上 · 139.159.151.196", baseUrl: "http://139.159.151.196" },
  local: { label: "本地验证 · 127.0.0.1:8000", baseUrl: "http://127.0.0.1:8000" },
};
