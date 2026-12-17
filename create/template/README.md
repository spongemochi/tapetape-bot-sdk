# {{NAME}}

用 [tapetape-bot](https://github.com/spongemochi/tapetape-bot-sdk) 做的 TapeTape bot。

## 跑起来

```bash
npm install
cp .env.example .env    # 填上你的 TapeTape 地址
npm start
```

终端会打印邀请链接，在 TapeTape 里打开就能加 bot 为好友，发 `/help` 试试。

## 改它

只要改 `bot.mjs`：

- `bot.command('/指令', '说明', (msg, args) => …)` 加一个指令，`/help` 会自动列出来
- `bot.onText(fn)` 处理不是指令的消息
- `/ping`、`/about` 是内置的，商城用 `/ping` 检测你的 bot 在不在线

## 一直在线

上架到商城的 bot 要一直开着。任选一种：

```bash
npm install -g pm2
npm run pm2          # 后台运行，崩了自动重启
pm2 startup          # 开机自启，按提示运行它打印的命令
```

或者用 `Dockerfile` 部署到云服务器（文件开头有命令）。

> `.data/` 里是 bot 的身份（私钥）：不要提交、不要发给别人；同一个身份只能在一个地方运行。

## 上架

见 [SUBMIT.md](https://github.com/spongemochi/tapetape-bot-sdk/blob/main/SUBMIT.md)。
