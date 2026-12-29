// src/core.js
var pad = (n) => String(n).padStart(2, "0");
var ymd = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
var D = (s) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
};
var add = (s, n) => {
  const d = D(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
};
var dow = (s) => (D(s).getDay() + 6) % 7;
var mon = (s) => add(s, -dow(s));
var gap = (a, b) => Math.round((D(b) - D(a)) / 864e5);
var MIN = (t) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};
var HM = (m) => pad(Math.floor(m / 60)) + ":" + pad(m % 60);
var DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
var endOf = (by) => {
  const [y, m] = by.split("-").map(Number);
  return ymd(new Date(y, m, 0, 12));
};
var startOf = (f) => f.length === 7 ? f + "-01" : f;
var Core = class {
  constructor(board, store2) {
    this.b = board;
    this.s = store2;
    this.start = board.start;
    this.end = board.end;
  }
  // ---------- goals
  goal(id) {
    const [b, i] = id.split(".");
    const B = this.b.boxes[+b];
    const g = i === "s" ? B.star : B.a[+i];
    return g && { ...g, id, box: +b, i, boxName: B.name, icon: i === "s" ? "star" : B.icons[+i], due: g.by ? endOf(g.by) : this.end, begin: startOf(g.from || "2027-01-01") };
  }
  goals(b) {
    return this.b.boxes[b].a.map((_, i) => this.goal(b + "." + i));
  }
  habit(id) {
    return this.b.habits.find((h) => h.goal === id);
  }
  hits(id, upTo) {
    return this.s.all("hit:" + id + ":").map(([k, v]) => ({ k, ...v })).filter((h) => !upTo || h.d <= upTo).sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0);
  }
  count(id, upTo) {
    const g = this.goal(id);
    if (g.k === "w") return this.goodWeeks(id, upTo);
    return (this.b.base[id] || 0) + this.hits(id, upTo).length;
  }
  part(id, upTo) {
    const g = this.goal(id);
    return Math.min(1, this.count(id, upTo) / g.n);
  }
  done(id, upTo) {
    return this.part(id, upTo) >= 1;
  }
  boxState(b, upTo) {
    const p = this.goals(b).map((g) => this.done(g.id, upTo));
    const ess = p.slice(0, 4).filter(Boolean).length, n = p.filter(Boolean).length;
    return { ess, n, finished: ess === 4, gold: n === 8 };
  }
  total() {
    let n = 0;
    for (let b = 0; b < 8; b++) n += this.boxState(b).n;
    return n;
  }
  expected(id, on) {
    const g = this.goal(id);
    if (g.k === "w") {
      const a = mon(g.begin), all = Math.max(1, Math.floor(gap(a, this.end) / 7)), gone2 = Math.max(0, Math.floor(gap(a, on) / 7));
      return Math.min(g.n, Math.floor(g.n * gone2 / all));
    }
    if (g.k === "o") return on > g.due ? 1 : 0;
    if (on >= g.due) return g.n;
    const base = this.b.base[id] || 0, len = gap(g.begin, g.due) + 1, gone = Math.max(0, gap(g.begin, on));
    return base + Math.floor((g.n - base) * gone / len);
  }
  behind(id, on, upTo) {
    return Math.max(0, this.expected(id, on) - this.count(id, upTo));
  }
  boxOnTrack(b, on, upTo) {
    return this.goals(b).slice(0, 4).every((g) => this.behind(g.id, on, upTo) === 0);
  }
  status(id, on) {
    const g = this.goal(id);
    if (this.done(id)) return { t: "Done", c: "good" };
    if (on < g.begin) return { t: "Starts in " + MONTHS[D(g.begin).getMonth()], c: "" };
    if (on > g.due && g.due < this.end) return { t: "Catch up by December", c: "warn" };
    const n = this.behind(id, on);
    return n ? { t: n + " behind", c: "warn" } : { t: "On track", c: "good" };
  }
  byLabel(g) {
    return g.k === "w" ? "" : "By " + MONTHS[D(g.due).getMonth()];
  }
  // ---------- plan
  plan(s) {
    return { ...s, ...this.s.get("plan:" + s.id) || {} };
  }
  planOn(day) {
    return this.b.sessions.map((s) => this.plan(s)).filter((s) => !s.off && s.dow === dow(day) && day >= s.from && day <= s.to);
  }
  move(orig, id) {
    return this.s.get("mv:" + orig + ":" + id);
  }
  key(orig, id) {
    return id + "@" + orig;
  }
  sessionsOn(day) {
    const out = [];
    const m = mon(day);
    for (let i = 0; i < 7; i++) {
      const o = add(m, i);
      for (const s of this.planOn(o)) {
        const v = this.move(o, s.id), d = v ? v.d : o;
        if (d === day) out.push({ ...s, tid: this.key(o, s.id), orig: o, d, at: v ? v.at : s.at, moves: v ? v.n : 0, session: true });
      }
    }
    return out.sort((a, b) => MIN(a.at) - MIN(b.at));
  }
  weekSessions(m) {
    const o = [];
    for (let i = 0; i < 7; i++) o.push(...this.sessionsOn(add(m, i)));
    return o;
  }
  freeSlots(s, now) {
    const m = mon(s.orig), out = [];
    const today = now.d;
    for (let i = 0; i < 7 && out.length < 4; i++) {
      const d = add(m, i);
      if (d < today) continue;
      const w = dow(d) > 4, busy = this.sessionsOn(d).filter((x) => x.tid !== s.tid).map((x) => [MIN(x.at), MIN(x.at) + x.m]);
      let k = 0;
      for (const t of w ? [600, 690, 840, 960, 1080] : [1155, 1170, 1200, 1215, 1245, 1275]) {
        if (d === today && t < now.m + 15) continue;
        if (d === s.d && HM(t) === s.at) continue;
        if (t + s.m > 1350) continue;
        if (busy.some(([a, b]) => t < b && t + s.m > a)) continue;
        out.push({ d, at: HM(t) });
        if (++k > 0) break;
      }
    }
    return out;
  }
  // ---------- a day
  tasksOn(day) {
    if (day < this.start || day > this.end) return [];
    const t = this.b.tasks.filter((x) => (!x.days || x.days.includes(dow(day))) && day >= (x.from || this.start)).map((x) => ({ ...x, tid: x.id, d: day }));
    return [...t, ...this.sessionsOn(day)];
  }
  val(day, tid) {
    return this.s.get("d:" + day + ":" + tid);
  }
  frac(day, t) {
    const v = this.val(day, t.tid);
    if (t.kind === "sleep") return v ? Math.min(1, v / 450) : 0;
    if (t.steps) return Math.min(1, (v || 0) / t.steps);
    if (t.kind === "check") return this.checkDone(mon(day));
    return v ? 1 : 0;
  }
  checks() {
    return this.b.habits.filter((h) => h.kind === "check");
  }
  checkDone(m) {
    const c = this.checks();
    return c.filter((h) => this.s.get("wk:" + h.goal + ":" + m) != null).length / c.length;
  }
  day(day) {
    const t = this.tasksOn(day), must = t.filter((x) => x.kind !== "sleep");
    const left = must.filter((x) => this.frac(day, x) < 0.999).length;
    const f = must.length ? must.reduce((a, x) => a + this.frac(day, x), 0) / must.length : 0;
    return { t, left, f, full: must.length > 0 && !left };
  }
  streak(day) {
    let n = 0, d = day;
    if (!this.day(d).full) d = add(d, -1);
    while (d >= this.start && this.day(d).full) {
      n++;
      d = add(d, -1);
    }
    return n;
  }
  // ---------- a week
  away(m) {
    return !!this.s.get("away:" + m);
  }
  score(id, m, upTo) {
    const h = this.habit(id), days = [];
    for (let i = 0; i < 7; i++) {
      const d = add(m, i);
      if (!upTo || d <= upTo) days.push(d);
    }
    if (h.kind === "days") {
      let n = 0;
      for (const d of days) {
        const T = this.tasksOn(d).filter((t) => h.task.includes(t.id));
        for (const t of T) if (this.frac(d, t) >= 0.999) n++;
      }
      return { n, of: h.target, ok: n >= h.target };
    }
    if (h.kind === "train") {
      let n = this.s.all("work:").filter(([, v]) => days.includes(v.d)).length;
      for (const d of days) {
        const S = this.sessionsOn(d).filter((t) => t.train && this.val(d, t.tid));
        n += S.length;
        if (!S.some((t) => t.id === "run1")) n += this.hits("4.3").filter((x) => x.d === d).length;
      }
      return { n, of: h.target, ok: n >= h.target };
    }
    if (h.kind === "sleep") {
      const v = days.map((d) => this.val(d, "sleep")).filter(Boolean);
      const avg = v.length ? v.reduce((a2, b) => a2 + b, 0) / v.length : 0;
      return { n: v.length, avg, of: 7, ok: v.length >= 5 && avg >= h.target };
    }
    const a = this.s.get("wk:" + id + ":" + m);
    return { n: a ? 1 : 0, of: 1, ok: a === true, answered: a != null };
  }
  first(id) {
    const h = this.habit(id);
    return mon(h.from || this.goal(id).begin);
  }
  week(id, m, today) {
    if (m < this.first(id)) return "before";
    if (this.score(id, m).ok) return "good";
    if (this.s.get("mal:" + id + ":" + m)?.done) return "saved";
    if (this.away(m)) return "away";
    return today && today <= add(m, 6) ? today < m ? "future" : "now" : "missed";
  }
  goodWeeks(id, upTo) {
    let n = 0;
    for (let m = this.first(id); m <= this.end && (!upTo || m <= upTo); m = add(m, 7)) {
      if (this.score(id, m, upTo).ok || this.s.get("mal:" + id + ":" + m)?.done) n++;
    }
    return n;
  }
  // ---------- making up for a missed week
  maluses(today) {
    const last = add(mon(today), -7), out = [];
    if (last < this.start || this.away(last)) return out;
    const inWeek = this.s.all("mal:").filter(([k]) => k.endsWith(":" + last)).length;
    for (const h of this.b.habits) {
      const g = this.goal(h.goal);
      if (!g.mal || h.private || last < this.first(h.goal)) continue;
      const rec = this.s.get("mal:" + h.goal + ":" + last), w = this.week(h.goal, last, today);
      if (!rec && w !== "missed") continue;
      if (rec) {
        out.push({ g, m: last, rec });
        continue;
      }
      const used = this.s.all("mal:" + h.goal + ":").some(([k]) => k.slice(-10, -3) === last.slice(0, 7));
      out.push({ g, m: last, no: used ? "Already used this month" : inWeek >= 2 ? "Two a week at most" : "" });
    }
    return out;
  }
  // ---------- rewards
  earned(today) {
    const e = [];
    for (const q of ["2027-03-31", "2027-06-30", "2027-09-30"]) if (today >= q) {
      const up = add(q, 10);
      let n = 0;
      for (let b = 0; b < 8; b++) if (this.boxOnTrack(b, q, today < up ? today : up)) n++;
      if (n >= 5 || this.s.get("earn:small:" + q)) e.push({ w: "small", src: q, why: "On track at the end of " + MONTHS[D(q).getMonth()] });
    }
    for (let b = 0; b < 8; b++) {
      const x = this.boxState(b);
      if (x.finished) e.push({ w: "main", src: "b" + b, why: this.b.boxes[b].name + " is finished", b });
      if (x.gold) e.push({ w: "gold", src: "b" + b, why: this.b.boxes[b].name + " is gold", b });
    }
    for (const [k, v] of this.s.all("spin:")) if (v.fx) for (const w in v.fx) for (let i = 0; i < v.fx[w]; i++) e.push({ w, src: "x" + k.slice(5).replace(/:/g, "-") + "-" + i, why: "Won on another wheel" });
    return e;
  }
  spins(today) {
    return this.earned(today).filter((e) => !this.s.get("spin:" + e.w + ":" + e.src));
  }
  won() {
    return this.s.all("spin:").map(([k, v]) => ({ k, w: k.split(":")[1], ...v })).sort((a, b) => a.d < b.d ? 1 : -1);
  }
  pool(w, ban) {
    const gone = new Set(this.won().filter((x) => !x.wild).map((x) => x.w + x.r));
    return this.b.pools[w].filter((r) => (r.wild || !gone.has(w + r.t)) && r.t !== ban);
  }
  deal(w, ban, rnd = Math.random) {
    const p = this.pool(w, ban).slice();
    for (let i = p.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [p[i], p[j]] = [p[j], p[i]];
    }
    return p.slice(0, 12);
  }
  allDone() {
    for (let b = 0; b < 8; b++) if (!this.boxState(b).finished) return false;
    return true;
  }
  next(today, n = 5) {
    const o = [];
    for (let b = 0; b < 8; b++) for (const g of this.goals(b)) {
      if (g.k === "w" || this.done(g.id) || today < g.begin) continue;
      const bh = this.behind(g.id, today), left = gap(today, g.due);
      const step = g.k === "c" ? left / Math.max(1, g.n - this.count(g.id)) : left;
      if (g.k === "c" && !bh && step > 45) continue;
      if (g.k === "o" && left > 75) continue;
      o.push({ g, bh, left, s: (bh ? -200 * bh : 0) + step - (+g.i < 4 ? 8 : 0) });
    }
    return o.sort((a, b) => a.s - b.s).slice(0, n);
  }
};
var VT = "BEGIN:VTIMEZONE\nTZID:Europe/Paris\nBEGIN:DAYLIGHT\nTZOFFSETFROM:+0100\nTZOFFSETTO:+0200\nTZNAME:CEST\nDTSTART:19700329T020000\nRRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU\nEND:DAYLIGHT\nBEGIN:STANDARD\nTZOFFSETFROM:+0200\nTZOFFSETTO:+0100\nTZNAME:CET\nDTSTART:19701025T030000\nRRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU\nEND:STANDARD\nEND:VTIMEZONE";
function ics(core, from, to, live) {
  const L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Better Me//EN", "CALSCALE:GREGORIAN", "X-WR-CALNAME:Better Me", "X-WR-TIMEZONE:Europe/Paris", ...live ? ["REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H"] : [], ...VT.split("\n")];
  const st = (/* @__PURE__ */ new Date()).toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  let n = 0;
  for (let d = from; d <= to; d = add(d, 1)) for (const s of core.sessionsOn(d)) {
    const e = MIN(s.at) + s.m, c = d.replace(/-/g, "");
    n++;
    L.push("BEGIN:VEVENT", "UID:" + s.orig + "-" + s.id + "@mandala2027", "DTSTAMP:" + st, "SEQUENCE:" + (1 + (s.moves || 0)), "DTSTART;TZID=Europe/Paris:" + c + "T" + s.at.replace(":", "") + "00", "DTEND;TZID=Europe/Paris:" + c + "T" + HM(e).replace(":", "") + "00", "SUMMARY:" + s.t.replace(/([,;\\])/g, "\\$1"), "DESCRIPTION:better-me:" + s.orig + ":" + s.id, ...live ? [] : ["BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + s.t.replace(/([,;\\])/g, "\\$1"), "TRIGGER:-PT15M", "END:VALARM"], "END:VEVENT");
  }
  L.push("END:VCALENDAR");
  return { n, text: L.join("\r\n") + "\r\n" };
}

// src/due.js
var list = (a) => a.length < 2 ? a.join("") : a.length === 2 ? a[0] + " and " + a[1] : a.length === 3 ? a[0] + ", " + a[1] + " and " + a[2] : a.slice(0, 2).join(", ") + " and " + (a.length - 2) + " more";
var WIN = 25;
function due(core, n, prefs = {}) {
  const out = [], on = (k) => prefs[k] !== false, at = (t) => n.m >= MIN(t) && n.m < MIN(t) + WIN, push = (k, tag, t, b, u) => {
    if (on(k)) out.push({ tag: k + ":" + tag, t, b, u });
  };
  if (n.d < core.start || n.d > core.end || n.m < 480 || n.m >= 1350) return out;
  const away = core.away(mon(n.d));
  if (!away) {
    const S = core.sessionsOn(n.d);
    S.forEach((s, i) => {
      const a = MIN(s.at), p = S[i - 1];
      if (n.m < a - 15 || n.m >= a || core.val(n.d, s.tid) || p && a - (MIN(p.at) + p.m) <= 5) return;
      const then = S[i + 1] && MIN(S[i + 1].at) - (a + s.m) <= 5 && !core.val(n.d, S[i + 1].tid) ? ", then " + S[i + 1].t : "";
      push("session", n.d + ":" + s.id + ":" + s.at, s.t + " at " + s.at, s.m + " min" + then, "today");
    });
    if (at("21:00")) {
      const left = core.day(n.d).t.filter((t) => t.kind !== "sleep" && core.frac(n.d, t) < 0.999 && !(t.session && MIN(t.at) + t.m > n.m));
      if (left.some((t) => !t.at || MIN(t.at) <= n.m)) push("evening", n.d, left.length + " to go today", list([...new Set(left.map((t) => t.t))]), "today");
    }
    const y = add(n.d, -1);
    if (at("08:30") && y >= core.start && mon(y) === mon(n.d)) {
      const m = core.sessionsOn(y).filter((s) => !core.val(y, s.tid));
      if (m.length) {
        const s = m[0], f = s.moves < 2 && core.freeSlots(s, n)[0];
        push("missed", y, m.length > 1 ? m.length + " sessions missed yesterday" : s.t + " was missed yesterday", f ? "Move " + (m.length > 1 ? s.t : "it") + " to " + (f.d === n.d ? "today" : DAYS[dow(f.d)]) + " at " + f.at + "?" : "You can still make up for it this week", "today");
      }
    }
  }
  if (dow(n.d) === 6 && at("19:00")) {
    const w = core.tasksOn(n.d).filter((t) => (t.kind === "journal" || t.kind === "check") && core.frac(n.d, t) < 0.999);
    if (w.length) push("sunday", n.d, "Close your week", w.length > 1 ? "Your three lines and the Sunday check" : w[0].kind === "journal" ? "Your three lines are waiting" : "Your Sunday check is waiting", "today");
  }
  if (n.d === core.start && at("08:30")) push("month", n.d, "Your year starts today", "Open Better Me and fill your first tile", "month");
  else if (D(n.d).getDate() === 1 && at("10:00")) push("month", n.d, "A new month", "Choose what you will work on", "month");
  return out;
}
var spinTime = (n) => n.m >= 720 && n.m < 720 + WIN;
function dueSpins(core, n, prefs = {}) {
  if (prefs.spin === false || n.d < core.start || !spinTime(n)) return [];
  return core.spins(n.d).map((s) => ({ tag: "spin:" + s.w + ":" + s.src, t: s.w === "gold" ? "A gold spin is ready" : "Your wheel is ready", b: s.why, u: "rewards" }));
}
var need = (d) => {
  const m = mon(d);
  return ["board", "set:notif", "plan:%", "away:" + m, ...[...Array(7)].map((_, i) => "mv:" + add(m, i) + ":%"), "d:" + d + ":%", "d:" + add(d, -1) + ":%", "wk:%:" + m];
};

// src/server.js
var env = (k) => Deno.env.get(k);
var URL0 = env("SUPABASE_URL");
var one = (j) => {
  try {
    const o = JSON.parse(j);
    return o.default || Object.values(o)[0];
  } catch {
    return null;
  }
};
var KEY = one(env("SUPABASE_SECRET_KEYS")) || env("SUPABASE_SERVICE_ROLE_KEY");
var SITE = "https://alexandrecogordan.github.io/better-me/";
var cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization,apikey,content-type,x-cron", "access-control-allow-methods": "GET,POST,OPTIONS" };
var json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...cors, "content-type": "application/json" } });
async function db(fn, args) {
  const h = { apikey: KEY, "content-type": "application/json" };
  if (KEY.startsWith("eyJ")) h.authorization = "Bearer " + KEY;
  const r = await fetch(URL0 + "/rest/v1/rpc/" + fn, { method: "POST", headers: h, body: JSON.stringify(args) }), t = await r.text();
  if (!r.ok) throw new Error(fn + " " + r.status + " " + t.slice(0, 200));
  return t ? JSON.parse(t) : null;
}
var store = (o) => {
  const e = Object.entries(o || {});
  return { get: (k) => o?.[k] ?? void 0, all: (p) => e.filter(([k, v]) => v != null && k.startsWith(p)) };
};
var clock = (tz) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(globalThis.__now || Date.now())).map((x) => [x.type, x.value]));
  return { d: `${p.year}-${p.month}-${p.day}`, m: +p.hour * 60 + +p.minute };
};
var zone = (z) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: z });
    return z;
  } catch {
    return "Europe/Paris";
  }
};
var saved = (name, value = null) => db("bm_key", { n: name, v: value });
var vk;
async function vapid() {
  if (vk) return vk;
  let v = await saved("vapid");
  if (!v) {
    const k = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    v = await saved("vapid", { jwk: await crypto.subtle.exportKey("jwk", k.privateKey), pub: b64(await crypto.subtle.exportKey("raw", k.publicKey)) });
  }
  return vk = v;
}
var te = new TextEncoder();
var b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
var un = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
var cat = (...a) => {
  const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0));
  let i = 0;
  for (const x of a) {
    o.set(x, i);
    i += x.length;
  }
  return o;
};
var hkdf = async (salt, ikm, info, n) => new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]), n * 8));
async function seal(sub, text) {
  const ua = un(sub.keys.p256dh), k = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]), pub = new Uint8Array(await crypto.subtle.exportKey("raw", k.publicKey)), salt = crypto.getRandomValues(new Uint8Array(16));
  const sh = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: await crypto.subtle.importKey("raw", ua, { name: "ECDH", namedCurve: "P-256" }, false, []) }, k.privateKey, 256));
  const ikm = await hkdf(un(sub.keys.auth), sh, cat(te.encode("WebPush: info\0"), ua, pub), 32), cek = await hkdf(salt, ikm, te.encode("Content-Encoding: aes128gcm\0"), 16), iv = await hkdf(salt, ikm, te.encode("Content-Encoding: nonce\0"), 12);
  const c = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]), cat(te.encode(text), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0, 65]), pub, c);
}
async function pass(endpoint, v) {
  const h = b64(te.encode(JSON.stringify({ typ: "JWT", alg: "ES256" }))) + "." + b64(te.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1e3) + 43200, sub: SITE })));
  const s = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, await crypto.subtle.importKey("jwk", v.jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]), te.encode(h));
  return `vapid t=${h}.${b64(s)}, k=${v.pub}`;
}
var SAFE = /^https:\/\/([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)\//;
async function send(row, msg) {
  const s = row.value.sub;
  if (!s?.endpoint || !s.keys || !SAFE.test(s.endpoint)) return "bad";
  const r = await fetch(s.endpoint, { method: "POST", headers: { authorization: await pass(s.endpoint, await vapid()), "content-encoding": "aes128gcm", "content-type": "application/octet-stream", ttl: "3600", urgency: "high" }, body: await seal(s, JSON.stringify(msg)) });
  await r.body?.cancel();
  if (r.status === 404 || r.status === 410) {
    await db("bm_gone", { u: row.user_id, k: row.key });
    return "gone";
  }
  if (!r.ok) console.error("Push refused", r.status, new URL(s.endpoint).host);
  return r.ok ? "sent" : "failed";
}
var claim = (user, tag) => db("bm_claim", { u: user, t: tag });
var free = (user, tag) => db("bm_free", { u: user, t: tag });
var devices = (u = null) => db("bm_devices", { u });
async function tell(dev, user, msg) {
  if (!await claim(user, msg.tag)) return 0;
  const r = await Promise.all(dev.map((d) => send(d, msg).catch((e) => (console.error(e.message), "failed"))));
  const n = r.filter((x) => x === "sent").length;
  if (!n && r.includes("failed")) await free(user, msg.tag);
  return n;
}
async function round() {
  const by = /* @__PURE__ */ new Map();
  let n = 0;
  for (const d of await devices()) by.set(d.user_id, [...by.get(d.user_id) || [], d]);
  for (const [user, dev] of by) try {
    const t = clock(zone(dev[0].value.tz));
    if (t.m < 480 || t.m >= 1350) continue;
    const s = store(await db("bm_rows", { u: user, p: spinTime(t) ? ["%"] : need(t.d) })), b = s.get("board");
    if (!b?.boxes) continue;
    const core = new Core(b, s), p = s.get("set:notif") || {};
    for (const m of [...due(core, t, p), ...dueSpins(core, t, p)]) n += await tell(dev, user, m);
  } catch (e) {
    console.error("One person skipped:", e.message);
  }
  return n;
}
async function handle(q) {
  try {
    if (q.method === "OPTIONS") return new Response("ok", { headers: cors });
    const u = new URL(q.url), cal = u.searchParams.get("cal");
    if (q.method === "GET" && cal) {
      if (!/^[a-f0-9]{48}$/.test(cal)) return new Response("Not found", { status: 404 });
      const o = await db("bm_feed", { t: cal });
      if (!o) return new Response("Not found", { status: 404 });
      const s = store(await db("bm_rows", { u: o, p: ["board", "plan:%", "mv:%"] })), core = new Core(s.get("board"), s), t = clock("Europe/Paris").d, from = add(t, -30);
      return new Response(ics(core, from < core.start ? core.start : from, core.end, true).text, { headers: { "content-type": "text/calendar; charset=utf-8", "cache-control": "private, max-age=600", "content-disposition": 'inline; filename="better-me.ics"' } });
    }
    if (q.method === "GET") return json({ ok: true, key: (await vapid()).pub });
    if (q.method !== "POST") return json({ error: "Not allowed" }, 405);
    const c = q.headers.get("x-cron");
    if (c) return c === await saved("cron") ? json({ sent: await round() }) : json({ error: "Not allowed" }, 401);
    const a = q.headers.get("authorization") || "", r = await fetch(URL0 + "/auth/v1/user", { headers: { authorization: a, apikey: q.headers.get("apikey") || "" } });
    const me = r.ok ? await r.json() : null;
    if (!me?.id) return json({ error: "Sign in first" }, 401);
    const dev = await devices(me.id);
    if (!dev.length) return json({ error: "No device is switched on" }, 400);
    const n = await tell(dev, me.id, { tag: "test:" + (/* @__PURE__ */ new Date()).toISOString().slice(0, 16), t: "It works", b: "Better Me can now reach you here", u: "today" });
    return n ? json({ sent: n }) : json({ error: "It could not be sent. Wait a minute, then try again" }, 429);
  } catch (e) {
    console.error(e.message);
    return json({ error: "Something went wrong" }, 500);
  }
}
if (!globalThis.__test) Deno.serve(handle);
export {
  handle,
  pass,
  seal
};
