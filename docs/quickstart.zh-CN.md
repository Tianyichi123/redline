# Redline 0.3.0 · 从安装到第一次圈改

电脑需安装 **[Node.js 22.14+](https://nodejs.org/)**。请先完整解压本压缩包。

- **只想先试用**：双击 **「演示 Redline.command」**（Mac）或 **「Demo Redline.cmd」**（Windows）。按 `Alt+R` 圈改，按 `Shift+D` 体验真实 CSS 热更新对比，按 `Alt+T` 点「一键对比」。演示使用临时目录，不会修改任何编辑器配置。

## 三步接入自己的项目

1. 先运行过一次你要用的 **Codex、DSH 或 Antigravity**，退出正在改写配置的宿主。
2. Mac 双击 **「安装 Redline.command」**，Windows 双击 **「Install Redline.cmd」**（Linux 运行 `node runtime/index.js setup /项目路径 --update`）。选中前端项目文件夹并确认；如之前装过旧版或其他项目，直接按回车即可平滑更新。
3. 重启编辑器并打开该项目，照常启动项目前端开发服务，在对话中说 **「打开 Redline」**。

运行时会安装到 `~/.redline-plugin/0.3.0/`，装完可移走本解压目录。日常使用无需手动开代理终端。

## 常用快捷键（Mac 用 Option 代替 Alt）

| 操作 | 快捷键 / 说明 |
| --- | --- |
| **红笔圈改** | **`Alt+R`** 开启。`1–4` 切换红笔/箭头/矩形/便签，**画完后可直接滚动页面**，笔迹随页面跟随；按住 **`Space`** 临时穿透点击页面。`⌘/Ctrl+Z` 撤销，`⇧⌘Z` 重做，工具栏可选「普通/高优/低优」，**`⌘/Ctrl+Enter`** 直接发送。 |
| **批注中心** | **`Alt+Q`** 搜索、筛选、调整优先级、`↑ ↓` 切换、定位高亮页面元素、复制给 AI 或导出 Markdown / JSON。 |
| **视觉时光机** | **`Alt+T`** 一键对比前后帧与布局回归；恢复前自动创建备份，随时可还原。 |
| **自检与升级** | `node runtime/index.js doctor --root "/项目路径"` · `node runtime/index.js setup "/项目路径" --update` |

> 发送批注后回到对话说：**「按优先级处理刚才的 Redline 批注，改完拍帧验证并检查回归」**。若前端使用自定义端口，可说：**「打开 Redline，开发地址是 http://localhost:4173」**。

[完整安装与排错指南](https://github.com/Tianyichi123/redline/blob/main/docs/install.zh-CN.md) · [简体中文文档](https://github.com/Tianyichi123/redline/blob/main/README.zh-CN.md)
