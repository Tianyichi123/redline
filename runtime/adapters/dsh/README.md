# Redline for DeepSeek Harness

Open the local proxy beside a conversation. A Cordis observer asks the same Redline workspace for a snapshot after a successful local write, edit or patch. The preview uses the injected red pen and filmstrip.

## Install in Discover

Enable Custom plugin indexes in DSH. In Discover, add [the Redline catalog](https://raw.githubusercontent.com/Tianyichi123/redline/refs/heads/codex/dsh-market/index.json) and install Redline. The [native bundle](../../scripts/release/dsh/README.md) includes the runtime and binds each tool call to the local session directory. It uses the same validation, storage and recovery paths as the CLI. No global executable is needed. The catalog is maintained by the Redline project.

## Load the local bundle

1. Build Redline with `pnpm install --frozen-lockfile && pnpm build`. Start your frontend. From the project you want to review, run `redline --no-open` using the installed CLI and note the actual port. Without an install, substitute `node /absolute/path/to/redline/packages/cli/dist/index.js`.
2. Quit the target DSH profile while configuring it. Preview `redline init --host dsh --dry-run`. Include `--port 4400` if the preview bound there. Apply the same command without `--dry-run`. Keep the CLI installation and its sibling `bridge.js` available.
3. The installer respects `DSH_PROFILE_DIR` or `DSH_HOME` and `DSH_PROFILE`. Otherwise it searches initialized desktop, web and headless profiles in order. For an existing profile it adds one local link dependency and one `dsh.profile.bundles` entry, without replacing other entries or changing the user's YAML. If no profile exists it prepares the directory only. Use **Plugins → Add plugin** on the printed bundle directory once the host is initialized.
4. Open the right sidebar's new-tab guide and choose **Redline**. Focus the preview before pressing Alt+R or Alt+T. Enter the actual loopback port and reconnect if it changes. Frame restrictions such as `X-Frame-Options` can prevent embedding. Use the browser link in that case.

The profile uses a fixed trusted project root and an absolute Node launcher. Use one configured project per profile. Avoid using duplicate copies in one profile. Tool outcomes are observed on `tools/result`, after the policy waterfall. Consecutive writes are grouped for 400 ms. Captures share the core's workspace session and use its browser notification path. A hidden or disconnected view can produce a code-only frame.

## Package a dsh.bundle

DSH reads `dsh.bundle.patch` in an npm package. The patch inserts the Cordis host entry and a local stdio MCP client. The `./client` export uses the host's React and sidebar services.

For a local machine, run `npm pack --ignore-scripts` **in the generated redline-bundle directory**. Inspect the archive with `tar -tzf redline-dsh-0.3.0.tgz`. To load a copy on the same machine, unpack it to an empty directory and select its `package/` folder in **Plugins → Add plugin**. The generated patch contains local paths. Regenerate it on another machine. Keep it private.

The source template in `adapters/dsh` works from the built checkout with `redline` on PATH and the host launched in the intended root. The installer pins those paths for desktop use. The server can read visual evidence and restore files. Only enable it in a trusted profile.

See the [DSH host bundle contract](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/preset/agent-preset/skills/dsh-doc/references/host-plugin.md), [sidebar tab contract](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/client/ui-sidebar-right/README.md) and [tool events](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/core/tools/src/events.ts).
