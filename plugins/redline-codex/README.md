# Redline · Codex 插件 v0.3.0

需要 **Node.js 22.14+**。以下两种方式任选一种（无需重复安装）：

```sh
# 方式 A：直接从 GitHub 仓库添加插件市场
codex plugin marketplace add Tianyichi123/redline@v0.3.0
codex plugin add redline-codex@redline

# 方式 B：离线解压 redline-codex-0.3.0.zip 后，在含 .agents/ 和 plugins/ 的目录运行
codex plugin marketplace add .
codex plugin add redline-codex@redline
```

重启 Codex 并打开前端项目，保持项目自身的开发服务运行，在对话中选择 Redline 并说 **「打开 Redline」**。

- **`Option/Alt+R`**：红笔圈改，支持画后自由滚动页面、按住 `Space` 临时浏览、撤销/重做、发送前选优先级、`⌘/Ctrl+Enter` 发送。
- **`Option/Alt+Q`**：批注中心，搜索筛选、定位元素、批量复制给 AI 或导出 Markdown / JSON。
- **`Option/Alt+T`**：视觉时光机，滑块/洋葱皮对比与带自动备份的安全回滚。

推荐提示词：**「按优先级处理我的 Redline 批注，核对源码，改完拍帧检查回归并确认完成」**。若宿主传入的工作目录与实际前端目录不一致，可改用三端整合包的 `setup` 命令固定项目目录。

[完整中文安装与排错指南](https://github.com/Tianyichi123/redline/blob/main/docs/install.zh-CN.md)
