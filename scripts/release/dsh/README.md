# Redline · DSH 插件 v0.2.0

推荐从整合包双击「安装 Redline」，选择前端项目并确认。也可以解压本包，在前端项目目录中运行下面的命令，将路径换成解压后的位置。需要 Node.js 22.14+。

```sh
node /path/to/package/runtime/index.js setup --root "$PWD" --host dsh
```

重启 DSH，在对话中说「打开 Redline」。保持原前端开发服务运行。侧栏新建标签时选择 Redline，若端口被占用，填入工具返回的端口。按 Alt+R 圈改、Alt+Q 管理批注、Alt+T 对比。成功的写入操作可触发快照。

配置器使用本机绝对路径。也可以由 DSH 直接加载 npm bundle，此模式需要在正确的项目目录启动宿主，且 npx 首次会联网获取固定版本的 CLI。请选择一种方式。

[中文安装说明](https://github.com/Tianyichi123/redline/blob/main/docs/install.zh-CN.md)
