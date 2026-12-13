# Changelog

## [v0.2.1](https://github.com/Tianyichi123/redline/releases/tag/v0.2.1) · 2026-12-13

- Install from the [Redline catalog for DSH Discover](https://raw.githubusercontent.com/Tianyichi123/redline/refs/heads/codex/dsh-market/index.json) or use the self-contained DSH tarball. Each DSH call follows the active local project. Launch the red pen, inbox and timeline directly from the sidebar.
- Find a target on the current page, move through notes with the keyboard and copy a filtered batch for an agent. No inline styles are added to application elements.

## [v0.2.0](https://github.com/Tianyichi123/redline/releases/tag/v0.2.0) · 2026-12-13

- Pick a project once. Launch a local preview from Codex, DSH or Antigravity with the new plugin tool `open_redline`. The original five-tool API remains available.
- Try the bundled demo, run a connection check or open the interactive setup wizard.
- Search, prioritize, copy and export red-pen notes from Alt+Q. Compare compatible frames and jump from a regression alert to a highlighted element.

## [v0.1.0](https://github.com/Tianyichi123/redline/releases/tag/v0.1.0) · 2026-12-13

Redline’s first release brings visual feedback and reversible edits to local web projects. Start the [demo](README.md#quick-start) or watch the [eight-second walkthrough](docs/demo.gif).

### What ships

- **A live preview.** Proxy a local dev server with HTML injection, Vite HMR passthrough and reconnect handling.
- **A red pen.** Mark a specific instance with a circle, arrow, box or note. Send a cropped PNG and DOM evidence to the local queue. Check approximate source matches before editing.
- **A visual timeline.** Capture code and visible page state, compare two frames with a split slider or onion skin, and highlight layout changes. Restoring saves the current workspace first.
- **Five MCP tools.** Read notes, acknowledge fixes, capture and list frames, and restore a snapshot. Connect using stdio or Streamable HTTP. See the [API reference](PROGRESS.md).
- **Three integrations.** Preview inside [DSH](adapters/dsh/README.md), compare frames with the [Antigravity MCP App](adapters/antigravity) or run the [Codex skill](adapters/codex/SKILL.md).

### Compatibility and verification

Node.js 22.14+ is required. The CLI tarball includes the runtime and host templates. Use pnpm 11.25.0 to build from source. The unscoped npm name `redline` belongs to another project.

The macOS arm64 release check passed 137 tests and 8 smoke checks, including live Vite hot updates. Both desktop and mobile Chrome viewports were exercised. Some host tests used simulated tool events or an embedded app harness. No live model account is needed for the demo.

Keep a preview tab visible for screenshots. With the preview offline, a capture saves code only. Restoring affects eligible files under the configured root. Use only trusted projects and clients.

### 中文摘要

首个正式版本支持在本地开发页面上用红笔、箭头、方框和便签标出问题。Agent 可通过 MCP 读取裁剪图、DOM 指纹和源码候选。修改后可对比两帧并查看布局回归，回滚前自动保存当前工作区。

支持 DSH、Antigravity 和 Codex。详见[中文上手指南](README.zh-CN.md)和[发布附件](https://github.com/Tianyichi123/redline/releases/tag/v0.1.0)。演示环境使用临时工程，退出后会清理演示数据。
