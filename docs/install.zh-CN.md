# Redline 0.2.1 中文安装教程

**[下载三端整合包](https://github.com/Tianyichi123/redline/releases/download/v0.2.1/Redline-0.2.1.zip)** · [全部安装包与校验值](https://github.com/Tianyichi123/redline/releases/tag/v0.2.1) · [0.1 旧版教程](install-v0.1.zh-CN.md)

![Redline 实录](demo.gif)

只装一次。电脑需有 [Node.js 22.14 或更新版本](https://nodejs.org/)。请先解压。如果只想看效果，直接打开「演示 Redline.command」或「Demo Redline.cmd」，点击页面左下的按钮，按 Alt+T 选「一键对比」。演示用临时项目，不会配置编辑器。

## 在 DSH「发现」里安装

1. 打开 **插件 → 实验性插件**，启用「自定义插件索引」。较早版本的名称为「自定义插件市场」。
2. 在 **发现 → 添加索引源** 粘贴下面这一行，选择 **Redline 红笔圈改** 并确认安装。

```text
https://raw.githubusercontent.com/Tianyichi123/redline/refs/heads/codex/dsh-market/index.json
```

3. 在 DSH 会话中选定前端项目，运行项目自己的开发服务。说 **「打开 Redline」**，然后从右侧栏选择 Redline。若已占用默认的 4399，填入返回链接中的端口，点连接。

这是 Redline 项目维护的[插件索引](https://raw.githubusercontent.com/Tianyichi123/redline/refs/heads/codex/dsh-market/index.json)，使用 [DSH 的官方索引格式](https://deepseek-harness.github.io/deepseek-harness/guide/plugin-market.html)。DSH 当前不预置中央索引。索引中的安装来源锁定到完整 Git 提交。安装需要 Git 和网络。已有旧版或整合版接入时，请先停用重复的 Redline 入口。保留项目里的 `.redline/`，以便继续查看历史。

**离线安装**也可以从 [GitHub 下载插件包](https://github.com/Tianyichi123/redline/releases/download/v0.2.1/redline-dsh-0.2.1.tgz)，在 DSH 的「添加插件」选择本地 tgz。使用 CLI 时执行 `dsh plugin --profile desktop add ./redline-dsh-0.2.1.tgz --offline --ignore-scripts`，按需将 desktop 改成目标 profile。

## 给自己的项目装插件

1. 先启动过一次你要用的 Codex、DSH 或 Antigravity，让它建立配置目录。退出正在改写配置的宿主。
2. Mac 双击 **安装 Redline.command**，Windows 双击 **Install Redline.cmd**。选择要圈改的前端项目文件夹。确认项目名和检测到的宿主，输入 **y** 后回车。只需装这一个包。
3. 重新打开编辑器和该项目，照常运行前端开发服务。在对话里说 **打开 Redline**，按宿主提示允许本地工具运行，打开返回的预览链接。

安装程序将本地服务复制到用户目录下的 `.redline-plugin/0.2.1/`。安装完成后可以移走下载包。普通使用时无需另开终端启动代理。打开预览时若项目目录或目标地址不对，请先关闭该会话并检查配置。

## 第一次使用

| 你想做什么 | 操作 |
| --- | --- |
| 告诉 AI 哪里要改 | **Alt+R** 圈出目标，拉箭头、写便签，点击发送。回到对话说「按优先级处理刚才的红笔批注，改完拍帧验证」。 |
| 检查、整理或转交 | **Alt+Q** 搜索批注、调整优先级，复制给 AI，或导出筛选后的 Markdown 和 JSON。 |
| 对比和恢复 | **Alt+T** 选择智能对比，打开详情查看回归提示。恢复前会自动备份当前工作区。 |

Mac 用 Option 代替 Alt。若前端使用其它端口，可说「打开 Redline，开发地址是 http://localhost:4173」。请保持预览页可见以截取画面。关闭 MCP 会话后，它启动的代理随之退出。关闭演示请在启动窗口按 Ctrl+C。

## 需要手动指定时

以下命令在解压后的 Redline 目录执行。Linux 也可直接使用。将示例路径替换为项目的绝对路径。指定单端时可选 codex、antigravity 或 dsh。

```sh
node runtime/index.js setup --host codex --root "/path/to/project" --dry-run
node runtime/index.js setup --host codex --root "/path/to/project"
node runtime/index.js doctor --root "/path/to/project"
```

配置与项目绑定。旧版或其它项目已有不同配置时，安装程序会保留原文件并报告冲突。请先备份并检查对应宿主中的 Redline 配置。若不想改配置，可直接运行 `node runtime/index.js --root "/path/to/project"`，再用「复制给 AI」转交反馈。单独的原生插件包和整合包选一种。

只连接可信项目。项目的批注、截图和快照位于 `.redline/`。发送会先写入本地队列，AI 宿主调用工具时可以将截图、页面文本与源码路径传给模型。请先检查敏感信息，回滚前核对项目与帧。

## 单独安装一个宿主

选择下面的一种方式即可。直接从仓库安装 Codex 插件需要支持 Git 市场的 Codex CLI。首次使用通过 npx 获取指定版本的 CLI，之后可以直接让 Agent 打开预览。

```sh
codex plugin marketplace add Tianyichi123/redline@v0.2.1 && codex plugin add redline-codex@redline
```

| 宿主 | 单端包及使用方法 |
| --- | --- |
| Codex | [解压插件市场](https://github.com/Tianyichi123/redline/releases/download/v0.2.1/redline-codex-0.2.1.zip)，在该目录执行 `codex plugin marketplace add . && codex plugin add redline-codex@redline`。含本地运行时。[详细步骤](../plugins/redline-codex/README.md) |
| Antigravity | [解压插件](https://github.com/Tianyichi123/redline/releases/download/v0.2.1/redline-antigravity-0.2.1.zip)，在解压目录执行 `agy plugin install ./redline`，在宿主中启用。若宿主使用非项目工作目录，改用整合包选择项目。 |
| DeepSeek Harness | [下载 DSH 包](https://github.com/Tianyichi123/redline/releases/download/v0.2.1/redline-dsh-0.2.1.tgz)，在「添加插件」中选择本地 tgz。重启后请求打开 Redline，并在右侧栏选择 Redline。[详细步骤](../scripts/release/dsh/README.md) |

## 找不到插件或预览

- **没有检测到宿主**。先运行目标宿主一次，或用上面的命令指定单端。DSH 的 profile 需要先完成初始化。
- **代理在线，前端未就绪**。确认开发服务地址。多个开发服务同时运行时，把正确地址告诉 Agent。DSH 侧栏可以填写返回的实际端口。
- **配置冲突**。自动安装会跳过冲突的宿主，继续安装可用的宿主。显式指定 `--host all` 遇到冲突时整次安装停止。先查看 `doctor` 报告。Codex 的本地接入位于 `~/.codex/config.toml` 的 `[mcp_servers.redline]` 和 `~/.agents/skills/redline/`，Antigravity 位于 `~/.gemini/config/plugins/redline/`，DSH 位于对应 profile 的 `redline-bundle/` 及其依赖项。升级或更换项目时先备份并仅移除原有 Redline 条目。自定义的 CODEX_HOME、DSH_PROFILE_DIR 或 DSH_HOME 会影响这些位置。
- **如何停用**。原生插件用宿主插件管理页停用。整合版先移除上述接入，DSH 同时移除对应的本地链接和包引用。确定没有宿主使用后可删除 `~/.redline-plugin/0.2.1/`。历史和恢复备份保留在项目里。
