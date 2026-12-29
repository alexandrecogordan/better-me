// Dates, weekly results, progress and rewards. No screen code here, so it can be tested alone.
export const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
export const D = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const add = (s, n) => { const d = D(s); d.setDate(d.getDate() + n); return ymd(d); };
export const dow = (s) => (D(s).getDay() + 6) % 7;
export const mon = (s) => add(s, -dow(s));
export const gap = (a, b) => Math.round((D(b) - D(a)) / 864e5);
export const MIN = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
export const HM = (m) => pad(Math.floor(m / 60)) + ':' + pad(m % 60);
export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const say = (s, day = true) => { const d = D(s); return (day ? DAYS[dow(s)] + ' ' : '') + d.getDate() + ' ' + MONTHS[d.getMonth()]; };
export const dur = (m) => Math.floor(m / 60) + 'h' + pad(Math.round(m % 60));
const endOf = (by) => { const [y, m] = by.split('-').map(Number); return ymd(new Date(y, m, 0, 12)); };
const startOf = (f) => f.length === 7 ? f + '-01' : f;

export class Core {
  constructor(board, store) { this.b = board; this.s = store; this.start = board.start; this.end = board.end; }
  // ---------- goals
  goal(id) { const [b, i] = id.split('.'); const B = this.b.boxes[+b]; const g = i === 's' ? B.star : B.a[+i]; return g && { ...g, id, box: +b, i, boxName: B.name, icon: i === 's' ? 'star' : B.icons[+i], due: g.by ? endOf(g.by) : this.end, begin: startOf(g.from || '2027-01-01') }; }
  goals(b) { return this.b.boxes[b].a.map((_, i) => this.goal(b + '.' + i)); }
  habit(id) { return this.b.habits.find((h) => h.goal === id); }
  hits(id, upTo) { return this.s.all('hit:' + id + ':').map(([k, v]) => ({ k, ...v })).filter((h) => !upTo || h.d <= upTo).sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0); }
  count(id, upTo) { const g = this.goal(id); if (g.k === 'w') return this.goodWeeks(id, upTo); return (this.b.base[id] || 0) + this.hits(id, upTo).length; }
  part(id, upTo) { const g = this.goal(id); return Math.min(1, this.count(id, upTo) / g.n); }
  done(id, upTo) { return this.part(id, upTo) >= 1; }
  boxState(b, upTo) { const p = this.goals(b).map((g) => this.done(g.id, upTo)); const ess = p.slice(0, 4).filter(Boolean).length, n = p.filter(Boolean).length; return { ess, n, finished: ess === 4, gold: n === 8 }; }
  total() { let n = 0; for (let b = 0; b < 8; b++) n += this.boxState(b).n; return n; }
  expected(id, on) { const g = this.goal(id); if (g.k === 'w') { const a = mon(g.begin), all = Math.max(1, Math.floor(gap(a, this.end) / 7)), gone = Math.max(0, Math.floor(gap(a, on) / 7)); return Math.min(g.n, Math.floor(g.n * gone / all)); }
    if (g.k === 'o') return on > g.due ? 1 : 0; if (on >= g.due) return g.n; const base = this.b.base[id] || 0, len = gap(g.begin, g.due) + 1, gone = Math.max(0, gap(g.begin, on)); return base + Math.floor((g.n - base) * gone / len); }
  behind(id, on, upTo) { return Math.max(0, this.expected(id, on) - this.count(id, upTo)); }
  boxOnTrack(b, on, upTo) { return this.goals(b).slice(0, 4).every((g) => this.behind(g.id, on, upTo) === 0); }
  status(id, on) { const g = this.goal(id); if (this.done(id)) return { t: 'Done', c: 'good' }; if (on < g.begin) return { t: 'Starts in ' + MONTHS[D(g.begin).getMonth()], c: '' }; if (on > g.due && g.due < this.end) return { t: 'Catch up by December', c: 'warn' }; const n = this.behind(id, on); return n ? { t: n + ' behind', c: 'warn' } : { t: 'On track', c: 'good' }; }
  byLabel(g) { return g.k === 'w' ? '' : 'By ' + MONTHS[D(g.due).getMonth()]; }
  // ---------- plan
  plan(s) { return { ...s, ...(this.s.get('plan:' + s.id) || {}) }; }
  planOn(day) { return this.b.sessions.map((s) => this.plan(s)).filter((s) => !s.off && s.dow === dow(day) && day >= s.from && day <= s.to); }
  move(orig, id) { return this.s.get('mv:' + orig + ':' + id); }
  key(orig, id) { return id + '@' + orig; }
  sessionsOn(day) { const out = []; const m = mon(day); for (let i = 0; i < 7; i++) { const o = add(m, i); for (const s of this.planOn(o)) { const v = this.move(o, s.id), d = v ? v.d : o; if (d === day) out.push({ ...s, tid: this.key(o, s.id), orig: o, d, at: v ? v.at : s.at, moves: v ? v.n : 0, session: true }); } } return out.sort((a, b) => MIN(a.at) - MIN(b.at)); }
  weekSessions(m) { const o = []; for (let i = 0; i < 7; i++) o.push(...this.sessionsOn(add(m, i))); return o; }
  freeSlots(s, now) { // next free places this week, never on top of another session
    const m = mon(s.orig), out = []; const today = now.d; for (let i = 0; i < 7 && out.length < 4; i++) { const d = add(m, i); if (d < today) continue; const w = dow(d) > 4, busy = this.sessionsOn(d).filter((x) => x.tid !== s.tid).map((x) => [MIN(x.at), MIN(x.at) + x.m]); let k = 0; for (const t of w ? [600, 690, 840, 960, 1080] : [1155, 1170, 1200, 1215, 1245, 1275]) { if (d === today && t < now.m + 15) continue; if (d === s.d && HM(t) === s.at) continue; if (t + s.m > 1350) continue; if (busy.some(([a, b]) => t < b && t + s.m > a)) continue; out.push({ d, at: HM(t) }); if (++k > 0) break; } } return out; }
  place(s, d, at, now) { // says why a session can't go there, or nothing if it can
    if (!/^\d\d:\d\d$/.test(at || '')) return 'Choose a time'; const m = mon(s.orig), t = MIN(at); if (d < m || d > add(m, 6)) return 'Choose a day in the same week'; if (d < now.d || (d === now.d && t < now.m)) return 'That time has already passed'; if (t + s.m > 1440) return 'It would run past midnight'; if (d === s.d && at === s.at) return 'It is already there';
    const x = this.sessionsOn(d).find((o) => o.tid !== s.tid && t < MIN(o.at) + o.m && t + s.m > MIN(o.at)); return x ? 'That overlaps ' + x.t + ', ' + x.at + ' to ' + HM(MIN(x.at) + x.m) : ''; }
  // ---------- a day
  tasksOn(day) { if (day < this.start || day > this.end) return []; const t = this.b.tasks.filter((x) => (!x.days || x.days.includes(dow(day))) && day >= (x.from || this.start)).map((x) => ({ ...x, tid: x.id, d: day })); return [...t, ...this.sessionsOn(day)]; }
  val(day, tid) { return this.s.get('d:' + day + ':' + tid); }
  frac(day, t) { const v = this.val(day, t.tid); if (t.kind === 'sleep') return v ? Math.min(1, v / 450) : 0; if (t.steps) return Math.min(1, (v || 0) / t.steps); if (t.kind === 'check') return this.checkDone(mon(day)); return v ? 1 : 0; }
  checks() { return this.b.habits.filter((h) => h.kind === 'check'); }
  checkDone(m) { const c = this.checks(); return c.filter((h) => this.s.get('wk:' + h.goal + ':' + m) != null).length / c.length; }
  day(day) { const t = this.tasksOn(day), must = t.filter((x) => x.kind !== 'sleep'); const left = must.filter((x) => this.frac(day, x) < .999).length; const f = must.length ? must.reduce((a, x) => a + this.frac(day, x), 0) / must.length : 0; return { t, left, f, full: must.length > 0 && !left }; }
  streak(day) { let n = 0, d = day; if (!this.day(d).full) d = add(d, -1); while (d >= this.start && this.day(d).full) { n++; d = add(d, -1); } return n; }
  // ---------- a week
  away(m) { return !!this.s.get('away:' + m); }
  score(id, m, upTo) { const h = this.habit(id), days = []; for (let i = 0; i < 7; i++) { const d = add(m, i); if (!upTo || d <= upTo) days.push(d); }
    if (h.kind === 'days') { let n = 0; for (const d of days) { const T = this.tasksOn(d).filter((t) => h.task.includes(t.id)); for (const t of T) if (this.frac(d, t) >= .999) n++; } return { n, of: h.target, ok: n >= h.target }; }
    if (h.kind === 'train') { let n = this.s.all('work:').filter(([, v]) => days.includes(v.d)).length; for (const d of days) { const S = this.sessionsOn(d).filter((t) => t.train && this.val(d, t.tid)); n += S.length; if (!S.some((t) => t.id === 'run1')) n += this.hits('4.3').filter((x) => x.d === d).length; } return { n, of: h.target, ok: n >= h.target }; }
    if (h.kind === 'sleep') { const v = days.map((d) => this.val(d, 'sleep')).filter(Boolean); const avg = v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; return { n: v.length, avg, of: 7, ok: v.length >= 5 && avg >= h.target }; }
    const a = this.s.get('wk:' + id + ':' + m); return { n: a ? 1 : 0, of: 1, ok: a === true, answered: a != null }; }
  first(id) { const h = this.habit(id); return mon(h.from || this.goal(id).begin); }
  week(id, m, today) { if (m < this.first(id)) return 'before'; if (this.score(id, m).ok) return 'good'; if (this.s.get('mal:' + id + ':' + m)?.done) return 'saved'; if (this.away(m)) return 'away'; return today && today <= add(m, 6) ? (today < m ? 'future' : 'now') : 'missed'; }
  goodWeeks(id, upTo) { let n = 0; for (let m = this.first(id); m <= this.end && (!upTo || m <= upTo); m = add(m, 7)) { if (this.score(id, m, upTo).ok || this.s.get('mal:' + id + ':' + m)?.done) n++; } return n; }
  // ---------- making up for a missed week
  maluses(today) { const last = add(mon(today), -7), out = []; if (last < this.start || this.away(last)) return out; const inWeek = this.s.all('mal:').filter(([k]) => k.endsWith(':' + last)).length;
    for (const h of this.b.habits) { const g = this.goal(h.goal); if (!g.mal || h.private || last < this.first(h.goal)) continue; const rec = this.s.get('mal:' + h.goal + ':' + last), w = this.week(h.goal, last, today); if (!rec && w !== 'missed') continue; if (rec) { out.push({ g, m: last, rec }); continue; }
      const used = this.s.all('mal:' + h.goal + ':').some(([k]) => k.slice(-10, -3) === last.slice(0, 7)); out.push({ g, m: last, no: used ? 'Already used this month' : inWeek >= 2 ? 'Two a week at most' : '' }); } return out; }
  // ---------- rewards
  earned(today) { const e = []; for (const q of ['2027-03-31', '2027-06-30', '2027-09-30']) if (today >= q) { const up = add(q, 10); let n = 0; for (let b = 0; b < 8; b++) if (this.boxOnTrack(b, q, today < up ? today : up)) n++; if (n >= 5 || this.s.get('earn:small:' + q)) e.push({ w: 'small', src: q, why: 'On track at the end of ' + MONTHS[D(q).getMonth()] }); }
    for (let b = 0; b < 8; b++) { const x = this.boxState(b); if (x.finished) e.push({ w: 'main', src: 'b' + b, why: this.b.boxes[b].name + ' is finished', b }); if (x.gold) e.push({ w: 'gold', src: 'b' + b, why: this.b.boxes[b].name + ' is gold', b }); }
    for (const [k, v] of this.s.all('spin:')) if (v.fx) for (const w in v.fx) for (let i = 0; i < v.fx[w]; i++) e.push({ w, src: 'x' + k.slice(5).replace(/:/g, '-') + '-' + i, why: 'Won on another wheel' }); return e; }
  spins(today) { return this.earned(today).filter((e) => !this.s.get('spin:' + e.w + ':' + e.src)); }
  won() { return this.s.all('spin:').map(([k, v]) => ({ k, w: k.split(':')[1], ...v })).sort((a, b) => a.d < b.d ? 1 : -1); }
  pool(w, ban) { const gone = new Set(this.won().filter((x) => !x.wild).map((x) => x.w + x.r)); return this.b.pools[w].filter((r) => (r.wild || !gone.has(w + r.t)) && r.t !== ban); }
  deal(w, ban, rnd = Math.random) { const p = this.pool(w, ban).slice(); for (let i = p.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } return p.slice(0, 12); }
  allDone() { for (let b = 0; b < 8; b++) if (!this.boxState(b).finished) return false; return true; }
  next(today, n = 5) { const o = []; for (let b = 0; b < 8; b++) for (const g of this.goals(b)) { if (g.k === 'w' || this.done(g.id) || today < g.begin) continue; const bh = this.behind(g.id, today), left = gap(today, g.due); const step = g.k === 'c' ? left / Math.max(1, g.n - this.count(g.id)) : left; if (g.k === 'c' && !bh && step > 45) continue; if (g.k === 'o' && left > 75) continue; o.push({ g, bh, left, s: (bh ? -200 * bh : 0) + step - (+g.i < 4 ? 8 : 0) }); } return o.sort((a, b) => a.s - b.s).slice(0, n); }
}
const VT = 'BEGIN:VTIMEZONE\nTZID:Europe/Paris\nBEGIN:DAYLIGHT\nTZOFFSETFROM:+0100\nTZOFFSETTO:+0200\nTZNAME:CEST\nDTSTART:19700329T020000\nRRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU\nEND:DAYLIGHT\nBEGIN:STANDARD\nTZOFFSETFROM:+0200\nTZOFFSETTO:+0100\nTZNAME:CET\nDTSTART:19701025T030000\nRRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU\nEND:STANDARD\nEND:VTIMEZONE';
export function ics(core, from, to, live) { const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Better Me//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Better Me', 'X-WR-TIMEZONE:Europe/Paris', ...(live ? ['REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H'] : []), ...VT.split('\n')]; const st = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z'; let n = 0; for (let d = from; d <= to; d = add(d, 1)) for (const s of core.sessionsOn(d)) { const e = MIN(s.at) + s.m, c = d.replace(/-/g, ''); n++; L.push('BEGIN:VEVENT', 'UID:' + s.orig + '-' + s.id + '@mandala2027', 'DTSTAMP:' + st, 'SEQUENCE:' + (1 + (s.moves || 0)), 'DTSTART;TZID=Europe/Paris:' + c + 'T' + s.at.replace(':', '') + '00', 'DTEND;TZID=Europe/Paris:' + c + 'T' + HM(e).replace(':', '') + '00', 'SUMMARY:' + s.t.replace(/([,;\\])/g, '\\$1'), 'DESCRIPTION:better-me:' + s.orig + ':' + s.id, ...(live ? [] : ['BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + s.t.replace(/([,;\\])/g, '\\$1'), 'TRIGGER:-PT15M', 'END:VALARM']), 'END:VEVENT'); } L.push('END:VCALENDAR'); return { n, text: L.join('\r\n') + '\r\n' }; }
