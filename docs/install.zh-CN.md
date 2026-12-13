# Redline v0.1.0 中文安装教程

Redline 给本地开发页面加上红笔和视觉时光机。在浏览器标出界面问题后，编码助手可以通过 MCP 读取批注、截图和候选源码。改完后可对比快照，必要时恢复文件。

## 选择版本

| 你想在哪里用 | 下载 | 安装步骤 |
| --- | --- | --- |
| 试用演示，或在浏览器独立使用 | [中文主版](https://github.com/Tianyichi123/redline/releases/tag/v0.1.0) | [独立运行](#独立运行) |
| 在 Codex 里读取红笔批注 | [Codex 插件版](https://github.com/Tianyichi123/redline/releases/tag/v0.1.0-codex) | [Codex](#codex) |
| 从 DSH 侧栏直接预览和圈改 | [DSH 插件版](https://github.com/Tianyichi123/redline/releases/tag/v0.1.0-dsh) | [DSH](#dsh) |
| 在 Antigravity 对话中查看对比卡片 | [Antigravity 插件版](https://github.com/Tianyichi123/redline/releases/tag/v0.1.0-antigravity) | [Antigravity](#antigravity) |

四个版本都需要 **Node.js 22.14 或更新版本**。从源码运行演示还需要 **pnpm 11.25.0**。以下命令里的示例路径请换成实际路径。macOS 上用 **Option** 代替 **Alt**。

![Redline 八秒演示](demo.gif)

## 独立运行

### 先体验演示

下载 [中文源码 ZIP](https://github.com/Tianyichi123/redline/releases/download/v0.1.0/redline-0.1.0-zh-CN.zip)，解压，进入其中的 `redline` 目录再运行：

```sh
pnpm install --frozen-lockfile
pnpm dev:demo
```

浏览器会打开示例。按 **Alt+R** 圈住 Pro 卡片的「立即开始」，加箭头或便签，点击发送。退出红笔后按 **Shift+D** 切换示例按钮的样式。等待前后两帧生成，按 **Alt+T** 选择两帧，拖动分界线。按 **Ctrl+C** 停止演示并清理临时记录。

### 接到自己的项目

先照常启动项目的前端开发服务。另开终端，进入项目根目录，安装官方发行包中的 CLI 并启动代理：

```sh
npm install --no-save --package-lock=false https://github.com/Tianyichi123/redline/releases/download/v0.1.0/redline-cli-0.1.0.tgz
npx redline --target http://localhost:5173
```

将 `5173` 换成前端服务端口，也可省略 `--target` 让 Redline 自动探测。打开终端输出的 **Preview** 地址，通常是 `http://127.0.0.1:4399/`。端口被占用时从该端口向上查找。npm 上无作用域的 `redline` 是另一个项目，请先安装上方的 `@redline/cli` 发行包。

## Codex

1. 全局安装同一份 CLI，使 Codex 可以从 PATH 找到 `redline`。在终端检查版本。
   ```sh
   npm install --global https://github.com/Tianyichi123/redline/releases/download/v0.1.0/redline-cli-0.1.0.tgz
   redline --version
   ```
2. 下载 [Codex 插件 ZIP](https://github.com/Tianyichi123/redline/releases/download/v0.1.0-codex/redline-codex-0.1.0.zip)，解压并保留目录。从同时包含 `.agents/` 和 `plugins/` 的解压目录运行：
   ```sh
   codex plugin marketplace add .
   codex plugin add redline-codex@redline
   codex plugin list
   ```
3. 在 **前端项目根目录** 启动前端服务和 `redline`，从同一个项目打开 Codex。进入代理预览，按 **Alt+R** 添加并发送一条批注。请 Codex「读取刚才的 Redline 批注，核对源码，改完拍帧」。用 `/mcp` 检查 MCP 服务状态。

如果 Codex 桌面版无法找到 PATH 中的 `redline`，可关闭插件的 MCP，改用绝对路径配置。在项目根目录运行 `redline init --host codex --dry-run`。核对项目根目录后，去掉 `--dry-run` 再执行，重启 Codex。已有手动配置时请检查并避免同时启用重复服务。

## DSH

1. 下载 [DSH 插件 TGZ](https://github.com/Tianyichi123/redline/releases/download/v0.1.0-dsh/redline-dsh-0.1.0.tgz)，解压到长期保留的位置。解压后的 `package/runtime/index.js` 是内置 CLI。
2. 在 **前端项目根目录** 启动原有开发服务，在同一目录的另一个终端启动 Redline。
   ```sh
   node "/绝对路径/package/runtime/index.js" --no-open
   ```
3. 退出准备接入的 DSH 实例，在项目根目录预览配置。若代理实际使用的端口不是 4399，请附上对应的 `--port`。
   ```sh
   node "/绝对路径/package/runtime/index.js" init --host dsh --dry-run
   ```
4. 确认预览中的项目和 DSH 配置目录后，去掉 `--dry-run` 再执行。启动 DSH，在右侧栏「新建标签页」选择 **Redline**。如果 DSH profile 尚未初始化，用「插件 → 添加插件」加载命令输出的 `redline-bundle` 目录。
5. 点击侧栏预览再按 **Alt+R** 开始圈改。成功的本地编辑会请求拍帧，按 **Alt+T** 查看。如果宿主页面不允许嵌入，可在浏览器打开终端输出的预览地址。

[DSH 侧栏运行截图](dsh-preview.png)

## Antigravity

1. 下载 [Antigravity 插件 ZIP](https://github.com/Tianyichi123/redline/releases/download/v0.1.0-antigravity/redline-antigravity-0.1.0.zip)。解压后，把整个 `redline/` 放到 **项目的** `.agents/plugins/` 下。若希望按用户安装，可在解压目录执行 `agy plugin install ./redline`。任选一种方式。
2. 在 Antigravity 的 **Customizations** 中启用 Redline。CLI 中可从 `/plugin` 启用。按提示填写 `REDLINE_PROJECT_ROOT`，使用要修改的前端项目**绝对路径**。确认宿主 PATH 可以运行 `node`。
3. 从前端项目启动开发服务。另开终端，在项目根目录选用与安装方式对应的一条命令启动代理：
   ```sh
   # 项目安装
   node .agents/plugins/redline/scripts/index.js

   # 用户安装的默认位置
   node "$HOME/.gemini/config/plugins/redline/scripts/index.js"
   ```
4. 打开代理预览，按 **Alt+R** 圈改并发送。在 Antigravity 中用 `/mcp` 检查服务已连接，再请 Agent 查看最新批注或对比最近两帧。支持 MCP Apps 的宿主会展示对比卡片，也可按 **Alt+T** 在预览页对比。

[Antigravity 对比卡片截图](frame-review.png)

## 安装后怎么确认能用

| 现象 | 操作 |
| --- | --- |
| 页面没有 Redline 胶囊 | 打开 CLI 打印的 **Preview** 地址，避免打开原前端端口。如果预览提示等待服务，核对原开发服务已运行及目标端口正确。 |
| 助手查不到刚发送的批注 | 核对插件的项目根目录与启动代理的目录一致。先检查预览页的连接绿灯，再检查宿主 MCP，最后发送一条带可辨认便签的新批注。 |
| 快照里只有代码 | 保持预览标签页可见、连接正常，在同一视口重新拍帧。 |
| 配置预览发现同名条目 | 停在预览步骤，检查已有配置的项目路径和启动命令后再处理，避免同一工作区启动两个 Redline MCP 实例。 |

每个发行页都附有 `SHA256SUMS.txt`，可以在下载目录用 macOS 的 `shasum -a 256 -c SHA256SUMS.txt` 或 Linux 的 `sha256sum -c SHA256SUMS.txt` 校验。请将校验清单列出的附件下载到同一目录。

批注、截图和回滚备份存入项目的 `.redline/`。启用 MCP 时只接入可信宿主。回滚会替换目标项目中的文件，执行前请核对项目根路径和目标帧。
