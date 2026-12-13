<div align="center">
  <h1><img src="docs/mark.svg" width="360" alt="Redline"></h1>
  <p><strong>Visual Time-Machine &amp; Red-Pen to Code</strong></p>
  <p>Stop describing UI bugs in prose. Draw a red circle on your app, let your AI agent fix the exact line of code — with a visual time-machine to rewind any broken turn.</p>
  <p><img src="docs/badges.svg" width="426" alt="v0.2.1 · Node 22.14+ · MCP · Local first"></p>
  <p><strong>English</strong> · <a href="README.zh-CN.md">简体中文</a> · <a href="#quick-start">Quick start</a> · <a href="#connect-your-editor">Connect your editor</a> · <a href="PROGRESS.md">API reference</a> · <a href="https://github.com/Tianyichi123/redline/releases/tag/v0.2.1">Download v0.2.1</a> · <a href="docs/install.zh-CN.md">Installation guide (中文)</a></p>
</div>

<!-- Release demo slot. Replace docs/demo.gif in place using the recording guide below. -->
<p align="center"><img src="docs/demo.gif" width="900" alt="A red circle, arrow and note pinpoint the Pro button. A CSS edit centers it. A draggable divider reveals the difference."></p>

**One button, two frames, eight seconds.** The demo uses a real CSS edit in a disposable Vite project. The same workflow in your app uses your editor's agent. Redline supplies the crop, DOM evidence and source hints, then saves the result for comparison.

<details>
<summary>Record the eight-second loop</summary>

Run `pnpm dev:demo`. Use the proxy URL at 1280 × 880 and wait for the green dot. Record only the preview. The demo shortcut applies the CSS edit locally so you can rehearse without an AI account.

| Time | Action |
| --- | --- |
| 0–2 s | Press `Alt+R`. Circle **立即开始** in the Pro card. |
| 2–4 s | Draw an arrow from the button. Add “Center this button · 6px radius” and send it. |
| 4–5 s | Exit the pen. Press `Shift+D` with the tab visible. Wait for the two thumbnails. |
| 5–8 s | Press `Alt+T`, pick the before and after frames, and sweep the divider across the button. |

Trim waiting time between steps. Export a looping 960 × 660 GIF at 12.5 fps, 100 frames, to `docs/demo.gif`. Keep private tabs, credentials and personal workspace paths out of the recording.

</details>

## Quick start

**DSH users** can use **Plugins → Discover → Add index source** after enabling Custom plugin indexes. Paste [the Redline index URL](https://raw.githubusercontent.com/Tianyichi123/redline/refs/heads/codex/dsh-market/index.json), install Redline and ask “Open Redline” in your project. This project-maintained source includes the full runtime. [DSH guide](scripts/release/dsh/README.md)

**Ask your agent to “Open Redline”.** First install [Node.js 22.14+](https://nodejs.org/) and extract the [combined installer](https://github.com/Tianyichi123/redline/releases/download/v0.2.1/Redline-0.2.1.zip).

1. Run **安装 Redline.command** on macOS or **Install Redline.cmd** on Windows. Pick the app folder, check the detected hosts and confirm with **y**. The installer uses Chinese prompts.
2. Reload the editor, open the project and run your usual dev server. Say “Open Redline” to launch or reuse the preview and get a link.
3. Mark the page with **Alt+R**. Open **Alt+Q** to prioritize, search, copy a note for your agent or export filtered Markdown and JSON. Ask the agent to apply the fix and capture a frame. Use **Alt+T** to compare matching views and inspect possible regressions. On Mac, use Option for Alt.

To try a disposable demo, run **演示 Redline.command** or **Demo Redline.cmd**. For Linux, run `node runtime/index.js setup --root /path/to/project` from the extracted folder. Skip the manual setup below if you installed the combined package.

### Source demo and standalone CLI

**Try the demo in 30 seconds.** Use Node.js 22.14+ and pnpm 11.25.0. Skip the first two lines if you already have a checkout.

```sh
git clone https://github.com/Tianyichi123/redline.git
cd redline
pnpm install --frozen-lockfile
pnpm dev:demo
```

The demo starts Vite and the proxy, then opens the preview. Use **Alt+R** for the pen, **Shift+D** for a reversible edit, and **Alt+T** to compare. On macOS, use Option for Alt. The demo also has an overflowing subtitle and an off-baseline navigation button. `Ctrl+C` stops both processes and removes the temporary project and timeline. Use `pnpm dev:playground` for a persistent session in the checkout.

**Use your own app.** Start your usual development server. In a second terminal at the app root, install the CLI from the [GitHub release](https://github.com/Tianyichi123/redline/releases/tag/v0.2.1).

```sh
npm install --no-save --package-lock=false https://github.com/Tianyichi123/redline/releases/download/v0.2.1/redline-cli-0.2.1.tgz
npx redline
```

> The package is **@redline/cli** and its binary is **redline**. Install the release tarball before using `npx redline`. The [unscoped npm package](https://registry.npmjs.org/redline/latest) belongs to another project. To build the tarball from source, run `pnpm pack:cli` in Redline and look in `packages/cli/dist/`.

To keep your app's dependencies untouched, run the built CLI from a stable checkout. From the app root, substitute `node /path/to/redline/packages/cli/dist/index.js` for `npx redline` in all examples. Build once with `pnpm build` in Redline.

```sh
npx redline start --target http://localhost:5173 --port 4399 --no-open
```

Use the **Preview** URL printed in the terminal. Redline binds to `127.0.0.1`, tries port `4399` and increments on collision. By default it probes `5173 → 3000 → 3001 → 4321 → 8080 → 8000`. If several apps are running, pin the target. Pass an HTTP(S) origin without a path. Open a route such as `/pricing` on the proxy. The offline page retries automatically.

## Connect your editor

These manual entries keep the original five tools for a separately managed proxy. Use the combined installer above for on-demand launch.

Run the commands in the same project as the proxy. `--root /absolute/path/to/app` selects a different project explicitly. **Check this path before enabling an agent.** It controls lookup, storage and restore. Keep the CLI at a stable path since init records absolute paths to Node, the launcher and the project. A no-save install can disappear after dependency updates.

```sh
npx redline init --host all --dry-run
```

The preview validates the plan and writes nothing. Expand one host to install, or use `npx redline init --host all`. Without `--host`, init selects detected directories only. Restart the selected host after applying.

<details>
<summary><strong>DSH</strong> · Right sidebar and post-edit snapshots</summary>

```sh
npx redline init --host dsh
```

Close the target profile before applying. Open **Right sidebar → New tab → Redline** and focus the preview. Change its port in the toolbar if necessary. A successful local write, edit or patch triggers capture. The observer groups bursts over 400 ms. If there is no initialized profile, init prepares the bundle for **Plugins → Add plugin**.

[Load and pack a DSH bundle](adapters/dsh/README.md) · [Sidebar screenshot](docs/dsh-preview.png)

</details>

<details>
<summary><strong>Antigravity</strong> · Inline frame comparison and crop preview</summary>

```sh
npx redline init --host antigravity
```

The [plugin](adapters/antigravity/plugin.json) lives in `~/.gemini/config/plugins/redline/`. It ships a stdio launcher, [skill](adapters/antigravity/skills/redline/SKILL.md), [rule](adapters/antigravity/rules/redline-workflow.md) and single-file [MCP App](adapters/antigravity/mcp-app/index.html). Ask for the latest Redline frames. A compatible [MCP Apps host](https://antigravity.google/docs/mcp-apps/) can show the split view in chat. Other clients can use the five tools and `Alt+T`. Open the HTML file directly to compare local PNGs offline.

<img src="docs/frame-review.png" width="660" alt="Redline review card showing the two compared frames, the annotated crop and a source candidate">

</details>

<details>
<summary><strong>Codex</strong> · MCP and a review skill</summary>

```sh
npx redline init --host codex
codex mcp get redline
```

Init adds `[mcp_servers.redline]` to `$CODEX_HOME/config.toml` (default `~/.codex/config.toml`) and the [skill](adapters/codex/SKILL.md) to `~/.agents/skills/redline/`. Use `$redline` or select it from `/skills` in [Codex](https://developers.openai.com/codex/skills/). The skill recognizes `/redline` as workflow shorthand in a prompt. It does not register a new native slash command.

Manual templates for a PATH installation are available in [TOML](adapters/codex/config.toml) and [JSON](adapters/codex/mcp-config.json).

</details>

Init parses JSON and TOML before and after merging. It keeps unrelated entries and existing comments in TOML. Invalid files, conflicting Redline entries and unsafe links stop the plan. Running the same plan again is a no-op. When switching projects, review the existing Redline entries first.

## From ink to a verified edit

1. **Capture a baseline.** Keep the intended preview visible. Press `Alt+T` and capture the current state before making changes.
2. **Mark the instance.** Press `Alt+R`, hover a target and circle it. Draw an arrow from the element to its desired position. Add a note. **发送给 Agent** saves the request to the local queue. Your editor reads it when asked.
3. **Give the agent a specific task.** Try “Read my pending Redline note. Verify the Pro button and its winning CSS rule. Center it without moving the other cards. Capture the result and acknowledge only after checking the comparison.”
4. **Compare or rewind.** Pick two frames in order, drag the split line or blend them with onion skin. Toggle red boxes to inspect possible regressions. To restore, select the desired frame last and confirm **Restore Visual State**. The automatic backup lets you return to the files you just replaced.

| Capability | What the agent or reviewer gets |
| --- | --- |
| Red pen, arrow, box, note | High-DPI PNG with 120 CSS px of context, a note and a displacement vector. Large regions keep the full viewport. |
| Source lookup | Explicit source attributes, React Fiber or Vue metadata, then a ranked text, class and tag search. `≈` means verify the candidate before editing. |
| DOM fingerprint | Selector, ancestors, text, bounds and 15 computed styles to distinguish repeated components. |
| Visual timeline | A code tree, viewport, PNG and layout boxes after 800 ms of source inactivity or a manual capture. Offline frames carry `visual_captured: false`. |
| Regression checks | New horizontal overflow, sibling overlap, large shifts and missing containers. Compare at the same viewport and scroll position. |
| Recovery | A backup before each restore and branches after a rewind. Your existing Git staging area stays intact. |

## One core, three hosts

| Layer | Responsibility |
| --- | --- |
| [CLI](packages/cli) and [adapters](adapters) | Start, configure and expose the same workspace to DSH, Antigravity and Codex. |
| [Core](packages/core/src) | Proxy HTML, forward host upgrades, locate source, save notes, watch files, capture and restore. |
| [Overlay](packages/overlay/src) | Native `<redline-studio>` Shadow DOM, canvas, viewport capture and comparison. No browser download. |
| [Protocol](packages/protocol/src) | Strict Zod contracts shared across HTTP, WebSocket and MCP. |

The proxy injects a deferred script into HTML responses and adjusts local CSP headers. The host keeps its WebSocket upgrades, including Vite HMR. The overlay uses `/__redline/ws`.

- **stdio** runs with `npx redline --mcp-only --root /absolute/path/to/app`. It discovers a proxy for that workspace. With no proxy it can still save code-only frames.
- **Streamable HTTP** is available at the printed proxy URL plus `/__redline/mcp`.
- The five tools are `get_pending_annotations`, `acknowledge_annotation`, `capture_visual_snapshot`, `list_visual_snapshots` and `rollback_visual_snapshot`. Read `redline://timeline` and `redline://annotation/{id}` for details. [Tool signatures, APIs and file formats](PROGRESS.md).

## How Shadow Git keeps history clean

Redline adds `.redline/` to Git's local `info/exclude` once. It leaves `.gitignore` alone. A private index and object store under `.redline/` let `git add -A` and `git write-tree` capture a tree without creating commits or moving HEAD. Outside a Git root, files are deduplicated by SHA-256.

Restore first persists **Auto-backup before restore**, stages the target tree in a temporary directory and checks the current files before replacing them. It can remove newly added files absent from the target if they were backed up and are eligible for restore. Ignored files, nested repositories and internal directories are protected. Restoring files can change the diff against your existing index. Unsaved editor buffers, browser memory and databases are outside its scope.

**Use trusted local projects and clients.** Screenshots, URLs, notes and non-ignored files may contain secrets. A connected MCP client can read evidence and invoke restore directly. Your editor may forward data to its model. Keep the proxy private. Cross-origin assets, frames, fonts and restrictive policies may yield a simplified screenshot. A green dot confirms the local socket connection. Check the image before relying on it.

## Contributing

Use a disposable project for restore tests. In the Redline checkout, run the following.

```sh
pnpm install --frozen-lockfile
pnpm typecheck && pnpm build && pnpm test
pnpm smoke
git status --short
```

Add a failing case to the relevant package first. Put wire changes in the protocol package, keep host-specific code in adapters, and check both the red pen and timeline after UI changes. Include a small reproduction, viewport, before/after evidence and test output. Leave local snapshots and host configuration out of patches.
