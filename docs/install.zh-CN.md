# Redline 0.3.0 中文安装与排错指南

**[下载三端整合包 Redline-0.3.0.zip](https://github.com/Tianyichi123/redline/releases/download/v0.3.0/Redline-0.3.0.zip)** · [全部安装包与校验值](https://github.com/Tianyichi123/redline/releases/tag/v0.3.0) · [简体中文 README](../README.zh-CN.md) · [0.1 旧版教程](install-v0.1.zh-CN.md)

![Redline 实录](demo.gif)

电脑需安装 **[Node.js 22.14 或更新版本](https://nodejs.org/)**。想先体验效果，解压整合包后直接双击 **「演示 Redline.command」**（Mac）或 **「Demo Redline.cmd」**（Windows），按 `Shift+D` 切换按钮修复并用 `Alt+T` 体验一键对比；演示使用临时目录，不会改动任何编辑器配置。

---

## 方式一：在 DSH「发现」里一键安装（DSH 用户推荐）

1. 打开 DSH 的 **插件 → 实验性插件**，开启「自定义插件索引」（旧版称「自定义插件市场」）。
2. 在 **发现 → 添加索引源** 粘贴下面这一行，选择 **Redline 红笔圈改** 安装：

```text
https://raw.githubusercontent.com/Tianyichi123/redline/refs/heads/codex/dsh-market/index.json
```

3. 在 DSH 会话中选中你的前端项目并启动项目的开发服务，在对话中说 **「打开 Redline」**，再打开右侧栏的 **Redline** 标签页即可（支持 DSH Web 与 Electron 桌面端）。若 4399 被占用，填入 Agent 返回的端口并点「连接」。

> 该索引由 Redline 仓库维护，遵循 [DSH 官方索引格式](https://deepseek-harness.github.io/deepseek-harness/guide/plugin-market.html)，每个版本均锁定完整 Git 提交。已有旧版或整合版 DSH 接入时，请先停用重复入口，项目中的 `.redline/` 历史会被完整保留。
>
> **离线安装**：从 [GitHub Release](https://github.com/Tianyichi123/redline/releases/download/v0.3.0/redline-dsh-0.3.0.tgz) 下载 `redline-dsh-0.3.0.tgz`，在 DSH 的「添加插件」选择本地 tgz，或执行：
> `dsh plugin --profile desktop add ./redline-dsh-0.3.0.tgz --offline --ignore-scripts`

---

## 方式二：三端整合包安装 / 升级（Codex · Antigravity · DSH）

1. 先运行过一次你要使用的宿主（Codex / Antigravity / DSH），确保其配置目录已生成；安装前退出正在写入配置的宿主。
2. 解压 [Redline-0.3.0.zip](https://github.com/Tianyichi123/redline/releases/download/v0.3.0/Redline-0.3.0.zip)：
   - **macOS**：双击 **安装 Redline.command**
   - **Windows**：双击 **Install Redline.cmd**
   - **Linux**：在解压目录运行 `node runtime/index.js setup /你的项目绝对路径 --update`
3. 在弹出的文件夹选择器中选中前端项目，核对识别出的宿主，按回车确认。
   - 若本机已安装旧版 Redline 或曾绑定过其他项目，安装程序会自动询问是否直接更新为 v0.3.0 / 当前项目，无需手动删配置文件。
4. 重启编辑器并打开该项目，照常启动前端开发服务，在对话中说 **「打开 Redline」**。

安装程序会把精简运行时复制到 `~/.redline-plugin/0.3.0/`，完成后可以删除下载的压缩包。日常使用无需另开终端启动代理。

---

## 日常使用速查

| 你想做什么 | 怎么操作 |
| --- | --- |
| **圈改并自由浏览长页面** | 按 **`Alt+R`**（Mac 为 `Option+R`）开启红笔。用 `1–4` 切换红笔 / 箭头 / 矩形 / 便签；**画完后可直接用滚轮/触控板滚动页面**，笔迹会自动跟随；按住 **`Space`** 或按 `5` 可临时穿透点击页面菜单。点击工具栏优先级按钮可预设「普通 / 高优 / 低优」，按 **`⌘/Ctrl+Enter`** 快捷发送。 |
| **查看、整理或转交批注** | 按 **`Alt+Q`** 打开批注中心：搜索、按状态/优先级筛选、用 `↑ ↓` 切换、点「定位到页面」高亮目标、一键复制单条或批量筛选结果给 AI，或导出 Markdown / JSON。 |
| **对比画面与安全回滚** | 按 **`Alt+T`** 打开时光机：点「一键对比」查看前后差异与布局回归警告；回滚前自动保存 `Auto-backup before restore`，随时可再次还原。 |
| **指定自定义前端端口** | 在对话里说：「打开 Redline，开发地址是 `http://localhost:4173`」。 |

> 保持预览标签页可见以截取高清画面；关闭 MCP 会话后，由它自动启动的代理会同步释放。

---

## 常用维护命令（解压后的 Redline 目录）

```sh
# 预览将修改哪些宿主文件（不写入）
node runtime/index.js setup "/path/to/project" --dry-run

# 直接接入或从旧版升级 / 切换绑定项目（仅更新 Redline 条目，保留其他插件配置）
node runtime/index.js setup "/path/to/project" --update --yes

# 仅安装单一宿主（可选 codex / antigravity / dsh）
node runtime/index.js setup "/path/to/project" --host codex --update

# 连接、端口、前端与三端配置全面自检
node runtime/index.js doctor --root "/path/to/project"
```

如果不想改任何宿主配置，也可以直接运行 `node runtime/index.js --root "/path/to/project"` 启动本地预览，再在批注中心点「复制给 AI」手动粘贴反馈。

---

## 方式三：单独安装某一个宿主

| 宿主 | 单端安装方式 |
| --- | --- |
| **Codex** | 在线：`codex plugin marketplace add Tianyichi123/redline@v0.3.0 && codex plugin add redline-codex@redline`<br>离线：解压 [redline-codex-0.3.0.zip](https://github.com/Tianyichi123/redline/releases/download/v0.3.0/redline-codex-0.3.0.zip)，在解压目录运行 `codex plugin marketplace add . && codex plugin add redline-codex@redline`。[详细说明](../plugins/redline-codex/README.md) |
| **Antigravity** | 解压 [redline-antigravity-0.3.0.zip](https://github.com/Tianyichi123/redline/releases/download/v0.3.0/redline-antigravity-0.3.0.zip)，执行 `agy plugin install ./redline` 并在宿主中启用。 |
| **DSH** | 使用上方「发现」索引，或导入 [redline-dsh-0.3.0.tgz](https://github.com/Tianyichi123/redline/releases/download/v0.3.0/redline-dsh-0.3.0.tgz)。[详细说明](../scripts/release/dsh/README.md) |

---

## 常见问题排错

- **没有检测到宿主**：先启动一次对应编辑器，再用 `--host codex|antigravity|dsh` 显式指定。DSH 需至少初始化一个 profile。
- **从旧版升级或切换项目时报配置冲突**：加上 `--update` 参数（或在整合包交互安装中直接回车确认更新），即可安全替换原有 Redline 条目而不影响其他 MCP 服务或 TOML 注释。
- **代理在线，但页面显示前端未就绪**：确认项目开发服务已启动；同时开了多个前端时，明确把目标地址告诉 Agent。DSH 侧栏顶部可直接改端口并点「连接」。
- **如何停用或彻底卸载**：原生插件在宿主插件页直接停用；整合版可从对应配置文件移除 Redline 条目（Codex 在 `~/.codex/config.toml` 的 `[mcp_servers.redline]` 与 `~/.agents/skills/redline/`；Antigravity 在 `~/.gemini/config/plugins/redline/`；DSH 在对应 profile 的 `redline-bundle/` 及 `package.json` 中的 `@redline/dsh`），确认无宿主引用后删除 `~/.redline-plugin/0.3.0/`。项目内的 `.redline/` 快照与备份会保留。
- **安全边界**：仅连接可信本地项目，切勿公开转发代理端口。批注截图、页面文本和源码路径可能包含敏感信息，AI 调用工具时可能提交给模型；回滚前请核对项目路径与目标帧。
