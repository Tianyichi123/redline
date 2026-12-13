<div align="center">
  <h1><img src="docs/mark.svg" width="380" alt="Redline"></h1>
  <p><strong>Visual Time-Machine &amp; Red-Pen to Code</strong></p>
  <p>Stop describing UI bugs in prose. Draw a red circle on your app, let your AI agent fix the exact line of code — and rewind any broken turn from a visual time-machine.</p>
  <p><img src="docs/badges.svg" width="440" alt="v0.3.0 · Node 22.14+ · MCP · Local first"></p>
  <p>
    <strong>English</strong> ·
    <a href="README.zh-CN.md">简体中文</a> ·
    <a href="#quick-start">Quick start</a> ·
    <a href="#keyboard-shortcuts">Shortcuts</a> ·
    <a href="#agent-prompt-recipes">Prompt recipes</a> ·
    <a href="#architecture">Architecture</a> ·
    <a href="PROGRESS.md">API reference</a> ·
    <a href="https://github.com/Tianyichi123/redline/releases/tag/v0.3.0">Download v0.3.0</a> ·
    <a href="docs/install.md">Installation guide</a>
  </p>
</div>

<!-- Release demo slot. Replace docs/demo.gif in place using the recording guide below. -->
<p align="center"><img src="docs/demo.gif" width="900" alt="A red circle, arrow and note pinpoint the Pro button. A CSS edit centers it. A draggable divider reveals the difference."></p>

**One button, two frames, eight seconds.** The demo applies a real CSS edit inside a disposable Vite project. In your own app, your editor's agent reads the annotated crop, arrow vector, DOM fingerprint and source candidates to make the same edit — while Redline captures before/after frames, flags layout regressions, and protects your workspace with automatic pre-restore backups.

<details>
<summary>Record the eight-second loop</summary>

Run `pnpm dev:demo`. Open the proxy URL at 1280 × 880 and wait for the green dot. Record only the preview. The demo shortcut applies the CSS edit locally so you can rehearse without an AI account.

| Time | Action |
| --- | --- |
| 0–2 s | Press `Alt+R`. Circle **立即开始** in the Pro card. |
| 2–4 s | Draw an arrow from the button. Add “Center this button · 6px radius” and send it. |
| 4–5 s | Exit the pen. Press `Shift+D` with the tab visible. Wait for the two thumbnails. |
| 5–8 s | Press `Alt+T`, pick the before and after frames, and sweep the divider across the button. |

Trim waiting time between steps. Export a looping 960 × 660 GIF at 12.5 fps, 100 frames, to `docs/demo.gif`. Keep private tabs, credentials and personal workspace paths out of the recording.

</details>

---

## Highlights

- **Visual Freeze Shield (`Alt+G`)**: Lock finished UI sections with emerald `#30D158` shields so AI edits cannot accidentally break them. Automatically injects locked-file guardrails into `get_pending_annotations`, flags `layout_shift` / `visual_changed` / `element_missing` violations in real time, and lets you surgically restore **only** the locked zone's source files (`restore_freeze_zone_files`) while preserving all other edits.
- **Direct Scrub-to-Code (`Alt+S` / `Shift+Click`)**: Stop burning 3 chat turns tweaking 4px of padding or border radius. Scrub spacing, radius, type, opacity, and colors at 60 fps in a compact dark-glass popover (`Reset` restores inline styles cleanly with zero leftover `style=""`), auto-detect Tailwind / CSS Modules / plain CSS / inline styles, attach Tailwind hints (`rounded-lg`, `gap-[18px]`), and send an exact `before → after` `style_scrub` diff to your agent.
- **Free scrolling while annotating**: Scroll freely with wheel, trackpad, or keyboard both before and after drawing in Redline mode (`Alt+R`). Draft strokes, sticky notes, and pending annotations glide smoothly with the page and nested scroll containers; hold `Space` (or select Browse `5`/`H`) to click menus, tabs, or drag scrollbars without leaving Redline.
- **High-signal context for AI agents**: Every annotation bundles a crisp high-DPI PNG crop (120 CSS px context padding), arrow displacement vector (`delta_x_px / delta_y_px`), deduplicated DOM fingerprints (selector, 3 ancestor levels, text, bounds, 15 computed styles), and ranked source location (`data-redline-loc` → React Fiber → Vue `__file` → `rg` heuristic scoring).
- **Review inbox & priority queue (`Alt+Q`)**: Pick priority (`Normal / High / Low`) right in the toolbar before sending. Search, filter by status/priority, navigate with arrow keys, locate & highlight live elements on the page, copy single or filtered batches for AI, or export Markdown/JSON.
- **Visual time-machine & layout regression diff (`Alt+T`)**: Captures code + viewport automatically after 800 ms of source inactivity or on demand. Compare any two frames with a split slider or onion-skin blend, highlighting new horizontal overflow, sibling overlap, unexpected container shifts (≥ 24 px), or disappeared containers.
- **Clean Shadow Git recovery**: Appends `.redline/` to Git's local `.git/info/exclude` without touching `.gitignore`, HEAD, or your existing staging area (falls back to SHA-256 content deduplication outside Git). Every restore persists `Auto-backup before restore` first.
- **One core, three native hosts**: First-class integrations for **DSH (DeepSeek Harness)** (5-tool sidebar with auto-reconnect), **Antigravity**, and **Codex** — 100% local-first.

---

## Quick start

Requires **[Node.js 22.14+](https://nodejs.org/)**. Pick one installation path per host:

| Best for | Method | Steps |
| --- | --- | --- |
| **DSH users (easiest)** | **DSH Discover catalog** | Enable Custom plugin indexes in DSH → add `https://raw.githubusercontent.com/Tianyichi123/redline/refs/heads/codex/dsh-market/index.json` → install **Redline** → ask **“Open Redline”** in your project. [DSH guide](scripts/release/dsh/README.md) |
| **Codex / Antigravity / multi-host** | **Combined installer (recommended)** | Extract [Redline-0.3.0.zip](https://github.com/Tianyichi123/redline/releases/download/v0.3.0/Redline-0.3.0.zip) → run **安装 Redline.command** (macOS) or **Install Redline.cmd** (Windows) → pick your project and confirm → reload editor and say **“Open Redline”**. Upgrades previous versions seamlessly. |
| **Try first / CLI workflow** | **Source demo or standalone CLI** | Run `pnpm dev:demo` for a 30-second disposable demo, or install `@redline/cli` below. |

> **Upgrading or switching projects**: Re-run the combined installer and confirm the upgrade prompt, or run `node runtime/index.js setup /path/to/app --update` (`npx redline setup . --update`). Only Redline's own entries are updated; unrelated plugins and TOML comments stay intact.

### 30-second demo from source

Requires Node.js 22.14+ and pnpm 11.25.0 (skip the first two lines if already cloned):

```sh
git clone https://github.com/Tianyichi123/redline.git
cd redline
pnpm install --frozen-lockfile
pnpm dev:demo
```

Vite and the Redline proxy start together and open the demo page. Press **`Alt+R`** to draw, **`Shift+D`** to trigger a real reversible CSS HMR edit, and **`Alt+T`** to compare frames (use `Option` on macOS). `Ctrl+C` cleans up the temporary project; use `pnpm dev:playground` to keep history across runs.

### Standalone CLI in your own app

Keep your usual dev server running. In a second terminal at your app root, install `@redline/cli` from the [GitHub release](https://github.com/Tianyichi123/redline/releases/tag/v0.3.0):

```sh
npm install --no-save --package-lock=false https://github.com/Tianyichi123/redline/releases/download/v0.3.0/redline-cli-0.3.0.tgz
npx redline
```

> The package is **`@redline/cli`** and its binary is **`redline`**. Always install the release tarball first — the unscoped `redline` package on npm belongs to another project. To avoid touching your app's `node_modules`, run `pnpm build` once in a Redline checkout and replace `npx redline` with `node /path/to/redline/packages/cli/dist/index.js`.

Useful CLI commands:

```sh
npx redline setup . --update                    # Configure or upgrade detected hosts for this project
npx redline doctor                              # Check proxy, frontend readiness, and host configs (--json)
npx redline start --target http://localhost:5173 --port 4399 --no-open
npx redline demo                                # Run the bundled offline demo
```

The proxy binds strictly to `127.0.0.1` (starting at `4399` and incrementing on collision). Without `--target`, it probes `5173 → 3000 → 3001 → 4321 → 8080 → 8000`. Pass an HTTP(S) origin without a path when multiple dev servers run concurrently, then open routes such as `/pricing` on the proxy URL.

---

## Keyboard shortcuts

On macOS, use `Option` for `Alt` and `⌘` for `Ctrl`. Press **`?`** inside Redline mode anytime to open the shortcut card.

| Context | Shortcut | Action |
| --- | --- | --- |
| **Global** | `Alt + R` | Toggle Redline red-pen mode |
| **Global** | `Alt + G` | Toggle Visual Freeze Shield (click container or drag box to lock) |
| **Global** | `Alt + S` / `Shift + Click` | Direct Style Scrubber (60 fps live sliders + wheel `+/-1px` + Apply to Code) |
| **Global** | `Alt + Q` | Toggle Review Inbox (badge shows pending count) |
| **Global** | `Alt + T` | Toggle Visual Time-Machine |
| **Red pen** | `1` / `P`, `2` / `A`, `3` / `B`, `4` / `N` | Pen / Arrow / Box / Note (click an existing draft note to edit it in place) |
| **Red pen** | `5` / `H` or **hold `Space`** | Browse mode: pass pointer through to click menus, tabs, or scrollbars |
| **Red pen** | **Hold `Shift`** + drag | Precision snap: straight horizontal/vertical line, 45° arrow, 1:1 square |
| **Red pen** | `G` / **Back to draft** | Smoothly scroll back to your off-screen draft marks |
| **Red pen** | Wheel / trackpad / arrow keys | Scroll the page and nested panels freely — ink tracks content |
| **Red pen** | `⌘/Ctrl + Z` · `⇧⌘Z / Ctrl+Y` | Undo / Redo |
| **Red pen** | `⌘/Ctrl + Enter` · `?` | Send to Agent · Shortcuts card & `EN / 中文` language switch |
| **Inbox** | `↑` / `↓` · click source/selector · `Esc` | Switch notes · one-click copy path/selector · back or close |
| **Time machine** | `←` / `→` · Swap / PNG · `Esc` | Step frames · swap A/B or download frame PNG · close |

---

## Agent prompt recipes

Copy and adapt these prompts with Codex, Antigravity, or DSH:

**1. Open preview**
> Open Redline (or: Open Redline targeting `http://localhost:4173`)

**2. Fix a specific red-pen note with visual verification**
> Read my pending Redline note. Verify the circled button and its winning CSS rule. Apply only the requested alignment and radius change without moving sibling cards. Capture a visual snapshot, check for regressions, and acknowledge the annotation only after verifying the comparison.

**3. Process a prioritized batch**
> Read all pending Redline annotations in priority order (high → normal → low). Fix each item with minimal changes, capture a frame after each fix to verify there are no layout regressions, acknowledge verified notes, and report edited files plus any remaining items.

**4. Safely rewind a broken turn**
> List recent Redline visual snapshots and compare the last two frames. If the latest edit introduced a layout regression, show which frame you recommend restoring and which files will change, then wait for my confirmation before rolling back.

---

## Connect your editor (manual / advanced)

Manual `init` sets up the original five MCP tools for a separately managed proxy. Use the combined installer or DSH catalog above for on-demand `open_redline` launch.

```sh
npx redline init --host all --dry-run      # Preview without writing files
npx redline init --host all --update       # Apply or upgrade Redline entries safely
```

<details>
<summary><strong>DSH</strong> · Right sidebar, quick toolbar &amp; post-edit auto-capture</summary>

- **Recommended**: Add `https://raw.githubusercontent.com/Tianyichi123/redline/refs/heads/codex/dsh-market/index.json` in **Plugins → Discover → Add index source**. Includes the full runtime, isolates sessions per project directory, and supports both DSH Web and Electron desktop.
- **Manual**: Run `npx redline init --host dsh` (close the target DSH profile first), then open **Right sidebar → New tab → Redline**. Successful local file edits trigger debounced (400 ms) snapshot capture.
- [Load and pack a DSH bundle](adapters/dsh/README.md) · [Sidebar screenshot](docs/dsh-preview.png)

</details>

<details>
<summary><strong>Antigravity</strong> · Inline split-frame comparison &amp; crop preview (MCP App)</summary>

```sh
npx redline init --host antigravity
```

Installs to `~/.gemini/config/plugins/redline/` with stdio MCP config, [skill](adapters/antigravity/skills/redline/SKILL.md), [rules](adapters/antigravity/rules/redline-workflow.md), and single-file [MCP App](adapters/antigravity/mcp-app/index.html). Compatible hosts render an interactive before/after slider right inside chat; opening the HTML directly also compares local PNGs offline.

<img src="docs/frame-review.png" width="660" alt="Redline review card showing the two compared frames, the annotated crop and a source candidate">

</details>

<details>
<summary><strong>Codex</strong> · MCP server &amp; <code>$redline</code> workflow</summary>

```sh
# Option A: Install via Codex plugin marketplace
codex plugin marketplace add Tianyichi123/redline@v0.3.0 && codex plugin add redline-codex@redline

# Option B: Manual config.toml + skill
npx redline init --host codex
codex mcp get redline
```

`init` safely adds `[mcp_servers.redline]` to `$CODEX_HOME/config.toml` (preserving comments and unrelated servers) and installs the [skill](adapters/codex/SKILL.md) to `~/.agents/skills/redline/`. Invoke with `$redline` or `/skills`.

</details>

---

## Architecture

```mermaid
flowchart LR
  Dev["Frontend Dev Server (Vite / Next / ...)"] <-->|"HTTP + HMR WS passthrough"| Proxy["Redline Local Proxy (127.0.0.1:4399)"]
  Proxy -->|"Injects <redline-studio> Shadow DOM"| Browser["Browser / DSH Sidebar"]
  Browser <-->|"REST + /__redline/ws"| Proxy
  Proxy <--> Store[".redline/ Queue & Shadow Git"]
  Store <--> MCP["MCP Server (stdio / Streamable HTTP)"]
  MCP <--> Hosts["DSH · Antigravity · Codex"]
```

| Layer | Directory | Responsibility |
| --- | --- | --- |
| **Protocol** | [packages/protocol/src](packages/protocol/src) | Strict `zod/mini` schemas shared across browser IIFE and Node |
| **Core** | [packages/core/src](packages/core/src) | HTML proxy, CSP adjustment, WS upgrade passthrough, source locator, queue, Shadow Git, layout diff, MCP server |
| **Overlay** | [packages/overlay/src](packages/overlay/src) | Zero-dependency `<redline-studio>` Shadow DOM, scroll-anchored canvas, DOM capture, Review Inbox & Time Machine |
| **CLI & Adapters** | [packages/cli](packages/cli) · [adapters](adapters) | `setup / init / doctor / wizard / demo / start` and host integrations |

### MCP tools & resources

- **Transports**: `stdio` (`redline --plugin` exposes 8 tools; `redline --mcp-only` exposes 7 tools) and **Streamable HTTP** (`http://127.0.0.1:<port>/__redline/mcp`).
- **Tools**: `open_redline` (plugin mode), `get_pending_annotations` (with Freeze Shield guardrails & `style_scrub` diffs), `acknowledge_annotation`, `capture_visual_snapshot`, `list_visual_snapshots`, `rollback_visual_snapshot`, `list_freeze_zones`, `restore_freeze_zone_files`.
- **Resources**: `redline://timeline`, `redline://annotation/{id}` (plus `ui://redline/review.html`, `redline://pending`, `redline://crop/{id}`, `redline://frame/{id}` when MCP App UI is negotiated). Full schemas in [PROGRESS.md](PROGRESS.md).

### How Shadow Git keeps history clean

Redline appends `.redline/` to Git's local `.git/info/exclude` once and never modifies `.gitignore`. A private `GIT_INDEX_FILE` and `GIT_OBJECT_DIRECTORY` under `.redline/` let `git add -A` and `git write-tree` snapshot file trees without creating commits, moving HEAD, or disturbing your staging area. Non-Git projects fall back to SHA-256 content-addressed blobs.

Restoring persists **Auto-backup before restore** first, stages the target tree in a temporary directory, verifies current files against the backup, and swaps atomically. Ignored files, nested repos, and internal directories stay protected. Unsaved editor buffers, browser state, and external databases are outside scope.

---

## Troubleshooting & security

- **“Annotation spans more than one viewport”**: You can scroll freely while reviewing a long page, but each submitted annotation produces a single high-DPI viewport crop. Split marks that sit more than one screen apart into separate notes for crisp crops.
- **Proxy online, frontend not ready**: Ensure your app's dev server is running. If it uses a custom port, tell your agent “Open Redline targeting `http://localhost:<port>`”.
- **Diagnosing setup or connectivity**: Run `npx redline doctor` (or `node runtime/index.js doctor --root /path/to/app`) to verify proxy port, dev server readiness, tab visibility, and host configs in one pass.
- **Trust boundary**: Use Redline only on trusted local projects and never expose the proxy port publicly. Screenshots, URLs, notes, and non-ignored files may contain sensitive data that a connected MCP host can send to its model or modify on restore. Cross-origin assets, iframes, web fonts, or strict CSP may fall back to simplified layout rendering (`capture: "fallback"`).

---

## Contributing

Always test restores in a disposable project. In the Redline repository, run:

```sh
pnpm install --frozen-lockfile
pnpm typecheck && pnpm build && pnpm test
pnpm smoke
git status --short
```

Add a failing test in the relevant package first, keep wire contracts in `@redline/protocol`, keep host specifics in `adapters/`, and verify the red pen, inbox, and time-machine on both desktop and mobile viewports.
