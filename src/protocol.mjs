// TapeTape v2 消息协议（版本 1）在 Node.js 里的实现：信封、压缩、分帧。
// TapeTape v2 message protocol (version 1): envelopes, brotli packing and framing.
// 规格 / spec: https://github.com/TapeOutProtocol/TapeTape/blob/main/spec/PROTOCOL.md
// 对照实现 / reference: core/crates/tapetape-core/src/protocol.rs
import { brotliCompressSync, brotliDecompressSync, constants as Z } from 'node:zlib';
import { createHash, randomBytes } from 'node:crypto';

export const VERSION = 1;
export const FRAME_SINGLE = 0x21;
export const FRAME_PART = 0x22;
export const FRAME_FILE = 0x23;
export const PART_HEAD = 21;
export const MAX_PARTS = 128;
export const MAX_JSON = 128 << 10;
export const MAX_ATTACHMENT = 170 << 10;
const MAX_INNER = 4 + MAX_JSON + MAX_ATTACHMENT;
const FAST_ABOVE = 256 << 10;
// TapeRelay inline 密封消息的明文上限：4096 / 4 * 3 - 186 - 16
// Plaintext limit of a TapeRelay inline sealed message.
export const MAX_INLINE_PLAINTEXT = 4096 / 4 * 3 - (2 + 2 * 80 + 24) - 16;

const b64url = (buf) => Buffer.from(buf).toString('base64url');

/** 16 字节随机 ID，base64url 无填充。16 random bytes, base64url without padding. */
export const newId = () => b64url(randomBytes(16));

/** 做一个信封。body 至少带 type，例如 { type: 'text', text: 'hi' }。Build an envelope. */
export function envelope(from, name, body, { group, expires } = {}) {
  const env = { v: VERSION, id: newId(), ts: Date.now(), from };
  if (name) env.name = name;
  if (group) env.group = group;
  if (expires) env.expires = expires;
  return { ...env, ...body };
}

/** inner = u32 BE json 长度 ‖ JSON ‖ blob */
export function encodeInner(env, blob = new Uint8Array()) {
  const json = Buffer.from(JSON.stringify(env), 'utf8');
  if (json.length > MAX_JSON) throw Object.assign(new Error('envelope too large'), { code: 'too-large' });
  const head = Buffer.alloc(4);
  head.writeUInt32BE(json.length);
  return Buffer.concat([head, json, Buffer.from(blob)]);
}

export function decodeInner(inner) {
  if (inner.length < 4) throw new Error('short inner');
  const len = inner.readUInt32BE(0);
  if (len > MAX_JSON || 4 + len > inner.length) throw new Error(`bad json length ${len}`);
  if (inner.length - 4 - len > MAX_ATTACHMENT) throw new Error('attachment too large');
  const env = JSON.parse(inner.subarray(4, 4 + len).toString('utf8'));
  return { env, blob: inner.subarray(4 + len) };
}

export const pack = (inner) => brotliCompressSync(inner, {
  params: { [Z.BROTLI_PARAM_QUALITY]: inner.length > FAST_ABOVE ? 5 : 11, [Z.BROTLI_PARAM_SIZE_HINT]: inner.length },
});

export function unpack(packed) {
  const inner = brotliDecompressSync(packed, { maxOutputLength: MAX_INNER + 1 });
  if (inner.length > MAX_INNER) throw new Error('message too large');
  return inner;
}

/** 把 inner 打成一帧或多帧，每帧就是一条 TapeRelay 消息。Split inner into frames, one TapeRelay message each. */
export function frames(inner) {
  const packed = pack(inner);
  if (packed.length < MAX_INLINE_PLAINTEXT) return [Buffer.concat([Buffer.from([FRAME_SINGLE]), packed])];
  const room = MAX_INLINE_PLAINTEXT - PART_HEAD;
  const total = Math.ceil(packed.length / room);
  if (total > MAX_PARTS) throw Object.assign(new Error('message too large'), { code: 'too-large' });
  const msgId = createHash('sha256').update(inner).digest().subarray(0, 16);
  const out = [];
  for (let i = 0; i < total; i++) {
    const idx = Buffer.alloc(4);
    idx.writeUInt16BE(i, 0);
    idx.writeUInt16BE(total, 2);
    out.push(Buffer.concat([Buffer.from([FRAME_PART]), msgId, idx, packed.subarray(i * room, (i + 1) * room)]));
  }
  return out;
}

export function parseFrame(payload) {
  const p = Buffer.from(payload);
  if (!p.length) throw new Error('empty payload');
  const kind = p[0], rest = p.subarray(1);
  if (kind === FRAME_SINGLE) return { kind: 'single', packed: rest };
  if (kind === FRAME_FILE) return { kind: 'file' };
  if (kind === FRAME_PART) {
    if (rest.length < PART_HEAD) throw new Error('short part');
    const index = rest.readUInt16BE(16), total = rest.readUInt16BE(18);
    if (!(total > 0 && total <= MAX_PARTS && index < total)) throw new Error('bad part header');
    return { kind: 'part', msgId: rest.subarray(0, 16).toString('hex'), index, total, chunk: rest.subarray(20) };
  }
  throw new Error(`unknown frame 0x${kind.toString(16)}`);
}

/** 收分片：按 (发件人, msgId) 拼齐，24 小时收不齐丢弃。Reassemble parts per (sender, msgId); drop after 24 h. */
export function createReassembler({ ttlMs = 24 * 3600 * 1000 } = {}) {
  const pending = new Map();
  return function add(from, f) {
    const now = Date.now();
    for (const [k, v] of pending) if (now - v.at > ttlMs) pending.delete(k);
    const key = `${from}/${f.msgId}`;
    const slot = pending.get(key) ?? { at: now, total: f.total, chunks: new Map() };
    if (slot.total !== f.total) return null;
    slot.chunks.set(f.index, f.chunk);
    pending.set(key, slot);
    if (slot.chunks.size < slot.total) return null;
    pending.delete(key);
    return Buffer.concat([...Array(slot.total).keys()].map((i) => slot.chunks.get(i)));
  };
}

/** 邀请链接（和 App 里「我的二维码」同格式）。Invite link, same format as the app's own. */
/**
 * 解析邀请链接 / parse an invite link
 *   https://i.tapetape.org/#a=key%3A0x…&n=名字&t=token → { account, name, token }；不是邀请链接返回 null
 */
export function parseInviteLink(link) {
  const hash = String(link ?? '').trim().split('#')[1];
  if (!hash) return null;
  const q = new URLSearchParams(hash);
  const account = q.get('a'), token = q.get('t');
  if (!account || !token || !/^key:0x[0-9a-fA-F]{40}@/.test(account)) return null;
  return { account, name: q.get('n') ?? '', token };
}

export function inviteLink(account, name, token) {
  const enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `https://i.tapetape.org/#a=${enc(account)}&n=${enc(name)}&t=${enc(token)}`;
}
