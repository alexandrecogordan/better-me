// Saves on this device first, then keeps every device in step through the database.
const KEY = 'better-me:v1';
const ls = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } }, del(k) { try { localStorage.removeItem(k); } catch {} } };
export class Store {
  constructor() { this.m = new Map(); this.subs = new Set(); this.practice = null; this.last = ''; this.owner = ''; this.load(); addEventListener('storage', (e) => { if (e.key === KEY) { this.load(); this.tell('tab'); } }); }
  load() { try { const j = JSON.parse(ls.get(KEY) || '{}'); this.m = new Map(Object.entries(j.m || {})); this.last = j.last || ''; this.owner = j.owner || ''; } catch { this.m = new Map(); } }
  save() { this.ok = ls.set(KEY, JSON.stringify({ m: Object.fromEntries(this.m), last: this.last, owner: this.owner })); return this.ok; }
  tell(w) { this.subs.forEach((f) => f(w)); }
  // Practice: before the year starts, ticks go to a layer that is thrown away. Everything else is saved as usual.
  rec(k) { return this.practice?.get(k) || this.m.get(k); }
  get(k) { const r = this.rec(k); return r && r.v != null ? r.v : undefined; }
  all(p) { const o = []; for (const [k, r] of this.practice ? new Map([...this.m, ...this.practice]) : this.m) if (r.v != null && k.startsWith(p)) o.push([k, r.v]); return o; }
  set(k, v) { const play = this.practice && /^(d|jr|wk|mv):/.test(k), to = play ? this.practice : this.m, old = to.get(k), at = Math.max(Date.now(), (old?.at || 0) + 1); const r = { v: v === undefined ? null : v, at, s: 1 }; to.set(k, r); if (!play) { this.save(); this.push(); } this.tell('me'); }
  del(k) { this.set(k, null); }
  dirty() { let n = 0; for (const r of this.m.values()) if (r.s) n++; return n; }
  merge(rows) { let ch = false; for (const r of rows) { const o = this.m.get(r.key); if (!o || +r.at > o.at) { this.m.set(r.key, { v: r.value, at: +r.at }); ch = true; } else if (+r.at === o.at && o.s) { this.m.set(r.key, { v: o.v, at: o.at }); } if (r.saved_at > this.last) this.last = r.saved_at; } this.save(); if (ch) this.tell('sync'); return ch; }
  // ---------- database
  async connect(url, key) { if (!url || !key || !globalThis.supabase) return; this.c = globalThis.supabase.createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } }); this.c.auth.onAuthStateChange((_, s) => { setTimeout(() => this.auth(s), 0); }); const { data } = await this.c.auth.getSession(); await this.auth(data.session);
    addEventListener('online', () => this.sync()); document.addEventListener('visibilitychange', () => { if (!document.hidden) this.sync(); }); setInterval(() => { if (!document.hidden) this.sync(); }, 60000); }
  async auth(s) { const u = s?.user || null; if (u?.id === this.user?.id) return; if (u && this.owner && this.owner !== u.id) { this.m = new Map(); this.last = ''; } this.user = u; if (this.ch) { this.c.removeChannel(this.ch); this.ch = null; } if (u) { this.owner = u.id; this.save(); await this.sync(); this.ch = this.c.channel('items').on('postgres_changes', { event: '*', schema: 'public', table: 'items', filter: 'user_id=eq.' + u.id }, (p) => { if (p.new?.key) this.merge([{ ...p.new, saved_at: this.last }]); }).subscribe(); } this.tell('auth'); }
  push() { clearTimeout(this.pt); this.pt = setTimeout(() => this.sync(), 350); }
  async sync() { if (!this.user) return; if (this.busy) { this.again = true; return; } this.busy = true; this.err = ''; try {
      const out = [...this.m].filter(([, r]) => r.s).map(([key, r]) => ({ user_id: this.user.id, key, value: r.v, at: r.at })); for (let i = 0; i < out.length; i += 200) { const part = out.slice(i, i + 200); const { error } = await this.c.from('items').upsert(part, { onConflict: 'user_id,key' }); if (error) throw error; for (const p of part) { const r = this.m.get(p.key); if (r && r.at === p.at) delete r.s; } } this.save();
      let from = this.last ? new Date(new Date(this.last).getTime() - 60000).toISOString() : '1970-01-01T00:00:00Z', off = 0; for (;;) { const { data, error } = await this.c.from('items').select('key,value,at,saved_at').gte('saved_at', from).order('saved_at').order('key').range(off, off + 499); if (error) throw error; this.merge(data); if (data.length < 500) break; off += 500; } this.synced = Date.now(); await this.pics?.(); }
    catch (e) { this.err = e.message || 'Could not reach the database'; } this.busy = false; this.tell('state'); if (this.again) { this.again = false; this.push(); } }
  signIn(email, password) { return this.c.auth.signInWithPassword({ email, password }); }
  signUp(email, password) { return this.c.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } }); }
  async signOut() { let dev; try { dev = localStorage.getItem('bm-device'); } catch {} if (dev && this.get('push:' + dev)) this.del('push:' + dev); await this.sync(); if (this.dirty()) return { error: { message: this.err || 'Some changes are not saved yet' } }; const r = await this.c.auth.signOut(); if (r.error) return r; ls.del(KEY); this.m = new Map(); this.last = ''; this.owner = ''; await this.wipe?.(); this.tell('auth'); return r; }
}
// ---------- photos: kept on the device, copied to a private folder when signed in
export class Photos {
  constructor(store) { this.s = store; this.u = new Map(); store.pics = () => this.sync(); store.wipe = () => this.run('readwrite', (o) => o.clear()).catch(() => {}); }
  open() { return this.p ||= new Promise((ok, no) => { const r = indexedDB.open('better-me', 1); r.onupgradeneeded = () => r.result.createObjectStore('pics'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }).catch((e) => { this.p = null; throw e; }); }
  async run(mode, f) { const d = await this.open(); return new Promise((ok, no) => { const t = d.transaction('pics', mode), q = f(t.objectStore('pics')); t.oncomplete = () => ok(q.result); t.onerror = () => no(t.error); }); }
  async shrink(file) { const url = URL.createObjectURL(file); try { const i = new Image(); i.src = url; await i.decode(); const k = Math.min(1, 1280 / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); return await new Promise((ok, no) => c.toBlob((b) => b ? ok(b) : no(new Error('This picture could not be read')), 'image/jpeg', .82)); } finally { URL.revokeObjectURL(url); } }
  async add(blob, info) { const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7); await this.run('readwrite', (o) => o.put(blob, id)); this.s.set('pic:' + id, { ...info, up: false }); return id; }
  async url(id) { if (this.u.has(id)) return this.u.get(id); let b = await this.run('readonly', (o) => o.get(id)).catch(() => null); if (!b && this.s.user) { const { data } = await this.s.c.storage.from('proofs').download(this.s.user.id + '/' + id + '.jpg'); b = data; if (b) await this.run('readwrite', (o) => o.put(b, id)).catch(() => {}); } if (!b) return null; const x = URL.createObjectURL(b); this.u.set(id, x); return x; }
  async del(id) { this.s.set('pic:' + id, null); await this.run('readwrite', (o) => o.delete(id)).catch(() => {}); if (this.s.user) this.s.c.storage.from('proofs').remove([this.s.user.id + '/' + id + '.jpg']); }
  async sync() { for (const [k, v] of this.s.all('pic:')) if (!v.up) { const id = k.slice(4), b = await this.run('readonly', (o) => o.get(id)).catch(() => null); if (!b) continue; const { error } = await this.s.c.storage.from('proofs').upload(this.s.user.id + '/' + id + '.jpg', b, { contentType: 'image/jpeg', upsert: true }); if (!error) this.s.set(k, { ...v, up: true }); } }
}
