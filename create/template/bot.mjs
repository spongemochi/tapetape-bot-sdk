// 你的 TapeTape bot。改这个文件就行。
// Your TapeTape bot. This is the file to edit.
//
//   npm start
import { createBot } from 'tapetape-bot';

const bot = await createBot({
  name: process.env.BOT_NAME || '{{NAME}}',   // 聊天列表里显示的名字 / name shown in the chat list
  dataDir: '.data',                           // bot 的身份（私钥）存在这里，不要提交、不要发给别人
  bio: '一句话介绍你的 bot',                    // 改成你自己的 / write your own
  author: process.env.AUTHOR,                 // 你的 TapeTape 地址，/about 里会显示 / your TapeTape address, shown by /about
  source: process.env.SOURCE,                 // 源码链接（可选）/ source link (optional)
});

// 有人加好友时打个招呼 / greet new friends
bot.onFriend((to) => bot.sendText(to, [
  `你好！我是「${bot.name}」👋 发 /help 看看我会什么。`,
  '提醒：任何 bot 都不会向你要助记词或私钥，有人要就是骗局。',
].join('\n')));

// 指令：/help 会根据这里自动生成，/ping 和 /about 是内置的
// Commands: /help is generated from these; /ping and /about are built in
bot.command('/hello', '打个招呼', (msg) => msg.reply(`你好，${msg.name || '朋友'}！`));
bot.command('/echo', '复读：/echo 你好', (msg, args) => msg.reply(args || '你想让我说什么？例子：/echo 你好'));
bot.command('/me', '看你的钱包地址', (msg) => msg.reply(`你的 TapeTape 钱包地址：\n${msg.wallet}\n（bot 只看得到地址，碰不到你的钱）`));

// 不是指令的消息 / messages that are not commands
bot.onText((msg) => msg.reply(`收到：${msg.text}\n发 /help 看看我会什么。`));

console.log(`\n邀请链接 / invite link（在 TapeTape 里打开它来加好友）:\n${bot.inviteLink}\n`);
await bot.start();
