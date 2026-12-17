// 指令解析和分发：纯函数，方便离线测试。
// Command parsing and dispatch, kept pure so it can be tested offline.

/** '/price BTC' → { command: 'price', args: 'BTC' }；不是指令返回 null */
export function parseCommand(text) {
  const m = String(text ?? '').trim().match(/^\/([A-Za-z0-9_]+)(?:@\S+)?(?:\s+([\s\S]*))?$/);
  return m ? { command: m[1].toLowerCase(), args: (m[2] ?? '').trim() } : null;
}

/** /help 的内容 / the generated /help text */
export function helpText({ name, bio, commands }) {
  return [
    `${name}${bio ? ` · ${bio}` : ''}`,
    '',
    ...[...commands.entries()].map(([c, { desc }]) => `/${c}${desc ? `  ${desc}` : ''}`),
    '/about  关于这个 bot',
  ].join('\n');
}

/** /about 的内容 / the generated /about text */
export function aboutText({ name, bio, author, source, version }) {
  return [
    name + (bio ? `\n${bio}` : ''),
    '',
    author ? `作者 / author: ${author}` : null,
    source ? `源码 / source: ${source}` : null,
    `tapetape-bot SDK ${version}`,
  ].filter((x) => x !== null).join('\n');
}

/**
 * 决定一条消息交给谁 / decide who handles a message
 *   1. 注册过的指令 → 它的处理函数
 *   2. 内置 /ping、/about；注册了指令时还有 /help
 *   3. onText
 *   4. 都没有、但注册过指令 → 回 /help
 */
export async function dispatch(msg, { commands, textHandler, help, about }) {
  const p = parseCommand(msg.text);
  msg.command = p?.command ?? null;
  msg.args = p?.args ?? '';
  if (msg.command && commands.has(msg.command)) return commands.get(msg.command).fn(msg, msg.args);
  if (msg.command === 'ping') return msg.reply('pong');
  if (msg.command === 'about') return msg.reply(about());
  if (msg.command === 'help' && commands.size) return msg.reply(help());
  if (textHandler) return textHandler(msg);
  if (commands.size) return msg.reply(help());
}
