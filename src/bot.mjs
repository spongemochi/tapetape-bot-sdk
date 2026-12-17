// TapeTape bot 基础库：身份、邀请链接、加好友握手、收发文字消息。
// TapeTape bot core: identity, invite link, friend handshake, sending and receiving text.
//
//   加别人为好友 / add someone by their invite link:
//   await bot.addFriend('https://i.tapetape.org/#a=…&n=…&t=…');
//
//   const bot = await createBot({ name: '回声', dataDir: '.data' });
//   bot.onText(async (msg) => msg.reply(`你说：${msg.text}`));
//   console.log(bot.inviteLink);
//   bot.start();
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, extname } from 'node:path';
import { createHash } from 'node:crypto';
import {
  fetchSelfKey, makeSelfNotice, signSelfNotice, submitSelfNotice,
  updateSenders, subscribeNotices,
} from '@taperelay/client';
import { loadOrCreateIdentity, ensurePublishedKey, nowSec } from './identity.mjs';
import { pullUnread, markRead } from './inbox.mjs';
import { SDK_VERSION } from './version.mjs';
import { dispatch, helpText, aboutText } from './commands.mjs';
import { envelope, encodeInner, frames, parseFrame, unpack, decodeInner, createReassembler, inviteLink, parseInviteLink, newId } from './protocol.mjs';

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

export async function createBot({ name, dataDir = '.data', host, bio, avatar, author, source } = {}) {
  if (!name) throw new Error('bot 需要一个昵称 / name is required');
  mkdirSync(dataDir, { recursive: true });
  const id = loadOrCreateIdentity(join(dataDir, 'identity.json'), host ? { host } : undefined);
  await ensurePublishedKey(id);

  // 邀请 token 和好友名单存在本地 / invite token and contacts persist locally
  const stateFile = join(dataDir, 'bot-state.json');
  const state = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')) : { token: newId(), contacts: {} };
  const save = () => writeFileSync(stateFile, JSON.stringify(state, null, 2) + '\n', { mode: 0o600 });
  save();

  // 头像：PNG / JPG / WebP，建议 256×256、100KB 以内 / avatar: PNG, JPG or WebP, ideally 256×256 and under 100KB
  const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
  let avatarBytes = null, avatarMime = null;
  if (avatar && existsSync(avatar)) {
    avatarMime = MIME[extname(avatar).toLowerCase()];
    if (!avatarMime) throw new Error(`头像只支持 png / jpg / webp：${avatar}`);
    avatarBytes = readFileSync(avatar);
    if (avatarBytes.length > 200_000) throw new Error(`头像太大（${avatarBytes.length} 字节），请压到 200KB 以内`);
  } else if (avatar) {
    console.log(`⚠ 找不到头像文件 / avatar not found: ${avatar}`);
  }
  const profileHash = createHash('sha256').update(String(bio ?? '')).update(avatarBytes ?? Buffer.alloc(0)).digest('hex').slice(0, 16);
  const sendProfile = (to) => {
    const body = { type: 'profile' };
    if (bio) body.bio = bio;
    if (avatarBytes) body.avatar = avatarMime;
    return sendEnvelope(to, body, undefined, avatarBytes ?? undefined);
  };

  const keys = new Map();
  const keyOf = async (account) => {
    const hit = keys.get(account);
    if (hit && hit.at > Date.now() - 600_000) return hit.key;
    const { key } = await fetchSelfKey(fetch, account);
    keys.set(account, { key, at: Date.now() });
    return key;
  };

  /** 给一个用户发一个信封（自动分片）。Send one envelope to one user, split into frames if needed. */
  async function sendEnvelope(to, body, opts, blob) {
    const env = envelope(id.account, name, body, opts);
    const recipientKey = await keyOf(to);
    for (const frame of frames(encodeInner(env, blob))) {
      const notice = makeSelfNotice({ from: id.account, to, message: new Uint8Array(frame), recipientKey, ownKey: id.keyPair.publicKey, createdAt: nowSec() });
      await submitSelfNotice(fetch, id.auth, await signSelfNotice(id.auth, notice), { now: nowSec() });
    }
    return env.id;
  }

  const sendText = (to, text, { reply } = {}) => sendEnvelope(to, reply ? { type: 'text', text, reply } : { type: 'text', text });

  let textHandler = null;
  // 指令：bot.command('/price', '查价格', fn)。注册了指令，/help 会自动生成。
  // Commands: bot.command('/price', 'show prices', fn). Once any is registered, /help is generated for you.
  const commands = new Map();                                          // 'price' → { desc, fn }
  const help = () => helpText({ name, bio, commands });
  const about = () => aboutText({ name, bio, author, source, version: SDK_VERSION });
  const waiting = new Map();                                           // 等对方确认加好友 / pending hello_ok, by account
  const seen = new Set();
  const reassemble = createReassembler();

  async function allow(account, displayName) {
    await updateSenders(fetch, id.auth, { allow: [account], now: nowSec() });
    state.contacts[account] = { name: displayName ?? state.contacts[account]?.name ?? '', since: state.contacts[account]?.since ?? Date.now() };
    save();
  }

  async function handle(n) {
    let packed;
    const f = parseFrame(n.message);
    if (f.kind === 'single') packed = f.packed;
    else if (f.kind === 'part') { packed = reassemble(n.from, f); if (!packed) return; }
    else return;                                                       // 0x23 保留帧 / reserved
    const { env } = decodeInner(unpack(packed));
    if (env.from !== n.from) throw new Error(`envelope from ${env.from} does not match sender ${n.from}`);
    const dedupe = `${env.from}/${env.id}`;
    if (seen.has(dedupe)) return;
    seen.add(dedupe);
    if (seen.size > 5000) seen.delete(seen.values().next().value);

    switch (env.type) {
      case 'hello': {                                                  // 有人用邀请链接加我 / someone used our invite link
        if (env.group) { log(`忽略入群邀请 / ignoring group invite from ${env.from}`); return; }
        if (env.token !== state.token) { log(`token 不对，忽略 / bad token from ${env.from}`); return; }
        await allow(env.from, env.name);
        await sendEnvelope(env.from, { type: 'hello_ok' });
        await sendProfile(env.from);
        log(`✓ 新好友 / new friend: ${env.name || ''} ${env.from}`);
        await welcome?.(env.from);
        return;
      }
      case 'hello_ok': {                                               // 对方同意了我们的好友请求 / our friend request was accepted
        if (!state.contacts[env.from]) return;
        if (env.name) state.contacts[env.from].name = env.name;
        state.contacts[env.from].confirmed = Date.now(); save();
        waiting.get(env.from)?.(true); waiting.delete(env.from);
        log(`✓ 对方已确认好友 / friend confirmed: ${env.name || ''} ${env.from}`);
        return;
      }
      case 'text': {
        if (env.group) return;                                         // 第一版只做单聊 / 1:1 only for now
        if (!state.contacts[env.from]) { log(`非好友消息，忽略 / not a friend: ${env.from}`); return; }
        if (env.name && state.contacts[env.from].name !== env.name) { state.contacts[env.from].name = env.name; save(); }
        const msg = {
          from: env.from, name: env.name ?? '', text: String(env.text ?? ''), id: env.id, at: new Date(env.ts),
          wallet: env.from.slice(4, 46),                               // key:0x… 里的地址就是对方的钱包 / the identity address is their wallet
          reply: (text) => sendText(env.from, text, { reply: env.id }),
        };
        await sendEnvelope(env.from, { type: 'read', targets: [env.id] }).catch(() => {});
        // 指令、内置的 /ping /about /help、onText，顺序见 commands.mjs / routing order is in commands.mjs
        await dispatch(msg, { commands, textHandler, help, about });
        return;
      }
      default:
        return;                                                        // 其他类型先忽略 / other types ignored for now
    }
  }

  let welcome = null;
  return {
    account: id.account,
    name,
    inviteLink: inviteLink(id.account, name, state.token),
    contacts: () => ({ ...state.contacts }),
    onText(fn) { textHandler = fn; },
    /**
     * 注册一个指令 / register a command
     *   bot.command('/price', '查价格：/price BTC', (msg, args) => msg.reply(...))
     *   第二个参数（说明）可以省略 / the description may be omitted
     */
    command(cmd, desc, fn) {
      if (typeof desc === 'function') { fn = desc; desc = ''; }
      const key = String(cmd).replace(/^\//, '').toLowerCase();
      if (!/^[a-z0-9_]+$/.test(key)) throw new Error(`指令只能用字母、数字和下划线 / invalid command: ${cmd}`);
      commands.set(key, { desc: desc || '', fn });
      return this;
    },
    help: () => help(),
    onFriend(fn) { welcome = fn; },
    sendText,
    /**
     * 用邀请链接加别人为好友（也可以加别的 bot）。返回对方的账号。
     * Add someone (or another bot) by invite link. Resolves to their account.
     *   wait：等对方确认的毫秒数，0 表示不等（默认）；没等到不报错，返回值里 confirmed 为 false
     *   要等确认，先调用 bot.start()，收到的确认才会被处理
     */
    async addFriend(link, { wait = 0 } = {}) {
      const inv = parseInviteLink(link);
      if (!inv) throw new Error('不是有效的 TapeTape 邀请链接 / not a TapeTape invite link');
      if (inv.account === id.account) throw new Error('不能加自己 / cannot add yourself');
      await allow(inv.account, inv.name);                              // 先放行，对方的回复才收得到 / allow first so replies get through
      const confirmed = wait > 0
        ? new Promise((r) => { waiting.set(inv.account, r); setTimeout(() => { if (waiting.get(inv.account) === r) waiting.delete(inv.account); r(false); }, wait); })
        : Promise.resolve(Boolean(state.contacts[inv.account]?.confirmed));
      await sendEnvelope(inv.account, { type: 'hello', token: inv.token });
      return { account: inv.account, name: inv.name, confirmed: await confirmed };
    },
    resetInvite() { state.token = newId(); save(); return inviteLink(id.account, name, state.token); },
    async start() {
      log(`🤖 ${name} 上线 / online: ${id.account}`);
      // 头像或简介变了，就发给所有老好友 / push a changed avatar or bio to existing friends
      if (state.profileHash !== profileHash) {
        const friends = Object.keys(state.contacts);
        for (const to of friends) await sendProfile(to).catch((e) => log(`⚠ 资料发送失败 / profile to ${to}: ${e.message}`));
        state.profileHash = profileHash; save();
        if (friends.length) log(`🖼 已把新资料发给 ${friends.length} 个好友 / profile pushed to ${friends.length} friend(s)`);
      }
      // 逐条按顺序处理，处理完攒一批标已读 / process in order, then mark read in batches
      let chain = Promise.resolve();
      const done = [];
      let flushTimer = null;
      const flush = () => {
        flushTimer = null;
        const ids = done.splice(0);
        if (ids.length) markRead(id.auth, ids).catch((e) => log(`⚠ 标已读失败 / mark read failed: ${e.message}`));
      };
      const enqueue = (n, noticeId) => {
        chain = chain.then(async () => {
          if (n) await handle(n).catch((e) => log(`⚠ 处理消息出错 / failed on ${noticeId}: ${e.message}`));
          if (noticeId) done.push(noticeId);
          if (!flushTimer) flushTimer = setTimeout(flush, 500);
        });
        return chain;
      };
      const backlog = await pullUnread(id, (n, item) => enqueue(n, item.id));
      if (backlog) log(`📥 处理了 ${backlog} 条离线消息 / processed ${backlog} queued notice(s)`);
      return subscribeNotices(fetch, id.auth, {
        keyPair: id.keyPair,
        now: nowSec,
        onNotice: (n) => { enqueue(n, n.id); },
        onError: (e) => log(`⚠ ${e.message ?? e}（自动重连 / reconnecting）`),
      });
    },
  };
}
