# Redline · DSH 原生插件 0.2.1

## 在 DSH「发现」里安装

1. 打开 **插件 → 实验性插件**，启用「自定义插件索引」。较早版本的名称为「自定义插件市场」。
2. 在 **发现 → 添加索引源** 粘贴下面这一行，选择 **Redline 红笔圈改** 并确认安装。

```text
https://raw.githubusercontent.com/Tianyichi123/redline/refs/heads/codex/dsh-market/index.json
```

3. 在 DSH 会话中选定前端项目，运行项目自己的开发服务。说 **「打开 Redline」**，然后从右侧栏选择 Redline。若已占用默认的 4399，填入返回链接中的端口，点连接。

这是 Redline 项目维护的[插件索引](https://raw.githubusercontent.com/Tianyichi123/redline/refs/heads/codex/dsh-market/index.json)，使用 [DSH 的官方索引格式](https://deepseek-harness.github.io/deepseek-harness/guide/plugin-market.html)。DSH 当前不预置中央索引。索引中的安装来源锁定到完整 Git 提交。安装需要 Git 和网络。已有旧版或整合版接入时，请先停用重复的 Redline 入口。保留项目里的 `.redline/`，以便继续查看历史。

**离线安装**也可以从 [GitHub 下载插件包](https://github.com/Tianyichi123/redline/releases/download/v0.2.1/redline-dsh-0.2.1.tgz)，在 DSH 的「添加插件」选择本地 tgz。使用 CLI 时执行 `dsh plugin --profile desktop add ./redline-dsh-0.2.1.tgz --offline --ignore-scripts`，按需将 desktop 改成目标 profile。

## 在侧栏里圈改

插件自带运行时和六个本机工具。项目跟随 DSH 会话目录。只在你请求打开预览时启动代理。开启后可以直接点侧栏中的红笔、批注中心或时光机。

- 用红笔圈出按钮，加一条便签并发送。回到对话说「按优先级处理我的批注，改好后拍帧验证」。
- 在批注中心用 ↑ ↓ 切换记录，选「定位到页面」回到目标，或把筛选结果一起复制给 AI。
- 时光机可以逐帧对比。回滚前核对项目、时间与帧，恢复时自动生成备份。
- 若项目服务未启动，先按项目说明运行前端。若网页不允许嵌入，请使用「浏览器打开」。

只在可信的本机工作区中启用。插件可读取页面文字、源码位置和裁剪图路径并修改项目文件。请先检查隐私信息。

[三端整合版与完整文档](https://github.com/Tianyichi123/redline/blob/main/docs/install.zh-CN.md)
