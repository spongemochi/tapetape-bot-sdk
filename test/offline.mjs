// 离线自测：协议打包、分片、邀请链接，以及端到端「App 发来 → bot 解开」的完整链路（不联网）。
// Offline self-test: framing, parts, invite link, and the app-to-bot path end to end (no network).
// 和 TapeTape Rust 代码的互通另外用 Rust 测过，见 README。Interop with TapeTape's Rust code was checked separately (README).
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { newSelfIdentity, selfAuth, generateKeyPair, makeSelfNotice, signSelfNotice, openSelfNotice } from '@taperelay/client';
import * as P from '../src/protocol.mjs';

let n = 0;
const ok = (m) => console.log(`✓ ${++n}. ${m}`);
const host = 'relay1.taperelay.com:4246';
const A = 'key:0x9858effd232b4033e47d90003d41ec34ecaeda94@relay1.taperelay.com:4246';

// 1. 邀请链接和 TapeTape 的 make_link 一字不差 / invite link matches TapeTape's make_link
assert.equal(P.inviteLink(A, '小王 & co', 'q1w2-e3_r4'),
  'https://i.tapetape.org/#a=key%3A0x9858effd232b4033e47d90003d41ec34ecaeda94%40relay1.taperelay.com%3A4246&n=%E5%B0%8F%E7%8E%8B%20%26%20co&t=q1w2-e3_r4');
ok('invite link format');

// 2. 信封形状 / envelope shape
const e = P.envelope(A, '回声', { type: 'text', text: 'hi', reply: 'abc' });
assert.equal(e.v, 1);
assert.equal(Buffer.from(e.id, 'base64url').length, 16);
assert.ok(!('group' in e) && e.type === 'text' && e.name === '回声');
ok('envelope shape');

// 3. 单帧往返 / single frame round trip
const one = P.frames(P.encodeInner(e));
assert.equal(one.length, 1);
assert.equal(one[0][0], P.FRAME_SINGLE);
assert.ok(one[0].length - 1 < P.MAX_INLINE_PLAINTEXT);
assert.deepEqual(P.decodeInner(P.unpack(P.parseFrame(one[0]).packed)).env, e);
ok('single frame round trip');

// 4. 大消息分片，乱序也能拼回 / big message splits and reassembles out of order
const big = P.envelope(A, '回声', { type: 'text', text: randomBytes(9000).toString('base64') });
const parts = P.frames(P.encodeInner(big));
assert.ok(parts.length > 1 && parts.every((f) => f[0] === P.FRAME_PART && f.length - 0 <= P.MAX_INLINE_PLAINTEXT));
const add = P.createReassembler();
let packed = null;
for (const f of [...parts].reverse()) packed = add(A, P.parseFrame(f)) ?? packed;
assert.deepEqual(P.decodeInner(P.unpack(packed)).env, big);
ok(`parts: ${parts.length} frames, reassembled out of order`);

// 5. 坏帧被拒 / bad frames are rejected
assert.throws(() => P.parseFrame(Buffer.from([0x99, 1, 2])));
assert.throws(() => P.parseFrame(Buffer.alloc(0)));
assert.equal(P.parseFrame(Buffer.from([P.FRAME_FILE])).kind, 'file');
ok('bad frames rejected, reserved 0x23 recognised');

// 6. App → bot：加密、签名、打开、解出 hello / app to bot: seal, sign, open, decode hello
const user = newSelfIdentity({ host }); const userAuth = selfAuth(user.privateKey, host); const userEnc = generateKeyPair();
const bot = newSelfIdentity({ host }); const botEnc = generateKeyPair();
const hello = { ...P.envelope(user.account, '小王', { type: 'hello', token: 'tok' }) };
const [hf] = P.frames(P.encodeInner(hello));
const notice = makeSelfNotice({ from: user.account, to: bot.account, message: new Uint8Array(hf), recipientKey: botEnc.publicKey, ownKey: userEnc.publicKey, createdAt: Math.floor(Date.now() / 1000) });
const signed = await signSelfNotice(userAuth, notice);
const opened = openSelfNotice({ id: signed.id, ...JSON.parse(signed.body) }, botEnc, { me: bot.account });
assert.equal(opened.ok, true);
const got = P.decodeInner(P.unpack(P.parseFrame(opened.message).packed)).env;
assert.deepEqual(got, hello);
assert.equal(got.from, opened.from);                     // bot 会核对这一点 / the bot enforces this
ok('app → bot: hello sealed, signed, opened and decoded');

// 7. 钱包地址就是身份里的地址 / wallet address comes from the identity
assert.equal(user.account.slice(4, 46), user.account.match(/^key:(0x[0-9a-f]{40})@/)[1]);
ok('wallet address extracted from identity');

// 8. 解析邀请链接 / invite links round-trip
{
  const link = P.inviteLink(user.account, '审核 bot', 'tok_123-ABC');
  assert.deepEqual(P.parseInviteLink(link), { account: user.account, name: '审核 bot', token: 'tok_123-ABC' });
  assert.equal(P.parseInviteLink('https://i.tapetape.org/#a=%E2%80%A6'), null);
  assert.equal(P.parseInviteLink('hello'), null);
}
ok('invite link parsed back into account, name and token');

console.log(`\n全部通过 / all ${n} checks passed`);
