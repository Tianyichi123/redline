# Redline · Codex 插件 v0.2.0

使用 Node.js 22.14+。解压后在含 `.agents/` 和 `plugins/` 的目录运行一次。

```sh
codex plugin marketplace add .
codex plugin add redline-codex@redline
```

重新打开前端项目，保持项目自身的开发服务运行，在对话中选择 Redline 并说「打开 Redline」。按 Option/Alt+R 圈改并发送，再说「按优先级处理我的批注，拍帧验证」。Option/Alt+Q 进入批注中心，Option/Alt+T 对比快照。

发行 ZIP 内置本地 MCP 服务，宿主需能找到 Node。直接从 GitHub 仓库添加市场时，首次使用由 npx 获取固定版本的 CLI。两种安装方式任选一种。若宿主传入的工作目录与项目不同，请停用旧入口，改用整合包的项目选择器固定目录。

[中文使用手册](https://github.com/Tianyichi123/redline/blob/main/docs/install.zh-CN.md)
