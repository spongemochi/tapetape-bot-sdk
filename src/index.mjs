// tapetape-bot：给 TapeTape 加密聊天 App 写 bot。
// tapetape-bot: write bots for the TapeTape encrypted messenger.
export { createBot } from './bot.mjs';
export { inviteLink, parseInviteLink, envelope, encodeInner, decodeInner, frames, parseFrame, pack, unpack, createReassembler, MAX_INLINE_PLAINTEXT } from './protocol.mjs';
export { loadOrCreateIdentity, normalizeAddress, DEFAULT_HOST } from './identity.mjs';
export { SDK_VERSION } from './version.mjs';
export { parseCommand } from './commands.mjs';
