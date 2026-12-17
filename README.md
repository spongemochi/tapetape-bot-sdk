# tapetape-bot

给 [TapeTape](https://tapetape.org/) 加密聊天 App 写 bot 的开源 SDK。

用户打开 bot 的邀请链接，bot 就成了他的好友，之后在聊天里和它说话就行。消息端到端加密，不花 gas。bot 只能看到用户的钱包地址，碰不到用户的钱。

TapeAI 的 Bot 商城 **[tapeai.store](https://tapeai.store)** 已接入本 SDK，用它写的 bot 可以申请上架。

*An open-source SDK for writing bots for the TapeTape encrypted messenger. Users add a bot with an invite link and chat with it in the app. TapeAI's bot store, tapeai.store, supports bots built with this SDK.*

---

## 一条命令起一个 bot

需要 Node.js 22.12 或更新的版本。

```bash
npm create tapetape-bot my-bot
cd my-bot && npm install
cp .env.example .env     # 填上你的 TapeTape 地址
npm start
```

生成的项目自带示例指令、`/help`、pm2 配置和 Dockerfile，改 `bot.mjs` 就行。想从零写，看下面。

## 十几行写一个 bot


```bash
mkdir my-bot && cd my-bot
npm init -y && npm pkg set type=module
npm install tapetape-bot
```

新建 `bot.mjs`：

```js
import { createBot } from 'tapetape-bot';

const bot = await createBot({ name: '你好示例', dataDir: '.data/hello' });

bot.onFriend((to) => bot.sendText(to, '你好！随便跟我说句话。'));   // 有人加好友
bot.onText((msg) => msg.reply(`收到：${msg.text}`));               // 收到文字

console.log(bot.inviteLink);   // 邀请链接
await bot.start();
```

```bash
node bot.mjs
```

终端会打印一条 `https://i.tapetape.org/#a=…` 链接。在装了 TapeTape 的手机上打开它（或者把链接做成二维码，用 TapeTape 扫），bot 就成了你的好友，发句话试试。

> 第一次启动时，bot 会在 `dataDir` 里生成自己的身份（私钥）。**这个文件夹不要提交，也不要发给别人**；删掉它就等于换了一个全新的 bot。

---

## API

### `createBot(options)`

| 选项 | 说明 |
|---|---|
| `name` | **必填**。聊天列表里显示的名字。改了之后，bot 下次发消息时好友那边会自动更新 |
| `dataDir` | 身份和状态存放的文件夹，默认 `.data` |
| `bio` | 一句话简介 |
| `avatar` | 头像文件路径，方形 PNG / JPG / WebP，200KB 以内。换了之后，下次启动会自动发给所有好友 |
| `author` | 作者，建议填你的 TapeTape 地址。`/about` 里会显示，上架审核和发奖励时用来核对 |
| `source` | 源码链接（可选），`/about` 里会显示 |
| `host` | 背书节点，默认 `relay1.taperelay.com:4246` |

返回的 `bot`：

| 属性 / 方法 | 说明 |
|---|---|
| `bot.inviteLink` | 邀请链接，发给用户或放进商城 |
| `bot.account` | bot 自己的身份 `key:0x…@host` |
| `bot.onFriend(fn)` | 有人用邀请链接加好友时调用，参数是对方身份 |
| `bot.command(cmd, desc, fn)` | 注册一个指令，比如 `bot.command('/price', '查价格：/price BTC', (msg, args) => …)`。`args` 是指令后面的文字。注册了指令，`/help` 会自动生成 |
| `bot.onText(fn)` | 收到文字时调用（注册过的指令不会再到这里），参数是 `msg`（见下表） |
| `bot.sendText(to, text)` | 主动给某个好友发消息，比如推送提醒 |
| `bot.addFriend(link, { wait })` | 用邀请链接加别人为好友，也能加别的 bot。`wait` 填毫秒数就等对方确认（要先 `start()`），返回 `{ account, name, confirmed }` |
| `bot.contacts()` | 所有好友 `{ 身份: { name, since, confirmed } }`，`confirmed` 是对方确认加好友的时间 |
| `bot.resetInvite()` | 换一个新邀请码，旧链接失效，返回新链接 |
| `bot.start()` | 上线：先处理离线期间收到的消息，再一直监听 |

`msg`：

| 字段 | 说明 |
|---|---|
| `msg.text` | 对方说的话 |
| `msg.name` | 对方昵称 |
| `msg.from` | 对方身份 `key:0x…@host`，`sendText` 用它 |
| `msg.wallet` | 对方的钱包地址 `0x…`（TapeTape 身份地址就是钱包地址） |
| `msg.at` | 发送时间 |
| `msg.reply(text)` | 引用对方那条回复 |
| `msg.command` / `msg.args` | 如果是指令：`/price BTC` → `'price'` 和 `'BTC'`；不是指令为 `null` 和 `''` |

### 例子

```bash
git clone https://github.com/spongemochi/tapetape-bot-sdk && cd tapetape-bot-sdk
npm install
npm run minimal    # 最小的 bot
npm run example    # 回声 bot：/ping、/me、复读
```

主动推送的写法（比如每天早上发一条）：

```js
for (const to of Object.keys(bot.contacts())) {
  await bot.sendText(to, '早上好！');
}
```

---

### 指令和内置指令

```js
bot.command('/price', '查价格：/price BTC', async (msg, args) => {
  await msg.reply(`${args || 'BTC'} 现在是 …`);
});
```

- 注册过指令，`/help` 会自动列出所有指令和说明，用户发了没注册的指令也会收到 `/help`；
- **`/ping`** 回 `pong`，商城用它检测 bot 在不在线；**`/about`** 显示名字、简介、作者、源码和 SDK 版本；
- 自己注册同名指令（比如 `/help`）就用你的；
- 只用 `onText`、没注册指令的老写法，行为跟以前一样，只是多了 `/ping` 和 `/about`。

## 让 bot 一直在线

bot 要一直开着才能收消息。放在一台一直开着的电脑或服务器上，用 [pm2](https://pm2.keymetrics.io/) 托管：

```bash
npm install -g pm2
pm2 start bot.mjs --name my-bot
pm2 save && pm2 startup     # 开机自启，按提示运行它打印的命令
```

> **同一个 bot 只能在一个地方运行。** 两台电脑同时跑同一个身份，消息会被抢走或重复回复。

---

## 上架到 Bot 商城

1. 按下面的「规范」写好 bot，让它一直在线；
2. 在本仓库[提交上架申请](https://github.com/spongemochi/tapetape-bot-sdk/issues/new?template=submit-bot.yml)，填名字、介绍、邀请链接、它能看到什么、不能做什么；
3. 提交后由商城审核收录，上线后标着「社区」。

详细的审核标准见 [SUBMIT.md](SUBMIT.md)。

---

## 规范

### 命名

1. **说人话。** 名字就是用户心里那句话，比如「钱来了」「价到了」「买卖吧」。不要用「XX 助手」「XX Bot」。
2. **三四个字。** 在聊天列表里一眼看完。
3. **看名字就知道它做什么。**

### 头像

方形，256×256，200KB 以内。商城里的官方 bot 用黑底白线图标，社区 bot 风格不限，但要清楚、不要冒充官方或别的项目。

### 安全（不满足就不能上架）

- **永远不向用户要助记词、私钥、密码。** 欢迎语里建议写一句「任何 bot 都不会向你要助记词或私钥」。
- **不托管用户的钱。** 涉及交易的 bot 只能发签名链接，让用户在自己的钱包里确认。
- **写明能看到什么、不能做什么**，并且照做。
- **不群发骚扰。** 只给加了你好友的人发消息，提供关闭提醒的命令。
- **数据只用在写明的用途上。**

---

## 怎么工作

```
TapeTape App ──hello{邀请码}──▶ bot：核对邀请码 → 放行 → 回 hello_ok + 资料（名字、简介、头像）
TapeTape App ──text──────────▶ bot：回已读 → 你的 onText → msg.reply（引用原消息）
```

| 文件 | 内容 |
|---|---|
| `src/protocol.mjs` | TapeTape 协议「版本 1」：JSON 信封、brotli 压缩、单帧 / 分片、邀请链接 |
| `src/bot.mjs` | 身份、加好友握手、收发文字、头像、去重、按顺序处理 |
| `src/inbox.mjs` | 启动时拉取离线消息，处理完标已读 |
| `src/identity.mjs` | 免费消息层身份（基于 [TapeRelay](https://www.npmjs.com/package/@taperelay/client)） |

协议规格见 TapeTape 仓库的 [spec/PROTOCOL.md](https://github.com/TapeOutProtocol/TapeTape/blob/main/spec/PROTOCOL.md)。这套代码和 TapeTape 自己的 Rust 实现做过双向核对，也用真实的 App 实测过；目前已有 4 个 bot 在线上运行。

### 现在的限制

- 只支持单聊文字，不支持图片、群聊、红包；
- 跟随 TapeTape 协议「版本 1」，App 升级协议后 SDK 会跟着更新；
- 依赖 `@taperelay/client` 的测试版本。

---

## 开发

```bash
npm install
npm test     # 离线自测，不联网
```

欢迎提 issue 和 PR。

这是个人开源项目，不是 TapeTape 官方出品。

## 协议

[MIT](LICENSE) © 2026 spongemochi
