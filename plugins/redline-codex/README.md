# Redline · Codex 中文插件 v0.1.0

插件提供红笔工作流 Skill 和 stdio MCP 配置。需要 Node.js 22.14+ 和支持本地插件市场的 Codex。先安装发行包中的 CLI，使 Codex 能从 PATH 找到 `redline`。

```sh
npm install --global https://github.com/Tianyichi123/redline/releases/download/v0.1.0/redline-cli-0.1.0.tgz
redline --version
```

解压插件 ZIP。在包含 `.agents/` 和 `plugins/` 的目录执行以下命令。

```sh
codex plugin marketplace add .
codex plugin add redline-codex@redline
```

从要圈改的应用根目录启动前端服务、Codex 和 Redline 代理。打开代理打印的浏览器地址，按 Alt+R 添加批注，再请 Codex 用红笔工作流处理。按 Alt+T 对比拍帧。

当桌面宿主无法继承 PATH，或者希望固定项目根目录时，请关闭原生插件的 MCP，使用 `redline init --host codex --dry-run` 预览绝对路径配置。确认项目根目录后执行 `redline init --host codex` 并重启 Codex。继续使用安装的插件 Skill 或初始化安装的 Skill 均可。

[中文主版与操作手册](https://github.com/Tianyichi123/redline/releases/tag/v0.1.0) · [Codex 插件格式](https://developers.openai.com/plugins/build/plugins)
