# Redline 0.2 · 从安装到第一次圈改

只装一次。电脑需有 [Node.js 22.14 或更新版本](https://nodejs.org/)。请先解压。如果只想看效果，直接打开「演示 Redline.command」或「Demo Redline.cmd」，点击页面左下的按钮，按 Alt+T 选「一键对比」。演示用临时项目，不会配置编辑器。

## 给自己的项目装插件

1. 先启动过一次你要用的 Codex、DSH 或 Antigravity，让它建立配置目录。退出正在改写配置的宿主。
2. Mac 双击 **安装 Redline.command**，Windows 双击 **Install Redline.cmd**。选择要圈改的前端项目文件夹。确认项目名和检测到的宿主，输入 **y** 后回车。只需装这一个包。
3. 重新打开编辑器和该项目，照常运行前端开发服务。在对话里说 **打开 Redline**，按宿主提示允许本地工具运行，打开返回的预览链接。

安装程序将本地服务复制到用户目录下的 `.redline-plugin/0.2.0/`。安装完成后可以移走下载包。普通使用时无需另开终端启动代理。打开预览时若项目目录或目标地址不对，请先关闭该会话并检查配置。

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

[完整说明](https://github.com/Tianyichi123/redline/blob/main/docs/install.zh-CN.md)
