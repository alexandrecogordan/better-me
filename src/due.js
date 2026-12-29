// Decides which notifications are due right now. Shared by the sender and the tests.
import { add, dow, mon, D, MIN, HM, DAYS } from './core.js';
export const TYPES = [['session', 'Before a session', '15 minutes before'], ['evening', 'What is left today', '21:00, only if something is left'], ['missed', 'Missed sessions', 'The next morning at 8:30'], ['sunday', 'Sunday check', 'Sunday at 19:00'], ['month', 'A new month', 'The 1st at 10:00'], ['spin', 'A spin is ready', 'Midday, if you have not used it']];
export const PICKS = ['2.3', '3.2', '4.2'];
export const picks = (core, day) => PICKS.map((id) => core.goal(id)).filter((g) => g && !core.done(g.id));
const list = (a) => a.length < 2 ? a.join('') : a.length === 2 ? a[0] + ' and ' + a[1] : a.length === 3 ? a[0] + ', ' + a[1] + ' and ' + a[2] : a.slice(0, 2).join(', ') + ' and ' + (a.length - 2) + ' more';
const WIN = 25; // minutes a fixed-time notification may be late before it is dropped
export function due(core, n, prefs = {}) {
  const out = [], on = (k) => prefs[k] !== false, at = (t) => n.m >= MIN(t) && n.m < MIN(t) + WIN, push = (k, tag, t, b, u) => { if (on(k)) out.push({ tag: k + ':' + tag, t, b, u }); };
  if (n.d < core.start || n.d > core.end || n.m < 480 || n.m >= 1350) return out;
  const away = core.away(mon(n.d));
  if (!away) { const S = core.sessionsOn(n.d); S.forEach((s, i) => { const a = MIN(s.at), p = S[i - 1]; if (n.m < a - 15 || n.m >= a || core.val(n.d, s.tid) || (p && a - (MIN(p.at) + p.m) <= 5)) return; const then = S[i + 1] && MIN(S[i + 1].at) - (a + s.m) <= 5 && !core.val(n.d, S[i + 1].tid) ? ', then ' + S[i + 1].t : ''; push('session', n.d + ':' + s.id + ':' + s.at, s.t + ' at ' + s.at, s.m + ' min' + then, 'today'); });
    if (at('21:00')) { const left = core.day(n.d).t.filter((t) => t.kind !== 'sleep' && core.frac(n.d, t) < .999 && !(t.session && MIN(t.at) + t.m > n.m)); if (left.some((t) => !t.at || MIN(t.at) <= n.m)) push('evening', n.d, left.length + ' to go today', list([...new Set(left.map((t) => t.t))]), 'today'); }
    const y = add(n.d, -1); if (at('08:30') && y >= core.start && mon(y) === mon(n.d)) { const m = core.sessionsOn(y).filter((s) => !core.val(y, s.tid)); if (m.length) { const s = m[0], f = s.moves < 2 && core.freeSlots(s, n)[0]; push('missed', y, m.length > 1 ? m.length + ' sessions missed yesterday' : s.t + ' was missed yesterday', f ? 'Move ' + (m.length > 1 ? s.t : 'it') + ' to ' + (f.d === n.d ? 'today' : DAYS[dow(f.d)]) + ' at ' + f.at + '?' : 'You can still make up for it this week', 'today'); } } }
  if (dow(n.d) === 6 && at('19:00')) { const w = core.tasksOn(n.d).filter((t) => (t.kind === 'journal' || t.kind === 'check') && core.frac(n.d, t) < .999); if (w.length) push('sunday', n.d, 'Close your week', w.length > 1 ? 'Your three lines and the Sunday check' : w[0].kind === 'journal' ? 'Your three lines are waiting' : 'Your Sunday check is waiting', 'today'); }
  if (n.d === core.start && at('08:30')) push('month', n.d, 'Your year starts today', 'Open Better Me and fill your first tile', 'month'); else if (D(n.d).getDate() === 1 && at('10:00')) push('month', n.d, 'A new month', 'Choose what you will work on', 'month');
  return out; }
export const spinTime = (n) => n.m >= 720 && n.m < 720 + WIN;
export function dueSpins(core, n, prefs = {}) { if (prefs.spin === false || n.d < core.start || !spinTime(n)) return []; return core.spins(n.d).map((s) => ({ tag: 'spin:' + s.w + ':' + s.src, t: s.w === 'gold' ? 'A gold spin is ready' : 'Your wheel is ready', b: s.why, u: 'rewards' })); }
// The rows each check needs, so that very little is read every five minutes
export const need = (d) => { const m = mon(d); return ['board', 'set:notif', 'plan:%', 'away:' + m, ...[...Array(7)].map((_, i) => 'mv:' + add(m, i) + ':%'), 'd:' + d + ':%', 'd:' + add(d, -1) + ':%', 'wk:%:' + m]; };
