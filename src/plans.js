// Reads a plan written as plain text, so one can be pasted into the site.
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const date = (d, m, y) => { const i = MON.indexOf(String(m).slice(0, 3).toLowerCase()), n = +d; if (i < 0 || n < 1 || n > new Date(y, i + 1, 0).getDate()) return null; return `${y}-${String(i + 1).padStart(2, '0')}-${String(n).padStart(2, '0')}`; };
const url = (u) => { try { const x = new URL(u); return x.protocol === 'https:' ? x.href : null; } catch { return null; } };
export function readPlans(text, goal, year) {
  const plans = []; let p = null, s = null; const no = (e) => ({ error: e });
  const lines = String(text || '').slice(0, 20000).replace(/[\u00a0\u202f]/g, ' ').split(/\r?\n/).map((l) => l.trim().replace(/^(?:[-*•>]+\s+|`{3}.*$)/, '').replace(/\*\*/g, '').trim()).filter(Boolean);
  for (const l of lines) { let m;
    if ((m = /^plan\s*:\s*(.+)$/i.exec(l))) { const g = goal(m[1].trim()); if (!g) return no('There is no goal called "' + m[1].trim() + '" on your board.'); p = { g, t: '', end: '', note: '', steps: [], l: [] }; s = null; plans.push(p); continue; }
    if (!p) continue;
    if ((m = /^title\s*:\s*(.+)$/i.exec(l))) { p.t = m[1].slice(0, 80); continue; }
    if ((m = /^done when\s*:\s*(.+)$/i.exec(l))) { p.end = m[1].slice(0, 400); continue; }
    if ((m = /^each time\s*:\s*(.+)$/i.exec(l))) { p.note = m[1].slice(0, 400); continue; }
    if ((m = /^(link|more)\s*:\s*(.*?)\s*(\S+:\/\/\S+)$/i.exec(l))) { const u = url(m[3]); if (!u) return no('This link does not work: ' + m[3].slice(0, 60)); const t = m[2].replace(/[\s:=|]+$/, '').slice(0, 60) || new URL(u).hostname; (/^more$/i.test(m[1]) || !s ? p.l : s.l).push([t, u]); continue; }
    if ((m = /^(\d{1,2})(?:\s+([a-z]{3,9}))?\s*(?:to|-|–|—)\s*(\d{1,2})\s+([a-z]{3,9})\s*:\s*(.+)$/i.exec(l))) { const a = date(m[1], m[2] || m[4], year), z = date(m[3], m[4], year); if (!a || !z || z < a) return no('Check the dates in this line: ' + l.slice(0, 60)); const [t, ...r] = m[5].split('|'); s = { a, z, t: t.trim().slice(0, 120), s: r.join('|').trim().slice(0, 400), l: [] }; p.steps.push(s); } }
  if (!plans.length) return no('This does not look like a plan. Copy the whole block, starting with "Plan:".');
  for (const x of plans) { if (!x.t) return no('One of the plans has no title.'); if (!x.steps.length) return no('"' + x.t + '" has no steps with dates.'); x.steps = x.steps.map((v, i) => [v, i]).sort(([a, i], [b, j]) => a.a < b.a ? -1 : a.a > b.a ? 1 : i - j).map(([v]) => v); x.from = x.steps[0].a; x.to = x.steps.reduce((a, v) => v.z > a ? v.z : a, ''); }
  return { plans }; }
// "Do <goal>: First step (by 17 Jan) > Second step (by 28 Feb)"
export function readActions(text, goal, year) {
  const acts = {}; const dt = (s) => { const m = /^(\d{1,2}) ([a-z]{3,9})$/i.exec(s.trim()); return m && date(m[1], m[2], year); };
  for (const raw of String(text || '').slice(0, 30000).replace(/[\u00a0\u202f]/g, ' ').split(/\r?\n/)) { const l = raw.trim().replace(/^(?:[-*•]+\s+)/, '').replace(/\*\*/g, ''), m = /^do (.+?)\s*:\s*(.+)$/i.exec(l); if (!m) continue; const g = goal(m[1].trim()); if (!g) return { error: 'There is no goal called "' + m[1].trim() + '" on your board.' };
    let body = m[2], mode = '', also = []; body = body.replace(/\s*\((close)\)\s*$/i, (_, x) => { mode = x.toLowerCase(); return ''; }).replace(/\s*\(also ([^)]+)\)\s*$/i, (_, x) => { also = x.split(',').map((y) => goal(y.trim())).filter(Boolean); return ''; }); const s = [];
    for (const part of body.split(/\s+>\s+/)) { const q = /^(.*?)(?:\s*\((?:from (\d{1,2} [a-z]{3,9}) )?by (\d{1,2} [a-z]{3,9})\))?$/i.exec(part.trim()), by = q[3] && dt(q[3]), from = q[2] && dt(q[2]); if ((q[3] && !by) || (q[2] && !from) || !q[1]) return { error: 'Check the dates in this line: ' + part.slice(0, 60) }; s.push({ t: q[1].trim().slice(0, 90), ...(from ? { from } : {}), ...(by ? { by } : {}) }); } acts[g] = { s, ...(mode ? { m: mode } : {}), ...(also.length ? { also } : {}) }; }
  return { acts }; }
