// A chat is a tree of messages, laid out as threads.
//
//   nodes:   { id, parent, thread, role, content, text, ... }
//   threads: { id, anchor, collapsed, label }
//
// `parent` is what a message answers, so following it upwards gives exactly
// the context Claude sees. `thread` is only where the message is drawn: null
// for the main line, or a side thread that hangs off its `anchor` message.
// Messages are only ever added below others, so no branch can change another.
const create = id => ({ id, title: '', updated: Date.now(), nodes: {}, threads: {}, order: [] });

// Drawing asks for the messages of a thread and the threads of a message over
// and over, so both are looked up once and kept until the chat changes.
const indexes = new WeakMap();
const index = chat => {
  let found = indexes.get(chat);
  if (!found) {
    found = { messages: new Map(), threads: new Map() };
    const put = (map, key, value) => (map.has(key) ? map.get(key).push(value) : map.set(key, [value]));
    for (const id of chat.order) put(found.messages, chat.nodes[id].thread || null, id);
    for (const t of Object.values(chat.threads)) put(found.threads, t.anchor, t);
    indexes.set(chat, found);
  }
  return found;
};

const inThread = (chat, thread) => index(chat).messages.get(thread || null) || [];

const last = (chat, thread) => {
  for (let i = chat.order.length - 1; i >= 0; i--) {
    if (chat.nodes[chat.order[i]].thread == thread) return chat.nodes[chat.order[i]];
  }
  return thread ? chat.nodes[chat.threads[thread].start] || null : null;
};

const add = (chat, node) => {
  if (node.parent && !chat.nodes[node.parent]) throw new Error('Unknown parent message');
  if (node.thread && !chat.threads[node.thread]) throw new Error('Unknown thread');
  chat.nodes[node.id] = node;
  chat.order.push(node.id);
  indexes.delete(chat);
  chat.updated = Date.now();
  return node;
};

// `start` is the message the new thread continues from. It is the anchor for a
// reply, and the message before it when a question is asked differently.
const branch = (chat, id, anchor, { start = anchor, label = '' } = {}) => {
  chat.threads[id] = { id, anchor, start, label, collapsed: false };
  indexes.delete(chat);
  return chat.threads[id];
};

const threadsAt = (chat, anchor) => index(chat).threads.get(anchor) || [];

const path = (chat, id) => {
  const nodes = [];
  for (let node = chat.nodes[id]; node; node = chat.nodes[node.parent]) nodes.push(node);
  return nodes.reverse();
};

const depth = (chat, thread) => {
  let n = 0;
  for (let t = chat.threads[thread]; t; t = chat.threads[chat.nodes[t.anchor].thread]) n++;
  return n;
};

// Every message in a thread, including the threads hanging off it.
const count = (chat, thread) =>
  inThread(chat, thread).reduce(
    (sum, id) => sum + 1 + threadsAt(chat, id).reduce((n, t) => n + count(chat, t.id), 0),
    0
  );

const remove = (chat, thread) => {
  const ids = inThread(chat, thread);
  for (const t of ids.flatMap(id => threadsAt(chat, id))) remove(chat, t.id);
  const gone = new Set(ids);
  chat.order = chat.order.filter(id => !gone.has(id));
  for (const id of ids) delete chat.nodes[id];
  delete chat.threads[thread];
  indexes.delete(chat);
};

// What to send for the answer below `id`. Unfinished answers have no content
// and are left out together with the question nobody answered.
const messages = (chat, id) => {
  const result = [];
  for (const node of path(chat, id)) {
    if (node.role == 'assistant' && !(node.content && node.content.length)) {
      if (result.length && result[result.length - 1].role == 'user' && node.id != id) result.pop();
      continue;
    }
    result.push({ role: node.role, content: node.content });
  }
  return result;
};

module.exports = { create, add, branch, last, inThread, threadsAt, path, depth, count, remove, messages };
