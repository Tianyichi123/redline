# Redline · DSH 中文插件 v0.1.0

此发行包含 DSH 的原生 `dsh.bundle`、Cordis 服务、侧栏和 Redline CLI。需要 Node.js 22.14+ 及支持侧栏的 DSH 宿主。

1. 解压 `redline-dsh-0.1.0.tgz` 到长期保留的位置。以下示例用 `/绝对路径/package/runtime/index.js` 指向内置 CLI。
2. 在待圈改的前端项目根目录启动原有开发服务，然后另开终端启动 Redline。

   ```sh
   node /绝对路径/package/runtime/index.js --no-open
   ```

3. 退出准备配置的 DSH 实例。在同一个前端项目根目录执行以下预览命令，核对项目路径与宿主配置目录。如果刚才代理使用了其它端口，在命令后加上对应的 `--port`。

   ```sh
   node /绝对路径/package/runtime/index.js init --host dsh --dry-run
   ```

4. 运行同一条命令并去掉 `--dry-run`。重启 DSH，在右侧栏的新建标签页中选择 **Redline**。尚无初始化 profile 时，在 DSH 的添加插件菜单选择命令打印的 `redline-bundle` 目录。
5. 点一下预览，按 Alt+R 圈改，按 Alt+T 打开时光机。Agent 成功写入项目文件时，插件会请求拍帧。Mac 使用 Option 代替 Alt。

[中文主版与操作手册](https://github.com/Tianyichi123/redline/releases/tag/v0.1.0)
