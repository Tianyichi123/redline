<div align="center">
  <h1><img src="docs/mark.svg" width="380" alt="Redline"></h1>
  <p><strong>视觉时光机 · 红笔圈改代码</strong></p>
  <p>界面哪里不对，直接圈出来。让 AI 顺着红笔、裁剪图、DOM 指纹与源码线索精准修改那行代码；改坏了，从视觉时光机一键回到上一帧。</p>
  <p><img src="docs/badges.svg" width="440" alt="v0.3.0 · Node 22.14+ · MCP · 本地优先"></p>
  <p>
    <a href="README.md">English</a> ·
    <strong>简体中文</strong> ·
    <a href="#30-秒安装与上手">快速上手</a> ·
    <a href="#快捷键与交互">快捷键</a> ·
    <a href="#推荐-agent-提示词">提示词模板</a> ·
    <a href="#架构与原理">架构</a> ·
    <a href="PROGRESS.md">API 参考</a> ·
    <a href="https://github.com/Tianyichi123/redline/releases/tag/v0.3.0">下载 v0.3.0</a> ·
    <a href="docs/install.zh-CN.md">完整安装指南</a>
  </p>
</div>

<!-- 首屏演示位。按下方说明重录后替换 docs/demo.gif 即可。 -->
<p align="center"><img src="docs/demo.gif" width="900" alt="用红圈、箭头和便签标出 Pro 按钮，修改 CSS 后拖动分界线对比居中前后的效果。"></p>

**一个按钮，两帧画面，八秒看完。** 这段实录在临时 Vite 工程里修改了一条真实 CSS 规则。在你的日常项目中，编辑器里的 Agent 会读取裁剪图、箭头位移向量、DOM 指纹和源码候选完成精准修改，Redline 负责自动留帧、检查布局回归，并在回滚前自动备份当前工作区。

<details>
<summary>如何重录这段 8 秒演示</summary>

运行 `pnpm dev:demo`，打开代理地址并将预览区设为 1280 × 880。等胶囊绿灯亮起，只录预览区。演示快捷键会直接修改临时项目的 CSS，无需登录任何 AI 服务。

| 时间 | 操作 |
| --- | --- |
| 0–2 秒 | 按 `Alt+R`，圈住 Pro 卡片的「立即开始」。 |
| 2–4 秒 | 从按钮拉出箭头，加便签「按钮居中，圆角改成 6px」，点击发送。 |
| 4–5 秒 | 退出红笔，保持页面可见并按 `Shift+D`，等待前后两帧生成。 |
| 5–8 秒 | 按 `Alt+T`，依次选中两帧，拖动分界线扫过按钮。 |

剪掉等待时间，导出 960 × 660、每秒 12.5 帧、共 100 帧的循环 GIF，保存为 `docs/demo.gif`。录制前请检查页面，避免带出私人标签页、凭据或本机路径。

</details>

---

## 核心特性

- **绿盾视觉冻结区（`Alt+G`）**：用翡翠绿保护框锁定已调满意的区域，彻底解决“AI 改一处崩三处”。事前自动在 `get_pending_annotations` 中注入禁止修改的文件护栏，事后拍帧自动检出布局位移、视觉变化或元素消失并实时报警，支持 **仅还原锁定区对应的局部文件**（`restore_freeze_zone_files`），完整保留其他正常代码改动。
- **参数手感滑块实时拖拽反写（`Alt+S` / `Shift+Click`）**：微调 4px 间距、圆角、字号或配色无需再和 AI 对话三轮。在页面旁呼出暗黑玻璃滑块面板 60fps 实时调出最佳手感（支持滚轮 `+/-1px`、`Reset` 无痕还原且绝不遗留脏 `style=""`），后端自动嗅探 Tailwind / CSS Modules / 普通 CSS / 内联样式并附加 Tailwind 语义提示（如 `rounded-lg`、`gap-[18px]`），确认批注后自动清除临时预览。
- **红笔圈改，页面照常滚动**：按 `Alt+R` 开启红笔后，无论是圈画前还是画完批注后，都可以自由用滚轮、触控板或键盘滚动页面（以及内嵌滚动面板），所有笔迹与便签会紧贴原元素平滑跟随；按住 `Space` 或切到「浏览」工具可临时穿透点击菜单、标签页或拖拽滚动条。
- **高密度上下文交给 AI**：每条批注自动生成高分屏裁剪 PNG（四周外扩 120 CSS px）、箭头位移向量（`delta_x_px / delta_y_px`）、去重 DOM 指纹（选择器、3 层祖先、文字、边界与 15 项计算样式）以及分级源码定位（显式属性 → React Fiber → Vue `__file` → `rg` 启发式打分）。
- **批注中心与优先级管理（`Alt+Q`）**：发送前即可在工具栏一键切换「普通 / 高优 / 低优」，批注中心支持搜索、状态与优先级筛选、方向键切换、定位并高亮页面目标元素、批量复制交接文本给 AI，以及导出 Markdown / JSON。
- **视觉时光机与回归检测（`Alt+T`）**：源码静默 800 ms 自动拍帧或随时手动拍帧。支持分界线滑块与洋葱皮透明度对比，自动检出新增横向溢出、同级重叠、非目标关键容器位移（≥ 24 px）或消失。
- **零污染 Shadow Git 回滚**：仅在本地 `.git/info/exclude` 追加 `.redline/`，不动 `.gitignore`、不动 HEAD 与现有 Git 暂存区（无 Git 项目自动降级为 SHA-256 文件去重）。每次回滚前强制创建 `Auto-backup before restore`，支持自由分支与再次还原。
- **一套内核，三端原生体验**：同时支持 **DSH（DeepSeek Harness）**（5 工具快捷侧栏 + 自动探测重连）、**Antigravity** 与 **Codex**，全部本地优先运行。

---

## 30 秒安装与上手

所有方式均需 **[Node.js 22.14+](https://nodejs.org/)**。根据你常用的宿主选一种即可（避免对同一宿主重复安装两套入口）：

| 适用场景 | 推荐方式 | 操作步骤 |
| --- | --- | --- |
| **DSH 用户（最简单）** | **DSH「发现」插件源** | 在 DSH 启用「自定义插件索引」→ 添加 `https://raw.githubusercontent.com/Tianyichi123/redline/refs/heads/codex/dsh-market/index.json` → 安装 **Redline 红笔圈改** → 选中项目说 **「打开 Redline」**。[详细步骤](scripts/release/dsh/README.md) |
| **Codex / Antigravity / 多宿主** | **三端整合包（推荐）** | 下载并解压 [Redline-0.3.0.zip](https://github.com/Tianyichi123/redline/releases/download/v0.3.0/Redline-0.3.0.zip) → Mac 双击「安装 Redline.command」/ Windows 双击「Install Redline.cmd」→ 选项目确认 → 重启编辑器说 **「打开 Redline」**。支持直接升级旧版或切换项目。 |
| **只想先体验 / 命令行用户** | **独立 CLI 或源码演示** | 在源码目录运行 `pnpm dev:demo`（30 秒零配置体验），或在项目目录通过 `@redline/cli` 启动本地代理（见下方命令）。 |

> **升级旧版或切换项目**：直接重新运行整合包安装器，或在终端执行 `node runtime/index.js setup /你的项目目录 --update`（或 `npx redline setup . --update`），只会更新 Redline 自身条目，完整保留其他插件与 TOML 注释。完整安装与排错请看 **[中文安装教程](docs/install.zh-CN.md)**。

### 从源码 30 秒试玩

需要 Node.js 22.14+ 与 pnpm 11.25.0（已有源码时跳过前两行）：

```sh
git clone https://github.com/Tianyichi123/redline.git
cd redline
pnpm install --frozen-lockfile
pnpm dev:demo
```

Vite 与 Redline 代理会一起启动并打开示例页：**`Alt+R`** 开启红笔，**`Shift+D`** 在两种按钮样式间切换触发真实 HMR 拍帧，**`Alt+T`** 拖动分界线对比（Mac 上用 `Option` 代替 `Alt`）。示例还故意保留了窄屏副标题溢出与导航按钮基线错位，方便继续圈改。按 `Ctrl+C` 停止时会自动清理临时工程；希望保留历史记录请运行 `pnpm dev:playground`。

### 在自己的项目里单独使用 CLI

照常启动前端开发服务，在应用根目录另开终端安装 [GitHub Release](https://github.com/Tianyichi123/redline/releases/tag/v0.3.0) 中的 CLI：

```sh
npm install --no-save --package-lock=false https://github.com/Tianyichi123/redline/releases/download/v0.3.0/redline-cli-0.3.0.tgz
npx redline
```

> 包名为 **`@redline/cli`**，命令为 **`redline`**。请务必先安装上述发布包再运行 `npx redline`（npm 上不带作用域的 `redline` 是另一个项目）。若不想修改项目 `node_modules`，可在 Redline 源码目录执行一次 `pnpm build`，之后用 `node /path/to/redline/packages/cli/dist/index.js` 替代 `npx redline`。

常用 CLI 命令：

```sh
npx redline setup . --update                    # 一键接入或升级当前项目的可用宿主
npx redline doctor                              # 连接、视口与三端配置自检（支持 --json）
npx redline start --target http://localhost:5173 --port 4399 --no-open
npx redline demo                                # 打开离线独立演示
```

代理仅监听 `127.0.0.1`（默认从 `4399` 起找空闲端口）。省略 `--target` 时按 `5173 → 3000 → 3001 → 4321 → 8080 → 8000` 自动探测；同时运行多个开发服务时建议显式传 `--target`（仅需 `http(s)://host:port`，子路由如 `/pricing` 直接拼在代理地址后）。前端未启动时，引导页会自动重试。

---

## 快捷键与交互

Mac 上将 `Alt` 替换为 `Option`，`Ctrl` 替换为 `⌘`（Command）。在红笔模式下随时按 **`?`** 可呼出快捷键速查卡片。

| 场景 | 快捷键 | 作用 |
| --- | --- | --- |
| **全局** | `Alt + R` | 开启 / 收起红笔批注模式 |
| **全局** | `Alt + G` | 开启 / 关闭绿盾视觉冻结区（点击吸附容器或拖拽框选锁定） |
| **全局** | `Alt + S` / `Shift + Click` | 实时样式微调滑块（60fps 预览、滚轮 `+/-1px`、无痕重置与反写代码） |
| **全局** | `Alt + Q` | 打开 / 关闭批注中心（徽标显示待处理条数） |
| **全局** | `Alt + T` | 打开 / 关闭视觉时光机 |
| **红笔模式** | `1` / `P`、`2` / `A`、`3` / `B`、`4` / `N` | 切换自由红笔 / 定位箭头 / 矩形框选 / 文字便签（点击已有草稿便签可直接编辑） |
| **红笔模式** | `5` / `H` 或 **按住 `Space`** | 浏览模式：临时穿透页面点击、展开菜单或拖动滚动条 |
| **红笔模式** | **按住 `Shift`** + 拖动 | 精密对齐绘制：水平/垂直直线、45° 吸附箭头、1:1 正方形 |
| **红笔模式** | `G` / 工具栏「返回草稿」 | 滚动离开批注后一键平滑滚回草稿区域 |
| **红笔模式** | 滚轮 / 触控板 / 方向键 | 自由滚动页面与内嵌滚动容器，笔迹与便签平滑跟随 |
| **红笔模式** | `⌘/Ctrl + Z` · `⇧⌘Z / Ctrl+Y` | 撤销 / 重做 |
| **红笔模式** | `⌘/Ctrl + Enter` · `?` | 直接发送给 Agent · 快捷键面板与 `中 / EN` 一键语言切换 |
| **批注中心** | `↑` / `↓` · 点击源码路径 · `Esc` | 切换批注 · 一键复制文件行号/选择器 · 返回或关闭 |
| **时光机** | `←` / `→` · 互换 / PNG · `Esc` | 切换帧 · 一键互换 A/B 或下载当前帧高清 PNG · 关闭 |

---

## 推荐 Agent 提示词

以下提示词可直接发给已接入 Redline 的 Codex、Antigravity 或 DSH Agent：

**1. 启动本地预览**
> 打开 Redline（如果前端跑在自定义端口，可补充：开发地址是 `http://localhost:4173`）

**2. 精准处理刚发的红笔批注**
> 读取我的 Redline 待处理批注，先核对目标元素与实际生效的 CSS/组件源码。只修改圈出的按钮样式，不要影响旁边卡片。改完保持预览可见并拍帧检查布局回归，确认无误后再标记批注完成。

**3. 按优先级批量清理批注队列**
> 按优先级从高到低读取所有待处理的 Redline 批注。每解决一条就拍一帧并核对是否有新增溢出或重叠，验证通过后再逐条确认解决，最后汇总改动文件和剩余待处理项。

**4. 发现改坏时安全回滚**
> 列出最近的 Redline 视觉快照，对比最后两帧的布局差异。如果最新改动导致错位，请告诉我准备恢复哪一帧以及影响的文件，等我确认后再执行回滚。

---

## 接入编辑器（手动 / 高级配置）

如果你偏好手动管理代理进程，可以使用 `init` 命令接入三个宿主（提供 5 个核心 MCP 工具；需要对话内一键「打开 Redline」请优先使用上方整合包或 DSH 插件源）：

```sh
npx redline init --host all --dry-run      # 仅预览变更，不写入任何文件
npx redline init --host all --update       # 写入或更新已检测/全部宿主配置
```

<details>
<summary><strong>DSH</strong> · 右侧栏实时预览、一键工具栏与编辑后自动拍帧</summary>

- **推荐**：直接通过「发现」添加索引 `https://raw.githubusercontent.com/Tianyichi123/redline/refs/heads/codex/dsh-market/index.json`，按会话目录自动隔离多项目，自带运行时，兼容 DSH Web 与 Electron 桌面端。
- **手动接入**：运行 `npx redline init --host dsh`（写入前先退出目标 profile 对应的 DSH 实例），重新打开后选择「右侧栏 → 新建标签页 → Redline」。成功的本地写文件/编辑工具调用会在 400 ms 防抖后自动拍帧。
- [本地加载与打包说明](adapters/dsh/README.md) · [侧栏实测截图](docs/dsh-preview.png)

</details>

<details>
<summary><strong>Antigravity</strong> · 对话内嵌双帧滑块与红笔裁剪图（MCP App）</summary>

```sh
npx redline init --host antigravity
```

插件安装至 `~/.gemini/config/plugins/redline/`，包含 stdio 配置、[Skill](adapters/antigravity/skills/redline/SKILL.md)、[规则](adapters/antigravity/rules/redline-workflow.md)和单文件 [MCP App](adapters/antigravity/mcp-app/index.html)。支持 MCP Apps 的宿主可在对话中直接拖动对比两帧与裁剪图；也可直接用浏览器打开该 HTML 离线对比本地 PNG。

<img src="docs/frame-review.png" width="660" alt="内嵌对比卡片，包含前后两帧、红笔裁剪图和候选源码位置">

</details>

<details>
<summary><strong>Codex</strong> · MCP 服务与 <code>$redline</code> 工作流</summary>

```sh
# 方式 A：直接通过 Codex 插件市场安装
codex plugin marketplace add Tianyichi123/redline@v0.3.0 && codex plugin add redline-codex@redline

# 方式 B：手动写入 config.toml 与 Skill
npx redline init --host codex
codex mcp get redline
```

`init` 会安全写入 `[mcp_servers.redline]` 到 `$CODEX_HOME/config.toml`（保留原注释与其他配置）并将 [Skill](adapters/codex/SKILL.md) 安装到 `~/.agents/skills/redline/`。在 Codex 中输入 `$redline` 或从 `/skills` 选择。

</details>

---

## 架构与原理

```mermaid
flowchart LR
  Dev["前端 Dev Server (Vite / Next / ...)"] <-->|"HTTP + HMR WS 透传"| Proxy["Redline 本地代理 (127.0.0.1:4399)"]
  Proxy -->|"注入 <redline-studio> Shadow DOM"| Browser["浏览器 / DSH 右侧栏"]
  Browser <-->|"REST + /__redline/ws"| Proxy
  Proxy <--> Store[".redline/ 批注队列 & Shadow Git"]
  Store <--> MCP["MCP Server (stdio / Streamable HTTP)"]
  MCP <--> Hosts["DSH · Antigravity · Codex"]
```

| 层次 | 路径 | 职责 |
| --- | --- | --- |
| **Protocol** | [packages/protocol/src](packages/protocol/src) | 基于 `zod/mini` 的严格契约，浏览器与 Node 共享同一套数据校验 |
| **Core** | [packages/core/src](packages/core/src) | HTML 代理与 CSP 调整、升级连接透传、源码定位打分、批注队列、Shadow Git、布局 diff、MCP 服务 |
| **Overlay** | [packages/overlay/src](packages/overlay/src) | 零依赖 `<redline-studio>` Shadow DOM、滚动跟随画布、DOM 截图合成、批注中心与时光机面板 |
| **CLI & Adapters** | [packages/cli](packages/cli) · [adapters](adapters) | `setup / init / doctor / wizard / demo / start` 与三端宿主适配 |

### MCP 工具与资源一览

- **传输方式**：`stdio`（`redline --plugin` 提供 8 个工具，`redline --mcp-only` 提供 7 个工具）与 **Streamable HTTP**（`http://127.0.0.1:<port>/__redline/mcp`）。
- **工具**：`open_redline`（插件模式）、`get_pending_annotations`（自动注入绿盾护栏与 `style_scrub` 样式 Diff）、`acknowledge_annotation`、`capture_visual_snapshot`、`list_visual_snapshots`、`rollback_visual_snapshot`、`list_freeze_zones`、`restore_freeze_zone_files`。
- **资源**：`redline://timeline`、`redline://annotation/{id}`（协商 MCP App 时额外提供 `ui://redline/review.html`、`redline://pending`、`redline://crop/{id}`、`redline://frame/{id}`）。完整签名与文件格式见 [PROGRESS.md](PROGRESS.md)。

### Shadow Git 如何保持仓库干净

Redline 在 `.git/info/exclude` 中按需追加 `.redline/`，绝不修改 `.gitignore`。通过私有 `GIT_INDEX_FILE` 和 `GIT_OBJECT_DIRECTORY` 执行 `git add -A` 与 `git write-tree` 保存目录树，不创建 commit、不动 HEAD、不破坏已有暂存区（无 Git 根目录时改用 SHA-256 去重）。

恢复前强制保存 **Auto-backup before restore**，再在临时目录展开目标树、校验当前文件状态后原子替换。忽略文件、嵌套仓库和内部目录始终受保护；编辑器未保存缓冲区、浏览器内存和数据库不在恢复范围内。

---

## 常见问题与排错

- **为什么批注发送时提示「批注跨度超过当前一屏」？** Redline 单条批注对应一张高分屏视口截图。你可以自由滚动查看长页面，但如果同一批草稿里同时圈了顶部页眉和底部页脚（跨度超出当前视口高度），建议分区域分别发送，每条批注都会更清晰、裁剪更精准。
- **提示「代理在线，前端未就绪」怎么办？** 请确认项目自身的开发服务（如 `pnpm dev`）已启动。若前端不在默认探测端口上，直接对 Agent 说「打开 Redline，开发地址是 `http://localhost:你的端口`」。
- **如何排查连接或宿主配置问题？** 运行 `npx redline doctor`（或整合包里的 `node runtime/index.js doctor --root "/项目路径"`），可一次性检查代理端口、前端就绪状态、预览可见性与三端配置匹配度。
- **安全与隐私边界**：请仅在可信本地项目中使用，不要将代理端口暴露到公网。截图、URL、便签和未忽略源码可能包含敏感信息，MCP 客户端会读取这些证据并可在确认后执行回滚。跨域资源、iframe、外部字体或严格 CSP 可能导致截图降级为 `fallback`，验收前请核对实际画面。

---

## 参与贡献

请在可丢弃的测试工程中验证回滚流程。在 Redline 源码目录执行完整检查：

```sh
pnpm install --frozen-lockfile
pnpm typecheck && pnpm build && pnpm test
pnpm smoke
git status --short
```

请先在对应包补充复现问题的单测；协议变动放入 `@redline/protocol`，宿主差异留在 `adapters/`，UI 调整后同时检查红笔模式、批注中心与时光机（桌面与窄屏视口）。提交时附上最小复现步骤、视口尺寸与测试输出。
