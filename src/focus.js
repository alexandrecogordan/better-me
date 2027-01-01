// Chooses what deserves attention this week among the goals that are not weekly.
// It only looks at what was done before the week began, so every device shows the same list all week.
import { add, dow, mon, gap, D, MONTHS } from './core.js';
const ym = (d) => +d.slice(0, 4) * 12 + +d.slice(5, 7) - 1, first = (i) => `${Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, '0')}-01`, last = (i) => add(first(i + 1), -1);
const LEARN = ['2.3', '3.2'];
export class Focus {
  constructor(core, store, plans) { this.c = core; this.s = store; this.plans = plans; }
  closes(id) { return this.act(id)?.m === 'close'; }
  act(id) { return (this.s.get('acts') || {})[id]; }
  goals() { const o = []; for (let b = 0; b < 8; b++) for (const g of this.c.goals(b)) if (g.k !== 'w') o.push(g); return o; }
  base(g) { return this.c.b.base[g.id] || 0; }
  // how many should be done by the end of month i
  target(g, i) { const a = ym(g.begin), K = ym(g.due) - a + 1, k = Math.min(K, i - a + 1), b = this.base(g); return k < 1 ? b : b + Math.round((g.n - b) * k / K); }
  // when the next one is due, spread over the month so that not everything lands on the last day
  slot(g, x) { const a = ym(g.begin); let i = a; while (i < ym(g.due) && this.target(g, i) < x) i++; const p = i === a ? this.base(g) : this.target(g, i - 1), q = Math.max(1, this.target(g, i) - p), j = x - p, len = gap(first(i), last(i)); const from = first(i), due = q === 1 ? add(first(i), Math.min(len, 9 + 7 * ((g.box * 3 + +g.i) % 4))) : add(first(i), Math.round(len * j / q));
    return { from, due }; }
  step(g, upTo) { const S = this.act(g.id)?.s || []; for (let i = 0; i < S.length; i++) { const v = this.s.get('st:' + g.id + ':' + i); if (!v || v > upTo) return i; } return S.length; }
  // the next thing to do for a goal, seen from the evening of `upTo`
  next(g, upTo, sunday) { if (this.c.done(g.id, upTo) || this.closes(g.id)) return null; const A = this.act(g.id), S = A?.s || [], sess = this.c.b.sessions.some((s) => s.goal === g.id && s.from <= sunday && s.to > upTo && !this.c.plan(s).off);
    if (g.k === 'o') { const i = this.step(g, upTo), s = S[i]; if (!s) return { g, t: '', from: add(g.due, sess ? -14 : -75), due: g.due, loose: true }; const due = s.by || g.due; return { g, i, end: i === S.length - 1, t: s.t, from: s.from || add(due, -45), due }; }
    const n = this.c.count(g.id, upTo), x = n + 1, k = n - this.base(g), dated = S.some((s) => s.by), s = dated ? S[Math.min(k, S.length - 1)] : S[k % (S.length || 1)], z = dated && s.by ? { from: s.from || add(s.by, -45), due: s.by } : this.slot(g, x);
    const P = LEARN.includes(g.id) || g.id === '4.2' ? this.s.get('pick:' + g.id + ':' + (sunday < this.c.end ? sunday : this.c.end).slice(0, 7)) : ''; if (LEARN.includes(g.id) && !P) return { g, t: '', choose: true, from: z.from, due: add(z.from, 6) }; return { g, t: P || s?.t || '', ...z, soft: !dated }; }
  learning(m, upTo) { const sun = add(m, 6), o = []; for (const p of this.plans()) { if (p.from > sun) continue; const open = p.steps.map((s, i) => ({ s, i, d: this.s.get('hs:' + p.g + ':' + p.m + ':' + i) })).filter((x) => !x.d || x.d > upTo); const now = open.filter((x, j) => x.s.a <= sun && (j === 0 || x.s.z <= sun)).slice(0, 2); for (const x of now) o.push({ id: p.k + '#' + x.i, p, ...x }); } return o.sort((a, b) => a.s.z < b.s.z ? -1 : a.s.z > b.s.z ? 1 : 0).slice(0, 3); }
  // one short check closes a month: everything that is only known once it is over
  closing(m, upTo) { const sun = add(m, 6), e = this.c.end, G = this.goals().filter((g) => this.closes(g.id)); if (!G.length) return null; for (let i = ym(this.c.start); i <= ym(e); i++) { const open = i === ym(e) ? add(e, -5) : first(i + 1), k = first(i).slice(0, 7), v = this.s.get('cl:' + k); if (sun < open) return null; if (v && v <= upTo) continue; const g = G.filter((x) => x.begin <= last(i)); return { close: k, name: MONTHS[i % 12], a: first(i), z: last(i), open, g, n: g.filter((x) => this.inWeek(x.id, first(i), last(i)).length).length, on: !!v }; } return null; }
  ranked(m, upTo) { const sun = add(m, 6), busy = new Set(this.plans().filter((p) => p.from <= sun && (p.to >= m || p.steps.some((_, i) => !this.s.get('hs:' + p.g + ':' + p.m + ':' + i)))).map((p) => p.g));
    const all = this.goals().filter((g) => !busy.has(g.id)).map((g) => this.next(g, upTo, sun)).filter((x) => x && x.g.begin <= sun && (x.from <= sun || x.soft)).filter((x) => !(this.s.get('zz:' + x.g.id) > m)); const used = {}, out = [];
    const cost = (x) => gap(m, x.due) - (x.soft ? 0 : x.g.k === 'o' || x.i != null ? 16 : 10) + (x.from > sun ? 21 : 0) + (!x.soft && x.due <= sun ? 0 : 9 * (used[x.g.box] || 0)) - (+x.g.i < 4 ? 3 : 0); while (all.length) { let b = 0; for (let i = 1; i < all.length; i++) if (cost(all[i]) < cost(all[b])) b = i; const [x] = all.splice(b, 1); used[x.g.box] = (used[x.g.box] || 0) + 1; out.push(x); } return out; }
  // enough each week to finish in time, never a wall of things
  size(m, upTo) { const w = Math.max(1, gap(m, add(this.c.end, -12)) / 7); let r = 0; for (const g of this.goals()) { if (LEARN.includes(g.id) || this.closes(g.id) || this.c.done(g.id, upTo)) continue; r += g.k === 'c' ? g.n - this.c.count(g.id, upTo) : Math.max(1, (this.act(g.id)?.s.length || 1) - this.step(g, upTo)); } return Math.min(6, Math.max(3, Math.ceil(r / w))); }
  cut(m, real) { return real >= m ? m : real < this.c.start ? real : add(real, 1); }
  week(m, real) { const cut = this.cut(m, real), upTo = add(cut, -1), sun = add(m, 6), C = this.closing(m, upTo), L = this.learning(m, upTo), R = this.ranked(m, upTo), n = this.size(m, upTo), keep = (this.s.get('wp:' + m) || []).map((id) => R.find((x) => x.g.id === id) || this.hold(id, upTo, sun)).filter(Boolean), ids = new Set(keep.map((x) => x.g.id)); const list = [...keep, ...R.filter((x) => !ids.has(x.g.id))].slice(0, Math.max(Math.min(n, 7 - L.length - (C ? 1 : 0)), keep.length));
    return { m, cut, sun, rest: R.filter((x) => !list.includes(x)), close: C, rows: [...(C ? [{ ...C, id: 'close:' + C.close }] : []), ...L.map((x) => ({ ...x, on: !!x.d })), ...list.map((x) => ({ ...x, id: x.g.id, on: this.ticked(x, m, cut, sun) }))] }; }
  hold(id, upTo, sun) { const g = this.c.goal(id); return g ? this.next(g, upTo, sun) : null; }
  inWeek(id, cut, sun) { return this.c.hits(id).filter((h) => h.d >= cut && h.d <= sun); }
  ticked(x, m, cut, sun) { if (x.g.k === 'c') return this.inWeek(x.g.id, cut, sun).length > 0; if (x.i != null) return !!this.s.get('st:' + x.g.id + ':' + x.i) || this.c.done(x.g.id); return !!this.s.get('wd:' + m + ':' + x.g.id) || this.c.done(x.g.id); }
  // everything worth doing in a month
  month(d) { const i = ym(d), a = first(i), z = last(i), before = add(a, -1), o = []; for (const g of this.goals()) { if (g.begin > z || this.c.done(g.id, before)) continue; const A = this.act(g.id), S = A?.s || []; let need = 0, got = 0, t = '';
      if (g.k === 'c') { const n0 = this.c.count(g.id, before), n1 = this.c.count(g.id, z); let want; if (S.some((s) => s.by)) want = this.base(g) + S.filter((s) => s.by && s.by <= z).length; else want = this.target(g, i); need = Math.max(0, Math.min(want, n0 + Math.max(3, this.target(g, i) - this.target(g, i - 1))) - n0); got = n1 - n0; if (!need && !got) continue; need = Math.max(need, 1); t = S.length && S.some((s) => s.by) ? S[Math.min(n0 - this.base(g), S.length - 1)].t : ''; }
      else { const from = this.step(g, before), D2 = S.map((s, j) => ({ ...s, j })).filter((s) => s.j >= from && (s.by || g.due) <= z); if (!D2.length && !(g.due >= a && g.due <= z)) continue; need = D2.length || 1; got = D2.length ? D2.filter((s) => this.s.get('st:' + g.id + ':' + s.j)).length : 0; if (this.c.done(g.id)) got = need; t = (D2.find((s) => !this.s.get('st:' + g.id + ':' + s.j)) || D2[D2.length - 1])?.t || ''; }
      o.push({ g, need, got, t, ok: got >= need }); } return o.sort((x, y) => x.ok - y.ok); }
}
