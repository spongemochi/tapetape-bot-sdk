#!/usr/bin/env node
// 回声 bot：在 TapeTape 里加它为好友，你发什么它回什么。用来确认 bot 和 App 能互通。
// Echo bot: add it as a friend in TapeTape and it repeats what you say. Proves the bot and the app interoperate.
//
//   npm run example     # 打印邀请链接，一直在线 / prints the invite link and stays online
import { fileURLToPath } from 'node:url';
import { createBot } from '../src/index.mjs';

const bot = await createBot({
  name: process.env.BOT_NAME || '回声示例',
  dataDir: process.env.DATA_DIR || '.data/echo',
  bio: '你发什么我回什么 · I echo what you send',
  avatar: process.env.BOT_AVATAR || fileURLToPath(new URL('./assets/echo.png', import.meta.url)),
});

bot.onFriend(async (to) => {
  await bot.sendText(to, [
    '你好！我是回声示例 bot 👋',
    '你发什么我就回什么。发 /help 看看我会什么。',
    '',
    '提醒：任何 bot 都不会向你要助记词或私钥，有人要就是骗局。',
  ].join('\n'));
});

bot.onText(async (msg) => {
  const t = msg.text.trim();
  if (t === '/help') return msg.reply('/ping  看我在不在\n/me    看你的钱包地址\n其他任何文字：原样回给你');
  if (t === '/ping') return msg.reply('pong 🏓');
  if (t === '/me') return msg.reply(`你的 TapeTape 钱包地址是：\n${msg.wallet}\n（bot 只能看到地址，碰不到你的钱）`);
  return msg.reply(`你说：${t}`);
});

console.log(`\n邀请链接 / invite link（在 TapeTape 里打开它来加好友）:\n${bot.inviteLink}\n`);
await bot.start();
