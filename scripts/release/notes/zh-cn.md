## Redline v0.1.0 中文主版

网页上哪里需要调整，直接画圈。Redline 把手绘标记、页面局部截图、元素和候选源码位置交给编码助手。修改后打开时光机对比两帧，查看布局回归。回滚前会保留一份备份。

- **红笔圈改**。画圈、拉箭头、框选、贴便签，发送后进入本地批注队列。
- **视觉时光机**。源码与画面一起拍帧，支持滑块、叠图、布局回归框和带备份的回滚。
- **本地预览**。在代理地址使用红笔，原有 Vite 热更新保持可用。使用 Alt+R 圈改，Alt+T 对比。

[8 秒演示](https://github.com/Tianyichi123/redline/releases/download/v0.1.0/redline-demo.gif) · [中文说明](https://github.com/Tianyichi123/redline/blob/v0.1.0/README.zh-CN.md) · [英文说明](https://github.com/Tianyichi123/redline/blob/v0.1.0/README.md)

### 快速试用

下载 `redline-0.1.0-zh-CN.zip`，进入解压的 `redline/` 目录。需要 Node.js 22.14+ 和 pnpm 11.25.0。

```sh
pnpm install --frozen-lockfile
pnpm dev:demo
```

在自己的项目中使用时，可以安装本页的 `redline-cli-0.1.0.tgz`。先照常启动前端服务，再从应用根目录运行安装好的 `redline`。源码包包含中文操作手册、英文 README、项目架构、演示与插件源码。下载后可以用 `SHA256SUMS.txt` 校验。

### 插件发行

[Codex](https://github.com/Tianyichi123/redline/releases/tag/v0.1.0-codex) · [DSH](https://github.com/Tianyichi123/redline/releases/tag/v0.1.0-dsh) · [Antigravity](https://github.com/Tianyichi123/redline/releases/tag/v0.1.0-antigravity)
