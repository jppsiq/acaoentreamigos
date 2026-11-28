// Banco simulado (somente para testes locais). Imita o subconjunto da API
// modular do Firestore usado pelo site, guardando tudo no localStorage para
// que abas diferentes (duas "administradoras") compartilhem os dados.
const KEY = 'fakedb_v1';
const LAT = 120; // latência simulada (ms), para abrir janela de corrida

function load() { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } }
function save(db) { localStorage.setItem(KEY, JSON.stringify(db)); notify(); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clone = (o) => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));

const subs = new Set();
function notify() { for (const s of [...subs]) s.check(); }
window.addEventListener('storage', (e) => { if (e.key === KEY) notify(); });

export function getFirestore() { return { fake: true }; }

let autoN = 0;
function autoId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8) + (autoN++); }

export function doc(a, ...segs) {
  if (a && a.type === 'collection') {
    const id = segs[0] || autoId();
    return { type: 'doc', path: a.path + '/' + id, id };
  }
  const path = segs.join('/');
  return { type: 'doc', path, id: path.split('/').pop() };
}
export function collection(_db, ...segs) { return { type: 'collection', path: segs.join('/') }; }
export function orderBy(field, dir = 'asc') { return { kind: 'orderBy', field, dir }; }
export function limit(n) { return { kind: 'limit', n }; }
export function where(field, op, value) { return { kind: 'where', field, op, value }; }
export function query(col, ...cons) { return { type: 'query', path: col.path, cons }; }

function docSnap(ref, data) {
  return { id: ref.id, ref, metadata: { hasPendingWrites: false, fromCache: false }, exists: () => data !== undefined, data: () => clone(data) };
}
function runQuery(db, q) {
  const prefix = q.path + '/';
  let rows = Object.keys(db)
    .filter((p) => p.startsWith(prefix) && !p.slice(prefix.length).includes('/'))
    .map((p) => ({ path: p, id: p.slice(prefix.length), data: db[p] }));
  for (const c of q.cons || []) {
    if (c.kind === 'where' && c.op === '==') rows = rows.filter((r) => r.data[c.field] === c.value);
    if (c.kind === 'orderBy') rows.sort((x, y) => {
      const a = x.data[c.field], b = y.data[c.field];
      const r = a < b ? -1 : a > b ? 1 : 0; return c.dir === 'desc' ? -r : r;
    });
    if (c.kind === 'limit') rows = rows.slice(0, c.n);
  }
  const docs = rows.map((r) => docSnap({ type: 'doc', path: r.path, id: r.id }, r.data));
  return { docs, size: docs.length, empty: docs.length === 0, forEach: (f) => docs.forEach(f) };
}

export function onSnapshot(ref, a, b, c) {
  const next = typeof a === 'function' ? a : b;
  let last = null;
  const sub = {
    check() {
      const db = load();
      let snap, sig;
      if (ref.type === 'doc') { sig = JSON.stringify(db[ref.path] ?? null); snap = docSnap(ref, db[ref.path]); }
      else { const q = ref.type === 'collection' ? { path: ref.path, cons: [] } : ref; snap = runQuery(db, q); sig = JSON.stringify(snap.docs.map((d) => [d.id, d.data()])); }
      if (sig !== last) { last = sig; setTimeout(() => next(snap), 30); }
    },
  };
  subs.add(sub);
  setTimeout(() => sub.check(), LAT);
  return () => subs.delete(sub);
}

export async function getDoc(ref) { await sleep(LAT); return docSnap(ref, load()[ref.path]); }
export async function getDocs(q) { await sleep(LAT); const qq = q.type === 'collection' ? { path: q.path, cons: [] } : q; return runQuery(load(), qq); }
export async function setDoc(ref, data, opts) { await sleep(LAT); const db = load(); db[ref.path] = opts && opts.merge ? { ...(db[ref.path] || {}), ...clone(data) } : clone(data); save(db); }
export async function updateDoc(ref, data) { await sleep(LAT); const db = load(); if (!db[ref.path]) throw new Error('not-found'); db[ref.path] = { ...db[ref.path], ...clone(data) }; save(db); }
export async function deleteDoc(ref) { await sleep(LAT); const db = load(); delete db[ref.path]; save(db); }

export function writeBatch() {
  const ops = [];
  return {
    set(ref, data, opts) { ops.push(['set', ref, data, opts]); return this; },
    update(ref, data) { ops.push(['update', ref, data]); return this; },
    delete(ref) { ops.push(['delete', ref]); return this; },
    async commit() { await sleep(LAT); const db = load(); apply(db, ops); save(db); },
  };
}
function apply(db, ops) {
  for (const [op, ref, data, opts] of ops) {
    if (op === 'set') db[ref.path] = opts && opts.merge ? { ...(db[ref.path] || {}), ...clone(data) } : clone(data);
    else if (op === 'update') { if (!db[ref.path]) throw new Error('not-found: ' + ref.path); db[ref.path] = { ...db[ref.path], ...clone(data) }; }
    else if (op === 'delete') delete db[ref.path];
  }
}

// Transação otimista: relê no commit e repete se algo lido mudou.
export async function runTransaction(_db, fn) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const reads = new Map();
    const ops = [];
    const tx = {
      async get(ref) { await sleep(LAT / 2); const v = load()[ref.path]; reads.set(ref.path, JSON.stringify(v ?? null)); return docSnap(ref, v); },
      set(ref, data, opts) { ops.push(['set', ref, data, opts]); return tx; },
      update(ref, data) { ops.push(['update', ref, data]); return tx; },
      delete(ref) { ops.push(['delete', ref]); return tx; },
    };
    const result = await fn(tx);
    await sleep(LAT);
    const db = load();
    let stale = false;
    for (const [p, sig] of reads) if (JSON.stringify(db[p] ?? null) !== sig) stale = true;
    if (stale) { window.__fakeRetries = (window.__fakeRetries || 0) + 1; continue; }
    apply(db, ops); save(db);
    return result;
  }
  throw Object.assign(new Error('aborted'), { code: 'aborted' });
}
