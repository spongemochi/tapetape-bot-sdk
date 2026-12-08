// 收件箱：拉取没读的消息、标已读（节点随即删除）。和 TapeTape App 的 transport.rs 用同样的接口。
// Inbox: pull unread notices and mark them read (the node then deletes them), as TapeTape's transport.rs does.
import { signedHeaders, serverUrl, nodeOf, openSelfNotice } from '@taperelay/client';
import { nowSec } from './identity.mjs';

async function call(auth, method, path, { query = '', json } = {}) {
  const server = nodeOf(auth.account);
  const body = json === undefined ? undefined : new TextEncoder().encode(JSON.stringify(json));
  const headers = await signedHeaders(auth, { server, method, path, query, body, now: nowSec() });
  if (body) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${serverUrl(server)}${path}${query ? `?${query}` : ''}`, { method, headers, body });
  const text = await res.text();
  return { status: res.status, text };
}

/** 标已读，每次最多 100 条。Mark notices read, 100 per request. */
export async function markRead(auth, ids) {
  const path = `/v1/inbox/${auth.account}/read`;
  for (let i = 0; i < ids.length; i += 100) {
    const r = await call(auth, 'POST', path, { json: { ids: ids.slice(i, i + 100) } });
    if (r.status !== 200 && r.status !== 204) throw new Error(`mark read HTTP ${r.status} ${r.text}`);
  }
}

/** 把没读的消息一页页拉下来、打开，逐条交给 onNotice。Pull unread pages, open each, hand to onNotice. */
export async function pullUnread(id, onNotice) {
  const path = `/v1/inbox/${id.account}`;
  let cursor = null, count = 0;
  for (;;) {
    const query = cursor ? `cursor=${encodeURIComponent(cursor)}&limit=100` : 'limit=100';
    const r = await call(id.auth, 'GET', path, { query });
    if (r.status !== 200) throw new Error(`inbox HTTP ${r.status} ${r.text}`);
    const page = JSON.parse(r.text);
    for (const item of page.items ?? []) {
      if (item.read === true) continue;
      const v = openSelfNotice(item, id.keyPair, { me: id.account });
      await onNotice(v.ok ? { ...v, id: item.id ?? v.id } : null, item);
      count++;
    }
    if (!page.next) return count;
    cursor = page.next;
  }
}
