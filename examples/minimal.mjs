// 最小的 bot：十几行。/ The smallest bot.
import { createBot } from '../src/index.mjs';   // 装了包之后写 'tapetape-bot' / after `npm i tapetape-bot`, import from 'tapetape-bot'

const bot = await createBot({ name: '你好示例', dataDir: '.data/minimal' });

bot.onFriend((to) => bot.sendText(to, '你好！随便跟我说句话。'));
bot.onText((msg) => msg.reply(`收到：${msg.text}`));

console.log(bot.inviteLink);
await bot.start();
