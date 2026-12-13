# @redline/cli

Draw a correction on your local web preview. Review the resulting code and screenshots on a timeline, and keep a backup before every restore.

For a one-time plugin install, run `redline setup --root /path/to/app` and restart the detected hosts. Ask the agent to “Open Redline”. `redline doctor` checks the connection and `redline demo` opens an isolated sample. Use Alt+Q for the inbox, priority, clipboard and export actions.

With Node.js 22.14+ and the release tarball, open a terminal in the app you want to review. Start the app's development server, then run the following in a second terminal.

```sh
npm install --no-save --package-lock=false /path/to/redline-cli-0.2.1.tgz
npx redline --target http://localhost:5173
```

Use the installed **@redline/cli** binary. The unscoped npm package named `redline` is a different project. A temporary installation may be removed by a later dependency install. For a stable path, install the tarball with `npm install --global` and run `redline` directly.

- `Alt+R` opens the red pen. Send saves a local note, crop and DOM evidence. An editor agent can retrieve the queue over MCP.
- `Alt+T` opens the timeline. Capture a baseline before editing. Select two frames to compare. Restoring replaces eligible files under the project root after saving the current state.
- `redline init --host all --dry-run` previews host entries for DSH, Antigravity and Codex. Choose one host with `--host dsh`, `--host antigravity` or `--host codex`. Omit `--dry-run` to apply after checking the project root and launcher paths.
- `redline --mcp-only --root /absolute/path/to/app` starts a stdio server. Keep the proxy preview visible for screenshots. `redline --help` lists all options.

Use trusted projects and local clients only. Page content, images, source locations and code snapshots can contain private data. The CLI keeps them in `.redline/` and adds a local Git exclude when needed. A connected client can read evidence and restore files. The host decides what to send to its model.

This tarball includes the core, overlay, adapter templates and `dist/THIRD_PARTY_NOTICES.txt`.
