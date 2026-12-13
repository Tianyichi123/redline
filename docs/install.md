# Redline 0.3.0 Installation & Troubleshooting Guide

**[Download combined installer (Redline-0.3.0.zip)](https://github.com/Tianyichi123/redline/releases/download/v0.3.0/Redline-0.3.0.zip)** · [All release packages & checksums](https://github.com/Tianyichi123/redline/releases/tag/v0.3.0) · [English README](../README.md) · [中文安装教程](install.zh-CN.md)

![Redline walkthrough](demo.gif)

Requires **[Node.js 22.14+](https://nodejs.org/)**. Want to try Redline without touching any editor config? Extract `Redline-0.3.0.zip` and double-click **Demo Redline.cmd** (Windows) or **演示 Redline.command** (macOS), press `Shift+D` to trigger a real CSS fix, then press `Alt+T` → **Smart compare**.

---

## Option 1: DSH Discover Catalog (Easiest for DSH)

1. In DSH, open **Plugins → Experimental plugins** and enable **Custom plugin indexes**.
2. Go to **Discover → Add index source**, paste the URL below, and install **Redline**:

```text
https://raw.githubusercontent.com/Tianyichi123/redline/refs/heads/codex/dsh-market/index.json
```

3. Select your frontend project in a DSH session, start your dev server, say **“Open Redline”**, and open **Redline** in the right sidebar (works in both DSH Web and Electron desktop). If port `4399` is busy, enter the port your agent returns and click **Connect**.

> **Offline install**: Download [redline-dsh-0.3.0.tgz](https://github.com/Tianyichi123/redline/releases/download/v0.3.0/redline-dsh-0.3.0.tgz), load it via **Plugins → Add plugin**, or run:
> `dsh plugin --profile desktop add ./redline-dsh-0.3.0.tgz --offline --ignore-scripts`

---

## Option 2: Combined Installer & Upgrader (Codex · Antigravity · DSH)

1. Launch your target editor(s) at least once so their config directories exist, then close any host actively writing config files.
2. Extract [Redline-0.3.0.zip](https://github.com/Tianyichi123/redline/releases/download/v0.3.0/Redline-0.3.0.zip):
   - **macOS**: Double-click **安装 Redline.command** (or run `node runtime/index.js setup /path/to/app --update` in Terminal)
   - **Windows**: Double-click **Install Redline.cmd**
   - **Linux**: Run `node runtime/index.js setup /path/to/app --update`
3. Pick your frontend project folder and confirm.
   - Upgrading from an older Redline version or switching projects? The installer detects existing Redline entries and offers a one-step update while keeping unrelated plugins and TOML comments intact.
4. Restart your editor, open the project, keep your dev server running, and say **“Open Redline”**.

The runtime is copied to `~/.redline-plugin/0.3.0/`, so you can delete the extracted folder afterward.

---

## Everyday shortcuts (use Option for Alt on macOS)

| Goal | Action |
| --- | --- |
| **Mark up & scroll freely** | Press **`Alt+R`**. Use `1–4` for Pen / Arrow / Box / Note. **Scroll freely with wheel, trackpad, or keys after drawing** — ink glides with the page. Hold **`Space`** (or press `5`/`H`) to click menus or scrollbars. Pick priority (`Normal / High / Low`) in the toolbar and press **`⌘/Ctrl+Enter`** to send. |
| **Review, locate & export** | Press **`Alt+Q`** for the Review Inbox: search, filter, navigate with `↑ ↓`, click **Locate** to highlight the target element, copy single or filtered batches for AI, or export Markdown / JSON. |
| **Compare & restore safely** | Press **`Alt+T`** for Time Machine: click **Smart compare** to inspect split/onion views and layout regressions. Every restore creates an automatic backup first. |
| **Custom dev-server port** | Tell your agent: “Open Redline targeting `http://localhost:4173`”. |

---

## Maintenance CLI commands (inside the extracted folder)

```sh
# Preview changes without modifying any files
node runtime/index.js setup "/path/to/project" --dry-run

# Install, upgrade from v0.2.x, or switch bound project non-interactively
node runtime/index.js setup "/path/to/project" --update --yes

# Configure a single host (codex | antigravity | dsh)
node runtime/index.js setup "/path/to/project" --host codex --update

# Run full connection, viewport, and host diagnostics
node runtime/index.js doctor --root "/path/to/project"
```

Prefer zero editor config changes? Run `node runtime/index.js --root "/path/to/project"` directly and use **Copy for AI** in `Alt+Q`.

---

## Option 3: Single-Host Packages

| Host | Standalone install |
| --- | --- |
| **Codex** | Online: `codex plugin marketplace add Tianyichi123/redline@v0.3.0 && codex plugin add redline-codex@redline`<br>Offline: extract [redline-codex-0.3.0.zip](https://github.com/Tianyichi123/redline/releases/download/v0.3.0/redline-codex-0.3.0.zip) and run `codex plugin marketplace add . && codex plugin add redline-codex@redline`. |
| **Antigravity** | Extract [redline-antigravity-0.3.0.zip](https://github.com/Tianyichi123/redline/releases/download/v0.3.0/redline-antigravity-0.3.0.zip), run `agy plugin install ./redline`, and enable it in Antigravity. |
| **DSH** | Use the Discover catalog above or load [redline-dsh-0.3.0.tgz](https://github.com/Tianyichi123/redline/releases/download/v0.3.0/redline-dsh-0.3.0.tgz). |

---

## Troubleshooting

- **No host detected**: Launch your editor once so its config directory exists, or pass `--host codex|antigravity|dsh`.
- **Configuration conflict on upgrade or project switch**: Pass `--update` (or confirm the update prompt in interactive `setup`) to cleanly replace only Redline's entries.
- **Proxy online, frontend offline**: Start your app's dev server. When multiple servers run, pass `--target` or tell your agent the exact local origin.
- **Uninstalling**: Disable native plugins in your host's plugin manager. For combined installs, remove `[mcp_servers.redline]` in `~/.codex/config.toml` + `~/.agents/skills/redline/`, `~/.gemini/config/plugins/redline/`, or `redline-bundle/` + `@redline/dsh` in your DSH profile, then remove `~/.redline-plugin/0.3.0/`. Project snapshots remain safely in `.redline/`.
- **Security**: Use Redline only on trusted local projects and never expose the proxy port publicly.
