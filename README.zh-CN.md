<div align="center">
  <h1><img src="docs/mark.svg" width="360" alt="Redline"></h1>
  <p><strong>视觉时光机 · 红笔圈改代码</strong></p>
  <p>界面哪里不对，直接圈出来。让 AI 顺着红笔找到该改的那行代码，改坏了，就从视觉时光机回到上一帧。</p>
  <p><img src="docs/badges.svg" width="426" alt="v0.2.1 · Node 22.14+ · MCP · 本地优先"></p>
  <p><a href="README.md">English</a> · <strong>简体中文</strong> · <a href="#快速上手">快速上手</a> · <a href="#接入编辑器">接入编辑器</a> · <a href="PROGRESS.md">API 参考</a> · <a href="https://github.com/Tianyichi123/redline/releases/tag/v0.2.1">下载 v0.2.1</a> · <a href="docs/install.zh-CN.md">中文安装教程</a></p>
</div>

<!-- 首屏演示位。按下方说明重录后替换 docs/demo.gif 即可。 -->
<p align="center"><img src="docs/demo.gif" width="900" alt="用红圈、箭头和便签标出 Pro 按钮，修改 CSS 后拖动分界线对比居中前后的效果。"></p>

**一个按钮，两帧画面，八秒看完。** 这段实录在临时 Vite 工程里改了一条真实的 CSS 规则。在你的项目里，编辑器里的 Agent 可以根据裁剪图、DOM 指纹和源码提示完成同样的修改，Redline 负责把修改前后都留下来。

<details>
<summary>如何重录这段 8 秒演示</summary>

运行 `pnpm dev:demo`，打开代理地址，把预览区设为 1280 × 880。等胶囊绿灯亮起，只录预览区。演示快捷键会直接改动临时项目的 CSS，无需登录 AI 服务。

| 时间 | 操作 |
| --- | --- |
| 0–2 秒 | 按 `Alt+R`，圈住 Pro 卡片的「立即开始」。 |
| 2–4 秒 | 从按钮拉出箭头，加便签「按钮居中，圆角改成 6px」，点击发送。 |
| 4–5 秒 | 退出红笔，保持页面可见并按 `Shift+D`，等待前后两帧生成。 |
| 5–8 秒 | 按 `Alt+T`，依次选中两帧，拖动分界线扫过按钮。 |

剪掉等待时间，导出 960 × 660、每秒 12.5 帧、共 100 帧的循环 GIF，保存为 `docs/demo.gif`。录制前检查页面，避免带出私人标签页、凭据和本机路径。

</details>

## 快速上手

**DSH 用户**可直接在插件页启用「自定义插件索引」，在「发现」里添加 [Redline 插件源](https://raw.githubusercontent.com/Tianyichi123/redline/refs/heads/codex/dsh-market/index.json)，安装后选中项目说「打开 Redline」。这个版本内置运行时。[查看安装步骤](scripts/release/dsh/README.md)

**日常使用只需说「打开 Redline」。** 第一次使用请安装 [Node.js 22.14+](https://nodejs.org/) 并解压 [三端整合包](https://github.com/Tianyichi123/redline/releases/download/v0.2.1/Redline-0.2.1.zip)。

1. 双击 Mac 的「安装 Redline.command」或 Windows 的「Install Redline.cmd」。选择前端项目，核对识别出的宿主，输入 **y** 确认。
2. 重新打开编辑器和该项目，照常启动前端开发服务。在对话中说「打开 Redline」。插件会启动或复用预览并返回链接。
3. 用 **Alt+R** 圈改，**Alt+Q** 查看批注、分优先级或复制给 AI。请 Agent 处理批注并拍帧验证。按 **Alt+T** 选择「一键对比」检查回归。Mac 用 Option 代替 Alt。

想先试用可以双击「演示 Redline.command」或「Demo Redline.cmd」。[完整安装说明](docs/install.zh-CN.md)包含单端安装和排错。已装整合版可跳过后面的手动配置。

### 从源码运行或单独使用 CLI

**30 秒试一遍。** 使用 Node.js 22.14+ 和 pnpm 11.25.0，已有源码时跳过前两行，在 Redline 目录执行安装与演示命令。

```sh
git clone https://github.com/Tianyichi123/redline.git
cd redline
pnpm install --frozen-lockfile
pnpm dev:demo
```

Vite 和代理会一起启动并打开预览。**Alt+R** 开红笔，**Shift+D** 在两种按钮样式间切换，**Alt+T** 对比前后帧。Mac 键盘上的 Alt 对应 Option。示例还保留了窄屏下副标题溢出和导航按钮基线错位，方便继续圈改。按 `Ctrl+C` 结束演示时会移除临时工程和时间轴。希望保留记录时，在源码目录用 `pnpm dev:playground` 启动。

**接入自己的项目。** 照常启动前端开发服务，在应用根目录另开终端，安装 [GitHub Release](https://github.com/Tianyichi123/redline/releases/tag/v0.2.1) 中的 CLI。

```sh
npm install --no-save --package-lock=false https://github.com/Tianyichi123/redline/releases/download/v0.2.1/redline-cli-0.2.1.tgz
npx redline
```

> 安装包名为 **@redline/cli**，可执行命令为 **redline**。请先安装上方发布包，再运行 `npx redline`。[npm 上不带作用域的 redline](https://registry.npmjs.org/redline/latest) 属于其他项目。自行打包时，在 Redline 根目录运行 `pnpm pack:cli`，产物位于 `packages/cli/dist/`。

如果希望应用依赖目录保持原样，可以在固定位置的 Redline 源码目录执行一次 `pnpm build`。回到应用根目录，将下文中的 `npx redline` 换成 `node /path/to/redline/packages/cli/dist/index.js` 即可。

```sh
npx redline start --target http://localhost:5173 --port 4399 --no-open
```

打开终端打印的 **Preview** 地址。代理只监听 `127.0.0.1`，默认从 `4399` 开始找空闲端口。省略目标地址时依次探测 `5173 → 3000 → 3001 → 4321 → 8080 → 8000`。同时开发多个项目时建议指定目标。`--target` 接受不含路径的 HTTP(S) 源地址，具体路由如 `/pricing` 在代理地址后追加。开发服务还没启动时，引导页会自动重试。

## 接入编辑器

下面的旧式配置适合需要独立管理代理的工作流。它只提供五个基础工具。要从对话打开预览，请选择上面的整合版。

在启动代理的同一项目目录中执行命令，也可用 `--root /绝对路径/应用目录` 明确指定。**启用 Agent 前先核对项目根目录。** 源码查找、数据保存和回滚都以它为准。初始化会记录 Node、CLI 入口和项目的绝对路径。请保留稳定的 CLI 安装位置，后续更新依赖可能移除临时安装的包。

```sh
npx redline init --host all --dry-run
```

预览会校验计划，不写入文件。展开下方任一宿主即可单独接入。要一次接入三端，运行 `npx redline init --host all`。省略 `--host` 时只处理已探测到的配置目录。写入后重新启动对应宿主。

<details>
<summary><strong>DSH</strong> · 在右侧栏预览，编辑完成后自动拍帧</summary>

```sh
npx redline init --host dsh
```

写入前先退出目标配置对应的 DSH 实例。重新打开后选「右侧栏 → 新建标签页 → Redline」，点一下预览区即可使用快捷键。如果实际端口变了，在顶部端口栏重新连接。成功的本地写入、编辑和补丁操作会触发拍帧，400 毫秒内的连续操作会合并。尚未初始化 DSH 配置时，命令会先准备本地插件目录，之后从「插件 → 添加插件」加载。

[本地加载与打包说明](adapters/dsh/README.md) · [侧栏实测截图](docs/dsh-preview.png)

</details>

<details>
<summary><strong>Antigravity</strong> · 在对话里拖动双帧滑块，查看红笔裁剪图</summary>

```sh
npx redline init --host antigravity
```

[插件](adapters/antigravity/plugin.json)位于 `~/.gemini/config/plugins/redline/`，包含 stdio 启动配置、[Skill](adapters/antigravity/skills/redline/SKILL.md)、[规则](adapters/antigravity/rules/redline-workflow.md)和单文件 [MCP App](adapters/antigravity/mcp-app/index.html)。请 Agent 列出最近的 Redline 快照，支持 [MCP Apps](https://antigravity.google/docs/mcp-apps/) 的宿主可在对话里展示对比卡片。其余客户端仍可调用五个工具，在预览页按 `Alt+T` 对比。直接打开 HTML 文件也可以离线加载本地 PNG。

<img src="docs/frame-review.png" width="660" alt="内嵌对比卡片，包含前后两帧、红笔裁剪图和候选源码位置">

</details>

<details>
<summary><strong>Codex</strong> · MCP 与红笔工作流</summary>

```sh
npx redline init --host codex
codex mcp get redline
```

命令会把 `[mcp_servers.redline]` 加入 `$CODEX_HOME/config.toml`，默认位置为 `~/.codex/config.toml`，并将 [Skill](adapters/codex/SKILL.md) 写入 `~/.agents/skills/redline/`。在 [Codex](https://developers.openai.com/codex/skills/) 中输入 `$redline` 或从 `/skills` 选择。`/redline` 是提示词里的工作流简写，安装不会新增同名原生斜杠命令。

如果 `redline` 已在 PATH 中，也可以使用 [TOML](adapters/codex/config.toml) 与 [JSON](adapters/codex/mcp-config.json) 模板。

</details>

初始化会在合并前后解析 JSON 和 TOML，保留其他条目及已有 TOML 注释。遇到无效配置、不同的同名 Redline 条目或不安全的链接会停止。重复执行同一计划不会再次写入。切换项目时请先检查原有 Redline 条目。

## 从红笔到验收

1. **先留一帧。** 保持目标页面可见，按 `Alt+T`，拍下修改前的状态。
2. **指明改哪一个。** 按 `Alt+R`，悬停确认元素，画圈后从元素拉出箭头，写上便签。点「发送给 Agent」会把请求保存到本地队列。随后在编辑器里让 Agent 读取。
3. **说清验收标准。** 例如「读取我的 Redline 批注，核对 Pro 按钮和实际生效的 CSS。只把它居中，旁边两张卡不能动。改后拍帧，确认对比结果再标记完成。」
4. **对比或回退。** 依次点击两帧，拖动分界线或调节洋葱皮透明度。打开回归框查看可疑变化。回滚时最后选中要恢复的帧，核对编号并确认 **Restore Visual State**。刚被替换的文件状态也能从自动备份里找回来。

| 能力 | 交给 Agent 或验收者的证据 |
| --- | --- |
| 红笔、箭头、矩形、便签 | 高清 PNG、文字与位移向量。笔迹外扩 120 CSS 像素，覆盖区域较大时保留全视口。 |
| 源码定位 | 先看显式源码属性、React Fiber 或 Vue 元数据，再按文本、类名和标签反查。看到 `≈` 时要核对候选位置。 |
| DOM 指纹 | 选择器、祖先、文字、边界和 15 项计算样式，用于区分同一组件的多个实例。 |
| 视觉时间轴 | 源码停止变化 800 毫秒后拍帧，也可主动拍摄。每帧关联代码树、视口、PNG 和布局框。离线帧标记为 `visual_captured: false`。 |
| 回归检测 | 标出新增横向溢出、同级重叠、剧烈位移和关键容器消失。对比时尽量保持视口和滚动位置一致。 |
| 恢复 | 每次回滚前自动备份，回滚后继续修改可形成分支。保留 Git 中原有的暂存状态。 |

## 一套内核，三个宿主

| 层次 | 职责 |
| --- | --- |
| [CLI](packages/cli) 和[适配器](adapters) | 启动、配置，让 DSH、Antigravity 和 Codex 使用同一个工作区。 |
| [Core](packages/core/src) | 代理 HTML、转发宿主升级连接、定位源码、保存批注、监听文件、拍帧与恢复。 |
| [Overlay](packages/overlay/src) | 原生 `<redline-studio>` Shadow DOM、画布、视口合成和双帧对比。无需另装浏览器内核。 |
| [Protocol](packages/protocol/src) | HTTP、WebSocket 和 MCP 共用严格的 Zod 契约。 |

代理在 HTML 响应中注入延迟加载脚本，按需调整本地 CSP 响应头。悬浮层使用 `/__redline/ws`，包括 Vite HMR 在内的其他 WebSocket 升级请求转发给原服务。

- **stdio** 通过 `npx redline --mcp-only --root /绝对路径/应用目录` 启动。它会查找同工作区的代理。没有代理时仍能保存代码帧。
- **Streamable HTTP** 的端点是终端打印的代理地址加 `/__redline/mcp`。
- 五个工具分别为 `get_pending_annotations`、`acknowledge_annotation`、`capture_visual_snapshot`、`list_visual_snapshots`、`rollback_visual_snapshot`。资源 `redline://timeline` 和 `redline://annotation/{id}` 提供完整时间轴和批注详情。[工具签名、API 与文件格式](PROGRESS.md)。

## Shadow Git 如何保持历史干净

Redline 在 Git 本地 `info/exclude` 中按需追加一次 `.redline/`，保留项目的 `.gitignore`。私有索引和对象库位于 `.redline/`。通过 `git add -A` 和 `git write-tree` 保存文件树，不创建提交，不移动 HEAD。项目根目录没有 Git 时，改用 SHA-256 文件哈希去重。

恢复前先保存 **Auto-backup before restore**，再把目标文件展开到临时目录，核对当前文件后才替换。回滚可以移除目标帧里没有、已备份且在恢复范围内的新增文件。忽略文件、嵌套仓库和内部目录受保护。恢复会改变工作区相对已有暂存区的差异。编辑器未保存的内容、浏览器内存和数据库不在恢复范围内。

**仅连接可信的本地项目与客户端。** 截图、网址、便签和未忽略文件可能包含敏感信息。MCP 客户端可以读取证据并直接调用回滚，编辑器可能将数据提交给模型。不要公开转发代理端口。跨域资源、内嵌页面、字体和严格的安全策略可能导致截图降级。绿灯只表示本地连接正常，验收前请查看实际图像。

## 参与贡献

请在可丢弃的工程中测试回滚。在 Redline 源码目录执行以下检查。

```sh
pnpm install --frozen-lockfile
pnpm typecheck && pnpm build && pnpm test
pnpm smoke
git status --short
```

先在对应包补上能复现问题的测试。协议变动放在共享包，宿主差异留在适配器。改动界面后同时检查红笔与时光机。提交时附最小复现、视口尺寸、前后对比和测试输出，避免带入本地快照及宿主配置。
