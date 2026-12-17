#!/usr/bin/env node
// npm create tapetape-bot my-bot：生成一个能直接跑的 TapeTape bot 项目。
// Scaffold a ready-to-run TapeTape bot project.
//
//   npm create tapetape-bot my-bot
//   npm create tapetape-bot my-bot -- --name "查价小助手"
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname, basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const flag = (k) => { const i = args.indexOf(k); return i >= 0 ? args.splice(i, 2)[1] : undefined; };
const name = flag('--name');
const dir = args.find((a) => !a.startsWith('-')) || 'my-tapetape-bot';
const target = resolve(dir);
const slug = basename(target).toLowerCase().replace(/[^a-z0-9-_.]/g, '-').replace(/^[-.]+/, '') || 'my-tapetape-bot';

if (existsSync(target) && readdirSync(target).length) {
  console.error(`✗ ${dir} 已经存在而且不是空的，换个名字吧 / ${dir} exists and is not empty`);
  process.exit(1);
}

// npm 发布时会去掉 .gitignore，所以模板里存成 gitignore，生成时再改回来
// npm strips dotfiles like .gitignore on publish, so the template stores them without the dot
const RENAME = { gitignore: '.gitignore', dockerignore: '.dockerignore', 'env.example': '.env.example' };
const TEMPLATE = join(dirname(fileURLToPath(import.meta.url)), 'template');
const fill = (s) => s.replaceAll('{{NAME}}', name || '我的 bot').replaceAll('{{SLUG}}', slug);

(function copy(from, to) {
  mkdirSync(to, { recursive: true });
  for (const f of readdirSync(from)) {
    const src = join(from, f), dst = join(to, RENAME[f] || f);
    if (statSync(src).isDirectory()) copy(src, dst);
    else writeFileSync(dst, fill(readFileSync(src, 'utf8')));
  }
})(TEMPLATE, target);

console.log(`
✓ 已创建 ${dir}

接下来 / next:
  cd ${dir}
  npm install
  cp .env.example .env     填上你的 TapeTape 地址 / add your TapeTape address
  npm start                会打印邀请链接，在 TapeTape 里打开就能加好友 / prints the invite link

一直在线 / keep it online:  npm run pm2   （或者用 Dockerfile 部署到服务器）
上架到商城 / list it:        https://github.com/spongemochi/tapetape-bot-sdk/blob/main/SUBMIT.md
`);
