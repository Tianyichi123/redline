# Redline · Extension 2 · 参数手感滑块实时拖拽反写（Direct Scrub-to-Code）+ DSH 体验优化

- **协议契约（`@redline/protocol`）**：新增 `packages/protocol/src/scrubber.ts`，定义 `StylePropertyChangeSchema`（`property`, `before`, `after`, `tailwindHint?`）、`StyleScrubPayloadSchema`（`selector`, `source_location`, `source_confidence`, `style_system`, `changes`）、`AnnotationKindSchema`（`"red_pen" | "style_scrub"`）；扩展 `AnnotationPayloadSchema`、`AnnotationRequestSchema`、`AnnotationRecordSchema` 与 `PendingOutputSchema` 支持 `kind` 与 `style_scrub`；扩展 `WsMessageSchema` 新增 `annotation:acknowledged` 通知与 DSH 侧栏 `shield` / `scrub` 指令。
- **核心样式嗅探器与 Tailwind 映射器（`@redline/core/src/scrubber/`）**：
  - `detect.ts`：结合目标源码文件、DOM 类名与工作区配置自动识别 `tailwind`、`css_modules`、`plain_css`、`inline_style` 或 `unknown`。
  - `tailwind.ts`：内置纯函数 Tailwind 语义映射表（标准阶梯命中如 `8px -> rounded-lg`、`16px -> gap-4`、`8px 16px -> py-2 px-4`，非标准值自动兜底任意值语法 `rounded-[14px]`、`p-[13px]`、`text-[#ff453a]`）。
  - `index.ts`：为 `kind: "style_scrub"` 生成紧凑低 Token MCP 护栏 `styleScrubGuardrail`，约束 Agent 仅按 `changes` 列表精准修改样式定义，完成后立即拍帧并确认批注；确认批注时同步广播 `annotation:resolved` 与 `annotation:acknowledged`。
- **按需懒加载微调浮窗（`@redline/overlay/src/scrubber/`）**：
  - 独立打包为 `GET /__redline/scrubber.js` 按需加载；批注态下按住 **`Shift + Click`** 点击任意元素，或点击工具栏 **微调游标**（快捷键 **`Alt + S`**）即可在元素旁弹出自动避让视口边缘的暗黑光学玻璃微调面板。
  - 聚焦高频视觉参数：间距（`padding` / `margin` / `gap`，支持拖拽滑块与滚轮 `+/-1px`）、形态与排版（`borderRadius` / `fontSize` / `lineHeight` / `opacity`）、色彩（`color` / `backgroundColor` 紧凑色板 + 十六进制输入）。
  - 通过 `requestAnimationFrame` 60fps 实时预览；点击 **Reset** 无痕恢复原始内联样式（原本无 `style` 属性时彻底 `removeAttribute('style')`，绝不修改宿主类名或遗留脏 `style=""`）；点击 **Apply to Code** 提交 `style_scrub`，收到 WS `annotation:acknowledged` 后自动清除临时内联预览，交由 HMR 真实源码接管。
- **DSH 桌面端深度体验优化（`adapters/dsh/` + `packages/cli/src/bridge.ts`）**：
  - DSH 右侧栏工具条扩展为完整 5 入口（红笔 `Alt+R` · 绿盾 `Alt+G` · 微调 `Alt+S` · 批注中心 `Alt+Q` · 时光机 `Alt+T`），新增端口记忆与 `4399–4403` 自动健康探测重连（代理启动后自动接入，无需手动点连接），原生 DSH 插件同步补齐 `list_freeze_zones`、`restore_freeze_zone_files` 与绿盾护栏透传。

### `style_scrub` 协议结构与微调快捷键

| 入口 / 契约 | 说明 |
| --- | --- |
| 快捷键 `Shift + Click`（批注态） | 点击任意页面元素立即弹出实时微调浮窗 |
| 快捷键 `Alt + S` / 工具栏微调游标 | 进入元素拾取游标，点击目标打开实时微调浮窗 |
| 滑块滚轮微调 | 悬停滑块或数值框滚动滚轮 `+/-1px`（按住 `Shift` 为 `+/-5px`） |
| `GET /__redline/scrubber.js` | 按需懒加载的微调浮窗模块 IIFE |
| `AnnotationPayload.kind` | `"red_pen" \| "style_scrub"` |
| `AnnotationPayload.style_scrub` | `{ selector, source_location, source_confidence, style_system, changes: [{ property, before, after, tailwindHint? }] }` |
| WS `annotation:acknowledged` | Agent 确认批注后实时广播，触发前端自动清理临时内联预览样式 |

# Redline · Extension 1 · 绿盾视觉冻结区（Visual Freeze Shield）

- **协议契约（`@redline/protocol`）**：新增 `packages/protocol/src/shield.ts`，定义 `FreezeZoneSchema`、`FreezeViolationSchema`（`reason: "layout_shift" | "visual_changed" | "element_missing"`）、`ShieldStoreSchema`、`ListFreezeZonesOutputSchema` 与 `RestoreFreezeZoneOutputSchema`；扩展 `SnapshotMetadataSchema` / `SnapshotFrameSchema` 支持可选 `freezeViolations`，扩展 `WsMessageSchema` 支持 `shield:violation` 与 `shield:changed`，扩展 `PendingOutputSchema` 支持 `active_freeze_zones` 并自动在 `instruction_guardrail` 中注入受保护文件约束。
- **核心引擎与局部回滚（`@redline/core/src/shield/`）**：
  - 持久化存储于 `<root>/.redline/shields.json`（沿用 `.git/info/exclude` 零污染规则与 `shields.lock` 互斥锁）。
  - 创建冻结区时自动通过 Tier 1–3 源码定位链解析 `lockedSourceFiles`（严格净化路径，拒绝 `.redline/`、`.git/`、`node_modules/` 及越界路径）并绑定当前 Shadow Git 基线快照、布局框与 48-hex 区域视觉特征哈希（`hash.ts`）。
  - 每次 `capture_visual_snapshot` 或监听自动拍帧后自动巡检所有活跃冻结区，检出 `layout_shift`、`visual_changed` 或 `element_missing` 即写入帧记录并通过 WS 实时广播 `shield:violation`。
  - `restoreFreezeZoneFiles(zoneId)`（`code-tree.ts#restoreSelectedFiles` + `shadow-git.ts#restoreZoneFiles`）：先自动持久化完整工作区备份帧 **`Auto-backup before shield restore`**，再仅检出该冻结区绑定的 `lockedSourceFiles`（同时支持 Git 私有对象库与非 Git `.redline/blobs/`），绝不覆盖未锁定业务改动，不污染 `.git/`、HEAD 或暂存区。
- **按需加载悬浮层（`@redline/overlay/src/shield/`）**：
  - 工具栏新增翡翠绿 `#30D158` 绿盾工具入口（快捷键 `Alt+G`），前端模块独立打包为 `/__redline/shield.js` 按需加载，核心 `overlay.js` 保持精简。
  - 支持点击吸附 DOM 容器或拖拽框选创建锁定区；锁定区显示低干扰 `#30D158` 细虚线框与右上角微型锁头徽章（支持点击解锁）；收到 `shield:violation` 后绿框转为脉动警示红 `#FF3B30`，并在悬浮胶囊旁弹出提示条提供 **「仅还原锁定区」** 与 **「接受改动并更新基线」**。

### 新增绿盾 HTTP API 与 MCP 工具签名

| 接口 / MCP Tool | 输入与输出 |
| --- | --- |
| `GET /__redline/api/shields` | `200` `{ zones: FreezeZone[] }` |
| `POST /__redline/api/shields` | `CreateFreezeZoneInput` → `201` `FreezeZone` |
| `DELETE /__redline/api/shields/{id}` | `200` 已移除的 `FreezeZone` |
| `POST /__redline/api/shields/{id}/accept` | `200` 更新基线后的 `FreezeZone` |
| `POST /__redline/api/shields/{id}/restore` | `200` `{ zone_id, restored_files, backup_snapshot_id, baseline_snapshot_id }` |
| `GET /__redline/shield.js` | 按需加载的绿盾前端模块 IIFE |
| MCP `list_freeze_zones({})` | `{ zones: FreezeZone[] }`，列出所有活跃冻结区与绑定源码路径 |
| MCP `restore_freeze_zone_files({ zone_id })` | `{ zone_id, restored_files, backup_snapshot_id, baseline_snapshot_id }`，自动备份后仅还原锁定区源码文件 |
| MCP `get_pending_annotations({})`（增强） | 有活跃绿盾时在 `instruction_guardrail` 追加禁止修改的源码清单，并返回 `active_freeze_zones` |

### Extension 1 验证结果（2026-12-13）

- **类型检查与构建**：`pnpm typecheck && pnpm -r run build` 0 错误通过；源码与测试零 `any`。
- **全量测试**：`pnpm test` 27 个测试文件共 **180 项测试全部通过**（含新增 `packages/core/test/shield.test.ts` 6 项核心单测与集成测试，覆盖 `.redline/shields.json` 持久化、布局位移/视觉哈希/元素消失三类越界检出与 WS `shield:violation` 推送、Git 与非 Git `.redline/blobs/` 双模式局部回滚且保留未锁定文件改动 + 自动备份帧 + 零 Git 污染、以及 MCP `list_freeze_zones` / `restore_freeze_zone_files` / `get_pending_annotations` 护栏注入端到端校验）。
- **冒烟与体积预算**：`pnpm smoke` 8/8 全部通过；核心 `overlay.js` 为 `177,676` 字节（**`55,922` 字节 gzip**，远低于 65 KB 与 60 KiB 上限），按需加载 `shield.js` 为 `58,686` 字节（**`18,895` 字节 gzip**）。


## Redline · v0.3.0 · 自由滚动批注、中英双语界面、全新 Logo 与一键升级

[English README](README.md) · [简体中文 README](README.zh-CN.md) · [English Install Guide](docs/install.md) · [中文安装教程](docs/install.zh-CN.md) · [下载页](https://github.com/Tianyichi123/redline/releases/tag/v0.3.0)

- **圈画后自由滚动（文档锚定笔迹）**：`packages/overlay/src/{scroll,geometry,index,pending}.ts` 不再在画完批注后拦截滚轮或强行拉回滚动位置。草稿笔迹、便签与已发送的待处理笔迹均记录页面与内嵌滚动容器偏移并随页面平滑跟随（固定定位元素自动保持视口锚定）；提交时自动框选视口、校准目标坐标，并在跨度超过一屏时无损提示分批发送。
- **新增交互与中英双语悬浮层**：新增浏览滚动工具（`5` / `H` 或长按 `Space` 临时穿透点击与滚动）、滚动离开后的「返回草稿」一键回位（`G`）、`Shift` 精密吸附绘制（直线 / 45° 箭头 / 正方形）、重做（`⇧⌘Z` / `Ctrl+Y`）、点击草稿便签就地编辑、工具栏发送前切换优先级（`普通 / 高优 / 低优`）、`⌘/Ctrl+Enter` 快捷发送、`?` 快捷键参考卡与 `EN/中文` 一键切换、批注中心点击源码路径/选择器复制及待处理角标、时光机「互换 A/B」与单帧 PNG 下载；`packages/overlay/src/i18n.ts` 默认随浏览器语言自动适配中英文界面。
- **克制流畅动效、全新 Logo 与 DSH Electron 适配**：移除 `studio.css / inbox.css / panel.css` 中的过冲回弹曲线，统一采用平滑减速过渡（`cubic-bezier(.22, 1, .36, 1)`），修复批注中心优先级下拉框的垂直居中对齐；重绘红笔箭头 `R` 标志与 `docs/mark.svg`、`docs/badges.svg`、`adapters/{antigravity,dsh}/icon.svg` 及内联标识；包含 `packages/overlay/src/sidebar.ts` 对 DSH Electron 桌面端 `dsh-app://app` 来源的精确握手修复。
- **简化安装与升级**：`packages/cli/src/{config,init,setup,index,doctor,version}.ts` 统一版本号管理，支持 `redline setup [dir] --update --yes`、`redline init --update` 及整合包交互式一键升级/切换绑定项目，只替换 Redline 自身条目并保留无关插件和 TOML 注释。整合包内置英文 `README.md` 与中文 `先读我.md`。
- **验证结果（2026-12-13）**：全仓类型检查与构建通过；26 个测试文件共 174 项单测全部通过；8 项冒烟测试全部通过；Overlay 单文件 173,107 字节，gzip 54,666 字节（低于 61,440 字节上限）；真实浏览器（1280×640）实测圈画后自由滚动（`scrollY: 0 → 260` 笔迹准确跟随）、优先级切换、快捷键浮层、撤销/重做、发送入队、待处理角标、批注中心与时光机，全程 0 控制台报错。

## Redline · v0.2.1 · DSH 原生插件

[安装说明](scripts/release/dsh/README.md) · [Redline 维护的 DSH 索引](https://raw.githubusercontent.com/Tianyichi123/redline/refs/heads/codex/dsh-market/index.json) · [下载页](https://github.com/Tianyichi123/redline/releases/tag/v0.2.1)

- `scripts/release/dsh/catalog.mjs` 把已构建的独立包发布到专用分支 `codex/dsh-market`，索引符合 DSH format 1，使用完整 Git SHA 固定每个版本。可在 DSH 的「发现」页手动添加。该自定义源由 Redline 维护。
- `adapters/dsh/native.js` 和 `packages/cli/src/bridge.ts` 直接注册六个工具，读取当前本地会话的项目目录，按目录隔离预览、拍帧与恢复。原生版不需要全局命令或额外 MCP 进程。三端整合包继续提供按固定目录安装的方式，两者任选一种。
- 侧栏新增连接检查、复制打开指令和红笔、批注、时光机入口。父子页面握手只允许本机指定窗口、来源与本次 nonce，消息不含项目内容。批注中心支持按方向键切换、复制全部筛选结果以及定位当前页面的唯一可见元素。
- 类型检查与全量构建通过，25 个文件共 167 项测试通过，8 项冒烟测试通过。Overlay gzip 47,755 字节。已验证离线 tarball 安装、两项目隔离、六个工具与 DSH Web 侧栏，工具执行使用测试会话。Codex 真实 app-server 预览和 Antigravity 严格校验通过。未用真实模型发起聊天。

## v0.2.0 · 三端整合版

[中文安装与排错](docs/install.zh-CN.md) · [发行包](https://github.com/Tianyichi123/redline/releases/tag/v0.2.0) · [更新记录](CHANGELOG.md)

双击整合包内的安装入口，选项目并确认。重启宿主后说「打开 Redline」。插件使用项目已有的前端服务。批注中心用 Alt+Q，红笔用 Alt+R，时光机用 Alt+T。Mac 使用 Option 代替 Alt。

| 模块 | v0.2 接口与行为 |
| --- | --- |
| `packages/cli/src/setup.ts` | `redline setup [--root DIR] [--host codex\|dsh\|antigravity\|all] [--dry-run]`。未传路径时提供项目选择器。将运行时复制到用户目录下的 `.redline-plugin/0.2.0/`。自动模式跳过冲突并列出原因，显式安装遇冲突停止，已有配置保留。 |
| `packages/cli/src/{doctor,wizard,demo}.ts` | `redline doctor [--json]` 核对项目、端口、前端、可见视口和三端配置。安装包内的 `redline demo` 内置临时示例和 Shift+D 对比。`redline wizard` 支持高级选项并直接使用当前 CLI 路径。 |
| `packages/cli/src/preview.ts` | `--plugin` 在原有五个工具上增加 `open_redline({target?,open_browser?})`。仅允许本机目标，返回 `project`、`preview_url`、`target`、`reused`、`frontend_ready` 和 `instructions`。按项目复用会话，关闭时释放自己启动的代理。旧版 `--mcp-only` 和 HTTP 继续保持五个工具。 |
| `packages/overlay/src/inbox.ts` | 搜索、筛选、优先级、交接文本、Markdown 与 JSON。通过 `GET /__redline/api/annotations/{id}/crop` 读取裁剪图。`PATCH /__redline/api/annotations/{id}/priority` 接收 `{"priority":"high"}`，可取 high、normal 或 low。缺省 normal，变更后发出 `annotation:priority`。 |
| `packages/overlay/src/timemachine/` | 对比同一分支、页面、视口、DPR 与滚动位置的上一个视觉帧。新回归提示可打开详情并定位，也可手动选择任意两帧。 |
| `scripts/release/unified.mjs` | 在 `pnpm build` 后执行 `node scripts/release/unified.mjs ../Redline-v0.2.0`。输出整合 ZIP、CLI、三个插件和校验值，另生成本地桌面送审候选包。 |

### v0.2 验证 · 2026-12-13

- 离线冻结锁文件安装、全仓类型检查、构建通过。22 个测试文件共 162 项通过。8 项冒烟测试通过，Overlay 为 145,593 字节，gzip 46,172 字节。原生 WS、Vite HMR 和恢复隔离测试通过。
- Chrome 1440×950 与 390×844 实测圈改、剪贴板、导出、回归提示、对比定位、恢复备份，页面均无异常。Codex CLI 0.177.3 在隔离目录安装后通过真实 app-server 线程调用 `open_redline` 并验证 HTML 注入。DSH Web 实测挂载和侧栏，预览由测试单独启动。Antigravity CLI 1.5.30 严格校验通过。未调用外部模型，Windows 启动器未在 Windows 实机运行。
- 已验证安装、重复安装和冲突处理。GitHub 发行和各宿主的公共市场审核互相独立。本地包与 GitHub 重新构建的包应分别使用同目录的校验值。

## v0.1.0 历史记录 · Milestone 4 / 4

**[v0.1.0 正式版](https://github.com/Tianyichi123/redline/releases/tag/v0.1.0)** · [更新记录](CHANGELOG.md) · [English](README.md) · [简体中文](README.zh-CN.md) · [8 秒实录](docs/demo.gif)。M1 透明代理、M2 红笔圈改和 M3 时光机与 MCP 共用同一套内核，M4 完成独立 CLI、三端接入、断线恢复和双语发布资料。GitHub Release 提供 CLI 安装包、源码和 SHA-256 校验文件。

## M4 入口与接入方式

```sh
# 在 Redline 源码目录
pnpm install --frozen-lockfile
pnpm dev:demo
# 在演示窗口按 Ctrl+C 停止后，可以构建独立安装包
pnpm pack:cli
```

`pnpm dev:demo` 在临时项目中启动 Vite 和代理并打开浏览器，`--no-open` 可关闭自动打开。圈选主推卡的「立即开始」，从按钮拉箭头、加便签并发送。退出红笔，按 `Shift+D` 保存基线并修改临时 CSS（居中与 6px 圆角），HMR 后由监听器拍下第二帧。在 `Alt+T` 抽屉里选择两帧比较。此演示快捷键只在临时副本中存在，退出时清理演示数据。`pnpm dev:playground` 使用源码目录并保留历史。

```sh
# 在要被审阅的应用根目录，另开终端并保持原开发服务运行
npm install --no-save --package-lock=false https://github.com/Tianyichi123/redline/releases/download/v0.1.0/redline-cli-0.1.0.tgz
npx redline
# 也可以手动指定地址和首选端口
npx redline start --target http://localhost:5173 --port 4399 --no-open
# 配置前只预览。确认项目根目录和路径后，按需对单一宿主去掉 --dry-run
npx redline init --host all --dry-run
# 供 MCP 客户端调用
npx redline --mcp-only --root /path/to/project
```

- `packages/cli/src/index.ts` 提供 `redline [start]`、`init`、`--version` 和 `--help`。`--root` 默认当前目录，决定反查、批注存储、快照与回滚的范围。选择 `--mcp-only` 后只启动 stdio，不启动代理或打开浏览器。
- `packages/cli/build.mjs` 将内核、协议、运行时依赖、Overlay、三端模板与第三方声明打进 CLI。`pnpm pack:cli` 在 `packages/cli/dist/` 产出 `redline-cli-0.1.0.tgz`。本地 CLI 的包名是 `@redline/cli`，直接在空项目运行 `npx redline` 可能解析到其他同名项目。也可使用固定路径 `node /path/to/redline/packages/cli/dist/index.js`。
- `packages/cli/src/{init,config,transaction}.ts` 按 `--host dsh|antigravity|codex|all` 规划，省略时仅处理探测到的目录。`--dry-run` 预览路径和新增配置，不创建目录、不写锁、不输出其他插件配置。先校验 JSON 与 TOML、拒绝重复键及冲突，再同目录暂存并逐项重验，遇错尝试恢复已替换文件。并发修改会被保留并提示核查。不要在宿主同时写配置时执行安装。重复相同计划不会重写。
- 接入会固定 Node、CLI 和项目绝对路径。请确认目录长期有效。更换项目或安装位置时先检查原有配置。模板默认以 PATH 中的 `redline` 运行，`init` 产生具体启动参数。

| 宿主与实现 | 安装和使用 |
| --- | --- |
| [DSH](adapters/dsh/README.md) | `init --host dsh` 优先用 `DSH_PROFILE_DIR`，否则从 `DSH_HOME`（默认 `~/.dsh`）按 `DSH_PROFILE` 或 desktop、web、headless 顺序选取。已有 profile 增补本地 link 依赖与 `dsh.profile.bundles`，无 profile 只准备 `redline-bundle`。Cordis 挂载右侧栏及 MCP。`tools/result` 成功后合并 400 ms 内同项目本地编辑并请求拍帧。可用 `init --port` 或侧栏端口栏指定实际预览端口。 |
| [Antigravity](adapters/antigravity/plugin.json) | `init --host antigravity` 安装到 `~/.gemini/config/plugins/redline/`。插件根的 `mcp_config.json` 声明 stdio 服务，`skills/redline/SKILL.md` 和 `rules/redline-workflow.md` 指定工作流。支持 MCP Apps 的客户端可在对话中对比两帧与裁剪图。单文件 HTML 亦可离线选取 PNG。 |
| [Codex](adapters/codex/SKILL.md) | `init --host codex` 在 `$CODEX_HOME/config.toml`（默认 `~/.codex/config.toml`）增加 `[mcp_servers.redline]`，将 Skill 放入 `~/.agents/skills/redline/`。使用 `$redline` 或 `/skills` 选择。`/redline` 是自然语言请求里的工作流简写。提供 JSON、TOML 两种可复制模板。 |

`packages/core/src/mcp/view.ts` 仅在 CLI stdio 客户端协商 `io.modelcontextprotocol/ui` 和 `text/html;profile=mcp-app` 后扩展资源，给读取队列、列表和拍帧工具附加 `_meta.ui.resourceUri`。`ui://redline/review.html` 加载视图，`redline://pending` 返回不含大图的待办摘要，`redline://crop/{id}` 与 `redline://frame/{id}` 按需读 PNG。普通客户端仍为 5 个工具和 2 类资源。裁剪图、页面文本和源码路径均可能敏感，只连接可信宿主。

## M4 最终验收 · 2026-12-13

使用 Node.js 22.14.0、pnpm 11.25.0 和 Vitest 4.1.12。安装、回滚和宿主写入均在隔离目录中验证。真实宿主配置只做预览。

| 按顺序执行的检查 | 实测结果 |
| --- | --- |
| `pnpm typecheck && pnpm build && pnpm test` | 类型检查通过，5 个工作区子项目构建成功。18 个测试文件共 137 项全部通过。 |
| `node packages/cli/dist/index.js --help` | 退出 0，显示启动、stdio、初始化、端口和快捷键。 |
| `node packages/cli/dist/index.js init --host all --dry-run` | 退出 0，检测到 3 个宿主，预览 18 处新增或更新，写入 0 个文件。 |
| 用 `JSON.parse` 检查 Antigravity 和 Codex 清单 | 两份清单均输出 `VALID`。 |
| `git status --short` | 发布前的源码目录没有 `.git`，直接执行返回 128。在独立 Git 工作区复验时状态为空，测试前后最新提交相同。 |

- `pnpm smoke` 的 8 项检查通过，包含代理注入、健康检查、原生 WebSocket、Vite 双向通信和真实 CSS 热更新。Overlay 为 109,663 字节，gzip 35,918 字节，低于 61,440 字节上限。
- 在 Chrome 桌面和移动视口验证圈改、PNG、源码候选、MCP 确认、自动拍帧、双帧滑块、洋葱皮、回归框及带备份回滚。首访离线、开发服务重启和代理重启后可重新连接。故意停服期间可见预期的网络失败提示。
- 独立 npm 包通过离线安装、重复初始化和冲突保护检查。DSH Web 侧栏实测通过，Post-Tool 以模拟 Cordis 事件验证真实拍帧。DSH 的额外 `--dump-config-schema` 检查在接入前后均因相同的 4 个预置节点报错，普通配置加载和侧栏工作正常。
- Antigravity CLI 1.5.30 对可找到 `redline` 的模板和初始化生成的插件均通过严格校验。MCP App 使用模拟宿主与真实 SDK stdio 验证。Codex CLI 读取隔离配置后识别到已启用的 stdio 服务。未使用外部模型账户执行真实对话。

## 运行与端口

在 Redline 根目录使用 Node.js 22.14+ 和 pnpm 11.25.0。先执行 `pnpm install`。

- `pnpm dev:playground` 同时启动 Vite 和代理。访问 [代理页](http://127.0.0.1:4399/)，用 `Alt+R` 开关红笔，`Alt+T` 开关时光机。可与 [Vite 原页](http://127.0.0.1:5173/) 对照。
- `pnpm dev:proxy --target http://localhost:5173 --root /path/to/project` 代理已有开发服务。`--root` 指向检索和保存所用的项目根目录，省略时使用 `process.cwd()`。`pnpm build` 后也可用 `pnpm start`。
- 代理绑定 `127.0.0.1`，从 `4399` 开始递增，可传 `--port` 和 `--no-auto-increment`。端口以终端输出为准。未指定目标时依次探测 `5173, 3000, 3001, 4321, 8080, 8000`。离线时展示 HTTP 503 引导页，GET 导航页自动用 HEAD 请求检测，恢复时保留路径与查询串。POST 不会被自动重放。

## 从批注到回滚

1. 在代理页打开红笔，圈选、拉箭头或添加便签，点击「发送给 Agent」。已发送的笔迹独立于当前草稿，按批注 ID 确认后淡出。
2. 修改前可在时光机点「拍帧」，或通过 MCP 建立基线。Agent 读取待处理项，按 `instruction_guardrail` 核对候选源码，再通过自己的工作区编辑能力修改文件。
3. 源码变动静默 800 ms 后自动拍帧。Agent 也可主动拍帧并检查 `visual_captured` 与布局回归。验证完成后，调用确认工具并传入帧 ID。浏览器离线时保留代码快照，截图和布局检查需在可见页面重新拍摄。
4. 点击胶囊的时间图标或按 `Alt+T`。绿色标记表示当前帧，按顺序点选两帧作为 A 和 B。左右方向键切换，拖动分界线或在洋葱皮模式调节 0–100% 透明度。切换「回归框」查看 B 帧坐标中的警告。再次点选帧会取消该帧，Esc 收起对比窗或抽屉。
5. 「恢复 #N」指向最后选中的帧。核对名称后点击 `Restore Visual State`。恢复前先持久化 `Auto-backup before restore`，完成后浏览器刷新并显示备份 ID 前缀。选中该备份即可回到恢复前的文件状态。恢复针对工作区文件，不会复原数据库、浏览器内存或未保存到磁盘的编辑器内容。

## MCP 启动和契约

先在 Redline 工程执行 `pnpm install --frozen-lockfile` 和 `pnpm build`。将下面的项目路径替换为目标应用的真实根目录。stdio 和代理使用同一个 `--root`。省略参数时使用进程的工作目录，启动前请核对。

```bash
# 终端 1，代理已运行的前端
pnpm start --target http://localhost:5173 --root /path/to/project

# stdio 客户端的 command 为 node，args 为下面的脚本绝对路径和两个参数
node /path/to/redline/packages/core/dist/mcp/stdio.js --root /path/to/project

# 也可在 Redline 工程根目录启动 stdio
pnpm --silent mcp --root /path/to/project
```

- **Streamable HTTP** 随代理启动，端点为 `http://127.0.0.1:4399/__redline/mcp`，使用终端实际端口。使用官方 SDK 的无状态传输，POST 接受 JSON-RPC，GET 返回 405。stdio 的 stdout 仅输出 MCP 协议消息。
- **同工作区联动** 使用规范化根路径和当前本地用户匹配临时会话，优先选择有可见标签页的代理。对写入操作再次校验会话 ID。如果代理返回结果不确定，先读取资源确认，避免重复回滚。无代理时 stdio 可独立读写本地批注和代码帧，文件监听和浏览器通知由代理负责。
- **数据范围** 仅适用于受信任的本地项目和 MCP 客户端。工具可以读取裁剪图、页面文字、绝对路径和源码位置，也可以直接回滚工作区。不要公开转发端口。快照可能包含未忽略的敏感文件。

| MCP Tool | 输出与约定 |
| --- | --- |
| `get_pending_annotations({})` | `{ annotations: [...] }`。每项包含 `annotation_id, user_note, annotated_crop_image_path, annotated_crop_image_base64, arrow_vector, target_elements, instruction_guardrail`。便签按顺序换行，箭头为第一支或 null，图片为本地绝对路径及纯 PNG Base64。完整笔迹通过资源读取。 |
| `acknowledge_annotation({ annotation_id, summary, snapshot_id? })` | 返回输入字段及 `status: "resolved"`。需要非空摘要和存在的可选帧 ID，首次确认广播 `annotation:resolved`。 |
| `capture_visual_snapshot({ label, prompt_summary? })` | `{ snapshot_id, visual_captured, layout_regressions: { count, issues } }`。与父帧比较，缺少任一截图时不产生布局警告。非空名称最长 160 字符，摘要至多 2000 字符。 |
| `list_visual_snapshots({ limit? })` | `{ snapshots: [{ snapshot_id, parent_id, timestamp, label, prompt_summary, visual_captured, current }] }`。最新在前，正整数 limit 上限 1000，省略返回完整列表。 |
| `rollback_visual_snapshot({ snapshot_id })` | `{ restored_snapshot_id, backup_snapshot_id, changed_files_count }`。计数按内容或可执行位发生变化、新增或删除的文件路径去重。调用工具即执行带备份回滚，面板的确认框只作用于 UI。 |

| MCP Resource | application/json 内容 |
| --- | --- |
| `redline://timeline` | 完整时间轴 `{ version: 1, currentId, frames }`，帧按创建顺序排列。 |
| `redline://annotation/{id}` | 动态资源模板，返回指定批注的完整记录，包括笔迹、指纹、定位与可选解决信息。 |

## 时光机 API

请求路径相对于代理，同源 POST 使用 `Content-Type: application/json`。共享 Zod 契约位于 [timemachine.ts](packages/protocol/src/timemachine.ts)、[mcp.ts](packages/protocol/src/mcp.ts) 与 [wire.ts](packages/protocol/src/wire.ts)。

| 请求 | 成功响应 |
| --- | --- |
| `GET /__redline/api/snapshots` | 200，完整 `TimelineSchema`，与 timeline 资源相同。 |
| `POST /__redline/api/snapshots` | `{ label, prompt_summary? }` → 201，输出同拍帧工具。 |
| `GET /__redline/api/snapshots/{id}/image` | 200，原始 PNG。纯代码帧或不存在的帧返回 404。 |
| `GET /__redline/api/snapshots/diff?from={a}&to={b}` | 200，`{ issues: [{ type, selector, relatedSelector?, rect, message }] }`，可比较不同分支。 |
| `POST /__redline/api/snapshots/restore` | `{ snapshot_id }` → 200，输出同回滚工具。 |
| `POST /__redline/api/snapshots/visual` | Overlay 内部使用。提交 `{ requestId, visual }`，其中 visual 包含 `pageUrl, viewport, layoutBoxes, capture, imageScale, png`，失败时可为 null。返回 `{ accepted }`，过期或重放的请求为 409。 |

`/__redline/ws` 保留 M1 心跳。浏览器上报 `visual:ready` 可见性，服务端向最近活跃的可见页面发送 `visual:request`。PNG 经 HTTP 回传，不占用 WS 控制通道。无浏览器、断连或 6.5 秒内未收到有效响应时生成纯代码帧。状态事件包括 `snapshot:created`、`snapshot:restored` 和 `annotation:resolved`。其他 Upgrade 全部由原服务处理。

### 数据与隔离

```text
<root>/.redline/
├── annotations/               # 既有批注索引、JSON 和裁剪图片
├── manifest.json              # version、currentId、frames[]
├── screenshots/{id}.png       # 已收到可用视口图的帧
├── shadow.index               # Git 模式的私有索引
├── objects/                   # Git 模式的私有 Git 对象库
└── blobs/                     # 无 Git 模式的 SHA-256 文件与树清单
    ├── {fileHash}
    └── {treeHash}.json
```

- 每帧均有 `id, parentId, timestamp, treeHash, backend, label, promptSummary, viewport, pageUrl, screenshotPath, layoutBoxes, visualCaptured, capture, imageScale`。截图路径相对 `.redline/`，纯代码帧对应字段为 null，布局为空数组。恢复前的备份接在原当前帧下，恢复成功将 `currentId` 指回目标，后续帧从此处分支。
- Git 根目录使用独立 `GIT_INDEX_FILE` 和 `GIT_OBJECT_DIRECTORY`，通过 `git add -A`、`git write-tree` 保存。恢复时用 `git read-tree`、`git checkout-index -a -f` 将文件展开到临时目录，再对照备份校验和替换，保留工作区原有暂存状态。不创建提交或引用，不更新宿主索引、HEAD 和分支。没有根级 `.git` 时用哈希文件去重，接口与备份语义相同。
- 优先写 Git 的实际 `info/exclude`，不修改 `.gitignore`。跳过 `.git/`、`.redline/`、`node_modules/`、`dist/`、`.gitignore` 本身、忽略文件及嵌套仓库。按文件、可执行位和符号链接目标保存，空目录和扩展属性不在快照范围。仅移除刚刚备份且目标树没有的文件。发生忽略文件冲突或检测到并发改动时停止，保留备份。写入时可短暂出现锁、暂存目录和原文件暂存副本，异常中断后先核对备份与代理日志。
- `packages/core/src/timemachine/` 负责文件树、拍帧、布局比较、存储和 API，`packages/core/src/mcp/` 提供双传输及同工作区发现，`packages/overlay/src/timemachine/` 负责视口采集、胶片轴与对比窗。Chokidar 监听常见源码、样式和资源文件，排除上述内部和输出目录。相同文件树的重复监听事件会合并。
- 布局检测以 CSS 像素计算，最多采集 400 个可见盒子，检查新增水平溢出、同父级新增重叠、非批注目标的关键容器位移或消失。若批注目标扩大后盖住未圈选的同级元素，红框标出受影响的元素。排除原有重叠和双方都在批注范围内的重叠。位移阈值 24 px，随父容器一起移动的子项合并提示。不同视口、滚动位置和动态页面可能产生差异，警告供人工复核。原始截图沿用 M2 的 DOM 合成和降级方式。

## 已有模块与批注兼容性

| 路径 | 已实现能力 |
| --- | --- |
| `packages/protocol/src/{config,wire}.ts` | 严格 TypeScript，Zod 配置、WS、指纹、笔迹、请求、响应、错误与索引 |
| `packages/core/src/daemon.ts`、`packages/core/src/proxy/` | 端口探测、离线恢复、压缩 HTML 解码和注入、CSP、原始 Upgrade 双向转发 |
| `packages/overlay/src/{index,ui,socket,scroll}.ts`、`studio.css` | 原生 `<redline-studio>` 开放 Shadow DOM，心跳重连、吸边、工具栏、编辑和草稿 |
| `packages/overlay/src/{draw,geometry,capture}.ts` | 高分屏变宽笔迹、箭头、矩形、便签、裁剪与合成 |
| `packages/overlay/src/{locator,inspector}.ts`、`packages/core/src/locator/` | 运行时元数据、穿透命中、高亮、去重、源码搜索与打分 |
| `packages/core/src/annotations/` | 本地 API、PNG 校验、跨进程互斥、索引原子替换、幂等重试、Git 本地排除 |
| `playground/src/`、`scripts/`、`packages/cli/` | React + Vite 验证页、隔离演示、联合启动与冒烟、独立 CLI 及安全配置安装 |

## 批注 API

以代理地址为基址。批注与定位接口限定本地同源访问，POST 使用 `Content-Type: application/json`。完整结构见 [共享协议](packages/protocol/src/wire.ts)。

| 方法与路径 | 请求和响应 |
| --- | --- |
| `POST /__redline/api/annotations` | `AnnotationRequestSchema` → 首次创建返回 `201` 和完整的 `AnnotationRecordSchema`。相同 UUID 与相同内容重发返回原记录及 `200`，不重复广播。相同 UUID 配不同内容返回 `409`。 |
| `GET /__redline/api/annotations?status=pending` | 返回 `200` 和 `{ "annotations": [...] }`，最新在前。可省略查询参数。支持 `pending` 和 `resolved`，省略时列出全部。 |
| `POST /__redline/api/locate` | 请求体为单个 `DomFingerprintSchema`，返回 `{ "source": ... }` 或 `{ "source": null }`。悬停查询不落盘。 |
| `GET /__redline/api/health` | 返回 `{ status: "ok", target, proxyPort }`。`target` 可为空。 |
| `GET /__redline/overlay.js` | 原生 Shadow DOM 单文件 IIFE，gzip 上限 60 KiB。 |
| `HEAD /__redline/ready` | 开发服务已可用返回 204，离线时 503。代理自身是否在线使用 health 接口检查。 |
| `WS /__redline/ws` | `overlay:ready`、`ping/pong`。首次保存成功后广播 `annotation:created`，`payload` 含 `id, pageUrl, createdAt, status` 和可选 `selector`。其余 Upgrade 请求透传给宿主。 |

### 创建请求与记录

| 字段 | 约定 |
| --- | --- |
| `requestId?`、`pageUrl` | 可选 UUID v4 和当前页面 HTTP(S) URL。Overlay 在一次提交及其网络重试中复用同一请求体。 |
| `viewport`、`crop` | 视口记录 `width, height, dpr, scrollX, scrollY`。裁剪框为 `x, y, width, height`，相对视口，单位均为 CSS px。 |
| `capture`、`imageScale?`、`png` | `dom` 或 `fallback`。PNG 为 `data:image/png;base64,...`，宽高分别为裁剪宽高乘以 `imageScale` 后四舍五入，默认倍率为 `viewport.dpr`。 |
| `strokes` | 1 至 256 笔。`pen` 含点列和笔宽，`box` 和 `arrow` 含 `from, to`，`note` 含 `anchor, rect, text`。箭头另有 `arrow_vector: { from_selector, delta_x_px, delta_y_px }`，位移为终点减起点，向右、向下为正。无起点目标时选择器为 `null`。 |
| `targets` | 最多 64 个去重目标。每项含唯一选择器、标签、完整类列表、最多三层父级、前 40 个可见字符、视口矩形和 [STYLE_KEYS](packages/protocol/src/wire.ts) 定义的 15 项计算样式，可附组件和源码信息。 |

服务端校验 PNG 大小、尺寸、块边界、CRC 与解压长度，补充候选源码后写入 `id, createdAt, status, cropFile, instruction_guardrail`。JSON 记录保留上下文、笔迹和目标，图片单独存储，`requestId` 在提供时作为记录 ID。请求体上限 26 MiB，PNG data URL 上限 24 MiB，定位请求上限 128 KiB。错误体为 `{ "error": "..." }`。常见错误包括无效数据 400、来源不符 403、方法不支持 405、内容冲突 409、超限 413、媒体类型不符 415 和本地读写失败 500。

## 数据目录

```text
<root>/.redline/annotations/
├── index.json        # 最新在前，每项含 id、createdAt、status 和可选 requestHash
├── {id}.json         # 一条批注的完整记录，cropFile 为同目录下的文件名
└── {id}_crop.png     # 叠合笔迹的裁剪图，不含工具栏、定位浮标和编辑框
```

读取空队列不会建目录。首次写入前，若位于 Git 工作树中，使用 Git 解析实际的 `info/exclude` 路径，按需追加一行 `.redline/` 并检查排除是否生效。若用户已有更高优先级的反向规则使排除失效，会停止保存并保留草稿。不会修改 `.gitignore`。确认后状态改为 `resolved`，JSON 增加 `resolution: { summary, resolvedAt, snapshotId? }`。重发同一确认会返回原记录，冲突确认会被拒绝。写入期间可能短暂出现 `index.lock` 和临时索引文件。`requestHash` 只存于索引，用于对比补全源码前的请求内容和图片。

## 定位与截图边界

- 优先使用 `data-redline-loc` 或 `data-source-loc`、React Fiber 的 `_debugSource`、Vue 3 的 `__file`。分别标记 `exact_attr`、`exact_fiber`、`exact_vue`。仅有文件名时不编造行号。仅有 React 祖先位置时标记 `viaAncestor` 并继续搜索。
- 缺少直接位置时，优先使用 `rg`，否则并发读取工作区源码。排除 `node_modules`、`.git`、`dist`、`.redline` 和常见构建目录，跳过超过 2 MiB 的单文件。按标签、文本、类名以及附近的父级和组件信息打分。`heuristic_search` 与祖先候选在浮标上显示 `≈`。本次 React 19 示例的 Pro 按钮通过反查命中 `playground/src/App.tsx:49:7`，同一组件复用时需结合选择器核对具体实例。
- 发送时用 DOM 克隆、SVG `foreignObject` 和 Canvas 合成。笔迹外接框向四边各扩展 120 CSS px，截到视口边界。扩展后面积超过 70% 才保留全视口。大图按实际倍率缩放至 3200 万像素以内。保留原始 DPR，单独记录导出倍率。
- 受限 CSP、跨域资源、内嵌框架、宿主自定义组件或部分字体效果可能无法完整还原。检测到资源缺失或需简化布局绘制时记录 `fallback` 并提示。请仅在可信本地项目中使用，截图、页面 URL 和文字可能包含敏感数据。

## 历史记录 · Milestone 3 验收

2026-12-13，Node.js 22.14.0，pnpm 11.25.0。按顺序执行下列命令，测试与浏览器操作的临时 Git 项目独立于交付源码。

```bash
pnpm typecheck
pnpm build
pnpm test
git status --short
node -e "const fs=require('fs'),zlib=require('zlib');const b=fs.readFileSync('packages/overlay/dist/overlay.js');console.log('gzip bytes:', zlib.gzipSync(b).length)"
pnpm smoke
```

- 类型检查和构建通过。Vitest 12 个文件、103 项通过。Overlay 单文件 109,449 字节，gzip 35,855 字节，低于 60 KiB。
- 覆盖三帧回滚、恢复备份和分支、暂存状态与真实索引字节、Git GC、非 Git 哈希去重、符号链接、嵌套仓库、忽略规则变化、并发编辑与最终写入中断。布局测试覆盖溢出、同级重叠、位移、消失、滚动和重复警告。官方 MCP 客户端在两种传输上调用全部五个工具、两类资源并测试非法输入。
- Chrome 在桌面和移动视口运行红笔到 MCP 确认、CSS 和 React 热更新、自动与主动拍帧、双帧滑块、洋葱皮、回归框、回滚及刷新提示。通过脚本在隔离项目修改示例源文件，原版三处排版缺陷保留。另以两个代理进程验证 8 次并发拍帧、监听去重与 24 次并发批注请求。
- 交付工程物理目录没有 Git 元数据，直接执行 `git status --short` 返回 128。未在原目录初始化 Git。外层工作区的状态与开发前记录一致，交付工程没有测试生成的 `.redline/`，`.gitignore` 和已有 README 字节未变。临时 Git 仓库中的干净状态和 `git log -n 1` 单独断言。
