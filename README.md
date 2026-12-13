# Redline · DSH 原生插件 0.3.0

## 在 DSH「发现」里一键安装

1. 打开 **插件 → 实验性插件**，启用「自定义插件索引」（较早版本称「自定义插件市场」）。
2. 在 **发现 → 添加索引源** 粘贴下面这一行，选择 **Redline 红笔圈改** 安装：

```text
https://raw.githubusercontent.com/Tianyichi123/redline/refs/heads/codex/dsh-market/index.json
```

3. 在 DSH 会话中选定前端项目并启动开发服务，说 **「打开 Redline」**，再从右侧栏选择 **Redline**（同时兼容 DSH Web 与 Electron 桌面端）。若默认的 4399 被占用，填入 Agent 返回的端口并点「连接」。

该索引由 Redline 项目维护，符合 [DSH 官方索引格式](https://deepseek-harness.github.io/deepseek-harness/guide/plugin-market.html)，每个版本均锁定完整 Git 提交。已有旧版或整合版入口时请先停用重复插件，项目中的 `.redline/` 历史不受影响。

**离线安装**：从 [GitHub 下载插件包](https://github.com/Tianyichi123/redline/releases/download/v0.3.0/redline-dsh-0.3.0.tgz)，在 DSH 的「添加插件」选择本地 tgz；CLI 执行 `dsh plugin --profile desktop add ./redline-dsh-0.3.0.tgz --offline --ignore-scripts`（按需修改 `desktop`）。

## 在侧栏里圈改与对比

插件内置运行时和六个本地工具，按 DSH 当前会话目录自动隔离多项目，只在你请求打开时按需启动代理。连接成功后可直接点侧栏顶部的 **红笔 / 批注中心 / 时光机** 快捷按钮：

- **红笔圈改（`Alt+R`）**：画完后可直接滚动页面，笔迹平滑跟随；按住 `Space` 临时穿透点击页面；支持重做、发送前设优先级与 `⌘/Ctrl+Enter` 快速发送。
- **批注中心（`Alt+Q`）**：`↑ ↓` 切换记录，「定位到页面」高亮目标，一键复制筛选结果给 AI。
- **时光机（`Alt+T`）**：分界线/洋葱皮对比与布局回归详情，恢复前自动备份。
- 若项目开发服务未启动，先按项目说明启动前端；若网页禁止嵌入，点击右上角「在浏览器中打开」。

请仅在可信本地工作区启用。插件可读取页面文字、源码位置与裁剪图并在确认后恢复工作区文件。

[三端整合版与完整安装指南](https://github.com/Tianyichi123/redline/blob/main/docs/install.zh-CN.md)
