## What's New in v0.3.0

- **Visual Freeze Shield (`Alt+G`)**: Lock finished sections of your UI with emerald shields, inject protected-file guardrails automatically into MCP, detect layout/visual drift on every snapshot, and surgically roll back only the locked zone's source files without losing other edits.
- **Direct Scrub-to-Code (`Alt+S` / `Shift+Click`)**: Fine-tune spacing, radius, typography, opacity, and colors at 60 fps right on the page, auto-detect Tailwind / CSS Modules / plain CSS / inline styles with Tailwind utility hints, and send a compact `style_scrub` diff that cleans up temporary inline previews once acknowledged.
- **Fluid Red-Pen Workflow**: Scroll freely before and after annotating with document-anchored ink, switch to Browse mode (`5` / `H` / hold `Space`), use `Shift`-snapped geometry, redo, in-place note editing, priority toggles, and a built-in `EN / 中文` interface.
- **Upgraded DSH Experience & Visual Polish**: Five-tool DSH right sidebar with remembered ports, automatic proxy reconnection, Electron desktop handshake support, 8 native tools, calm zero-overshoot motion, and a redesigned geometric Redline mark.
- **One-Step Upgrades**: `redline setup [dir] --update` and the bundled installer upgrade existing Redline configs or switch projects cleanly while keeping unrelated host settings intact.

---

## 更新概览 · v0.3.0

- **视觉守护（绿盾冻结区 · `Alt+G`）**：锁定已满意的页面区域，自动为 Agent 注入防误改护栏；拍帧时实时监测越界改动，支持仅还原锁定区对应的局部文件而不影响其他正常修改。
- **直接微调（手感滑块反写 · `Alt+S` / `Shift+Click`）**：60fps 实时调节间距、圆角、排版、透明度与色彩，支持滚轮微调与无痕重置；自动识别 Tailwind / CSS Modules / 普通 CSS / 内联样式并附带 Tailwind 提示，Agent 确认后自动清除临时预览。
- **流畅批注体验**：画完批注仍可自由滚动页面与内嵌容器，新增浏览穿透、精密吸附绘制、重做、便签就地编辑、优先级切换与中英双语自适应界面。
- **DSH 体验升级与视觉焕新**：右侧栏补齐全部 5 项工具入口并支持自动探测重连与桌面端适配，全套界面统一为克制顺滑的减速动效与全新矢量标志。
- **一步升级**：整合包安装器与 `redline setup [dir] --update` 支持无损升级或切换项目，保留宿主原有配置与注释。

### Download & Install · 下载与安装

- **DSH Discover catalog**: Add `https://raw.githubusercontent.com/Tianyichi123/redline/refs/heads/codex/dsh-market/index.json` in **Plugins → Discover → Add index source**, or import `redline-dsh-0.3.0.tgz`.
- **Combined installer (`Redline-0.3.0.zip`)**: Requires Node.js 22.14+. Run **Install Redline.cmd** (Windows), **安装 Redline.command** (macOS), or `node runtime/index.js setup /path/to/app --update` (macOS/Linux).
- **Standalone packages**: `redline-codex-0.3.0.zip`, `redline-antigravity-0.3.0.zip`, `redline-cli-0.3.0.tgz`, and `SHA256SUMS.txt`.

[English Guide](https://github.com/Tianyichi123/redline/blob/main/docs/install.md) · [中文安装指南](https://github.com/Tianyichi123/redline/blob/main/docs/install.zh-CN.md) · [README](https://github.com/Tianyichi123/redline)
