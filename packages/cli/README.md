# @redline/cli

Draw a correction on your local web preview, review visual diffs and layout regressions on a timeline, and keep an automatic backup before every restore.

For a one-time plugin install or upgrade, run `redline setup /path/to/app --update` and restart detected hosts, then ask your agent to “Open Redline”. Run `redline doctor` to check connectivity and `redline demo` for an isolated walkthrough.

With Node.js 22.14+ and the release tarball, start your app's dev server and run in a second terminal at your app root:

```sh
npm install --no-save --package-lock=false /path/to/redline-cli-0.3.0.tgz
npx redline --target http://localhost:5173
```

Use the installed **`@redline/cli`** binary — the unscoped `redline` package on npm is a different project.

- `Alt+R` toggles red-pen mode (free scrolling after drawing, hold `Space` to browse, `1–5` tools, `⌘/Ctrl+Z` / `⇧⌘Z` undo/redo, toolbar priority toggle, `⌘/Ctrl+Enter` send).
- `Alt+Q` opens the Review Inbox (search, filter, locate on page, copy for AI, export Markdown/JSON).
- `Alt+T` opens the Visual Time Machine (split/onion comparison, layout regression alerts, auto-backup restore).
- `redline init --host all --dry-run` previews host entries for DSH, Antigravity, and Codex; add `--update` to upgrade existing Redline entries safely.
- `redline --mcp-only --root /absolute/path/to/app` starts the stdio MCP server (`--plugin` adds `open_redline`). Run `redline --help` for all options.

Use Redline only on trusted local projects and local clients. Data is stored under `.redline/` (excluded via `.git/info/exclude`). This tarball bundles the core, overlay, adapter templates, and `dist/THIRD_PARTY_NOTICES.txt`.
