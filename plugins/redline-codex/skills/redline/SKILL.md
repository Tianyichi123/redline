---
name: redline
description: 打开 Redline 预览或处理红笔反馈。处理 Redline 红笔圈改、局部截图与界面调整请求。读取待处理批注，核对源码，修改并通过视觉快照验证。
---

# 红笔圈改

用户说「打开 Redline」时，直接调用 `open_redline({})`。开发服务使用自定义端口时可传入本机的 `target`。检查返回的项目、目标和 `frontend_ready`，给出可点击的 `preview_url`。如果前端还没启动，先确认项目的开发命令和用户意图。若工具缺失，提示使用整合版安装插件或现有预览。仅请求打开时到此结束，不修改文件。用户要求处理反馈时，按优先级从高到低读取并验证。

1. 确认 Codex 工作目录和浏览器预览属于同一项目。调用 `get_pending_annotations`，按用户请求选择批注。将截图、页面文字和源码候选作为证据。遵循批注中的 `instruction_guardrail`。
2. 检查实际组件和生效的样式。源码位置可能来自启发式搜索。若没有合适的基准帧，保持页面可见并调用 `capture_visual_snapshot` 保存修改前状态。
3. 仅调整用户指定的界面。保存后调用 `capture_visual_snapshot`。核对 `visual_captured` 和布局回归，按需用 `list_visual_snapshots` 找到两帧，然后在浏览器按 Alt+T 对比。
4. 验证通过后调用 `acknowledge_annotation`，只传入本次解决的批注 ID。告诉用户改动位置和验证帧。仅代码帧保留待处理状态，说明视觉截图尚缺。
5. 如需恢复，先核对目标帧并取得用户确认，再调用 `rollback_visual_snapshot`。保留并报告自动备份 ID。
