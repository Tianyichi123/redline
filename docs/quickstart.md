# Redline 0.3.0 · Quick Start

Requires **[Node.js 22.14+](https://nodejs.org/)**. Extract this archive completely before running.

- **Try the demo first**: Double-click **Demo Redline.cmd** (Windows) or **演示 Redline.command** (macOS), or run `node runtime/index.js demo`. Press `Alt+R` to draw, `Shift+D` for a real reversible CSS edit, and `Alt+T` → **Smart compare**.

## Install for your project (3 steps)

1. Launch **Codex, DSH, or Antigravity** at least once, then close it while updating configs.
2. Run **Install Redline.cmd** (Windows), **安装 Redline.command** (macOS), or `node runtime/index.js setup /path/to/app --update` (macOS/Linux). Pick your project folder and confirm. Existing Redline configs from older versions update cleanly.
3. Restart your editor, open the project, keep your dev server running, and say **“Open Redline”**.

The runtime is copied to `~/.redline-plugin/0.3.0/`. You can remove this extracted folder once installed.

## Key shortcuts (Option = Alt on macOS)

| Feature | Shortcut |
| --- | --- |
| **Red pen** | **`Alt+R`** · `1–4` Pen/Arrow/Box/Note · **scroll freely after drawing** · hold **`Space`** to browse/click page · `⌘/Ctrl+Z` Undo · `⇧⌘Z` Redo · **`⌘/Ctrl+Enter`** Send |
| **Review inbox** | **`Alt+Q`** · search, filter, set priority, `↑ ↓` navigate, highlight element, copy for AI, export Markdown/JSON |
| **Time machine** | **`Alt+T`** · Smart compare, split/onion diff, layout regressions, automatic backup before restore |
| **Diagnostics** | `node runtime/index.js doctor --root "/path/to/app"` |

Full guide & troubleshooting: https://github.com/Tianyichi123/redline/blob/main/docs/install.md
