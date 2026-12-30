// Pure rules with no screen or storage code, so they can be tested with `node --test`.
import { BY_ID, availableWith, ROAD_EQUIPMENT } from './exercises.js';

const pad = n => String(n).padStart(2, '0');
export const localDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const addDays = (iso, n) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
export const weekStart = iso => {
  const [y, m, d] = iso.split('-').map(Number);
  return addDays(iso, -((new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7)); // Monday
};

export const num = v => {
  if (v === null || v === undefined || String(v).trim() === '') return null;
  const n = Number(String(v).trim().replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : null;
};
export const parseReps = v => {
  const m = String(v ?? '').trim().match(/^(\d{1,3})(?:\s*(?:-|–|—|to)\s*(\d{1,3}))?$/);
  if (!m) return null;
  const lo = +m[1], hi = m[2] ? +m[2] : lo;
  return lo > 0 && hi >= lo ? { lo, hi } : null;
};
export const unitWord = (ex, n) => ({ reps: n === 1 ? 'rep' : 'reps', secs: 'sec', mins: 'min' })[ex.unit];

// ---------- Streak: weeks in a row that hit the target. Illness freezes it; travel does not. ----------
export function targetFor(week, targets) {
  let t = targets[0]?.days ?? 1;
  for (const x of targets) if (x.from <= week) t = x.days;
  return t;
}
export function streakInfo({ dates, targets, pauses = [], today }) {
  const thisWeek = weekStart(today), counts = {};
  for (const d of dates) counts[weekStart(d)] = (counts[weekStart(d)] || 0) + 1;
  const weeks = Object.keys(counts).sort();
  let streak = 0, best = 0;
  for (let w = weeks[0] ?? thisWeek; w <= thisWeek; w = addDays(w, 7)) {
    const end = addDays(w, 6);
    const ill = pauses.some(p => p.from <= end && (p.to === null || p.to >= w));
    if ((counts[w] || 0) >= targetFor(w, targets)) streak++;
    else if (w !== thisWeek && !ill) streak = 0;
    best = Math.max(best, streak);
  }
  return { streak, best, done: counts[thisWeek] || 0, target: targetFor(thisWeek, targets), paused: pauses.some(p => p.to === null) };
}

// ---------- What to aim for next time ----------
export function lastResult(workouts, exId) {
  for (let i = workouts.length - 1; i >= 0; i--) {
    const item = workouts[i].items.find(x => x.ex === exId && x.sets.length);
    if (item) return { ...item, date: workouts[i].date, at: workouts[i].startedAt };
  }
  return null;
}
const half = n => Math.round(n * 2) / 2;
export function suggest(ex, target, last, planImportedAt = 0) {
  const { lo, hi } = parseReps(target.reps);
  const planned = num(target.weight);
  if (!last) {
    return { weight: ex.load ? planned : null, reps: lo, kind: 'first',
      text: !ex.load ? 'First time doing this one.'
        : planned ? 'First time: start here and adjust if it feels wrong.'
        : 'First time: pick a weight you could lift for about 2 more reps than the target.' };
  }
  const weights = last.sets.map(s => num(s.w)).filter(w => w !== null);
  const w = weights.length ? Math.max(...weights) : null;
  const min = Math.min(...last.sets.map(s => num(s.r) ?? 0));
  const allSets = last.sets.length >= target.sets;
  // A plan made after the last workout already took those results into account.
  if (ex.load && planned !== null && last.at < planImportedAt)
    return { weight: planned, reps: lo, kind: 'plan', text: 'Weight set by your new plan.' };
  const bump = { reps: 2, secs: 10, mins: 2 }[ex.unit], small = { reps: 1, secs: 5, mins: 1 }[ex.unit];
  const kg = n => `${n} kg`;

  if (last.rating === 'easy') {
    if (ex.load) {
      if (!w) return { weight: planned, reps: lo, kind: 'up', text: 'Too easy last time. Add some weight.' };
      return { weight: half(w + ex.step), reps: lo, kind: 'up', text: `Too easy last time. Go up to ${kg(half(w + ex.step))}.` };
    }
    const reps = Math.max(min + bump, lo);
    const harder = BY_ID[ex.harder];
    return { weight: null, reps, kind: 'up', harder: min >= hi && harder ? harder.id : undefined,
      text: `Too easy last time. Aim for ${reps} ${unitWord(ex, reps)}${min >= hi && harder ? `, or swap to ${harder.name.toLowerCase()}` : ''}.` };
  }
  if (last.rating === 'hard') {
    if (min < lo && ex.load && w) {
      const down = half(w * 0.9);
      return { weight: down, reps: lo, kind: 'down', text: `Too hard last time. Drop to ${kg(down)}.` };
    }
    const reps = ex.load ? lo : Math.max(1, Math.min(min, lo));
    return { weight: w, reps, kind: 'same', text: 'Tough last time. Repeat it until it feels better.' };
  }
  if (allSets && min >= hi) {
    if (ex.load && w) return { weight: half(w + ex.step), reps: lo, kind: 'up', text: `You hit every rep last time. Go up to ${kg(half(w + ex.step))}.` };
    const reps = min + small;
    return { weight: w, reps, kind: 'up', text: `You hit the target last time. Aim for ${reps} ${unitWord(ex, reps)}.` };
  }
  const reps = Math.min(hi, Math.max(lo, min + small));
  return { weight: w, reps, kind: 'same', text: ex.load && w ? `Stay at ${kg(w)} and aim for ${reps} ${unitWord(ex, reps)}.` : `Aim for ${reps} ${unitWord(ex, reps)}.` };
}

// ---------- Reading a plan pasted from Claude ----------
export function parsePlan(text, profile) {
  const a = text.indexOf('{'), b = text.lastIndexOf('}');
  if (a < 0 || b <= a) return { errors: ['I couldn’t find a plan in that text. Copy Claude’s whole reply and paste it again.'] };
  const raw = text.slice(a, b + 1);
  let data;
  try { data = JSON.parse(raw); } catch {
    try { data = JSON.parse(raw.replace(/[“”]/g, '"').replace(/\u00a0/g, ' ')); } catch {
      return { errors: ['The plan looks cut off or damaged. Copy Claude’s whole reply and paste it again.'] };
    }
  }
  const errors = [], warnings = [];
  const str = (v, max) => typeof v === 'string' ? v.trim().slice(0, max) : '';
  if (!Array.isArray(data.sessions) || !data.sessions.length) return { errors: ['The plan has no workout sessions in it.'] };
  if (data.sessions.length > 7) errors.push('The plan has more than 7 sessions.');
  const plan = { name: str(data.name, 60) || 'My plan', weeks: Math.min(12, Math.max(1, Math.round(num(data.weeks) || 4))), sessions: [] };
  data.sessions.forEach((s, i) => {
    const title = str(s?.title, 60) || `Session ${i + 1}`;
    const session = { title, focus: str(s?.focus, 120), gym: [], road: [] };
    for (const place of ['gym', 'road']) {
      const where = `${title} (${place})`;
      const equipment = place === 'gym' ? profile.gymEquipment : profile.roadEquipment;
      if (!Array.isArray(s?.[place]) || !s[place].length) { errors.push(`${where} has no exercises.`); continue; }
      for (const x of s[place]) {
        const id = str(x?.ex, 60), ex = Object.hasOwn(BY_ID, id) ? BY_ID[id] : null;
        if (!ex) { errors.push(`${where} uses “${id || 'unnamed'}”, which isn’t in the exercise library.`); continue; }
        const sets = num(x.sets), reps = parseReps(x.reps);
        if (!Number.isInteger(sets) || sets < 1 || sets > 10) { errors.push(`${where}: ${ex.name} needs between 1 and 10 sets.`); continue; }
        if (!reps) { errors.push(`${where}: ${ex.name} has an unclear target (“${str(String(x.reps ?? ''), 20)}”).`); continue; }
        const missing = ex.equip.filter(q => !equipment.includes(q));
        if (missing.length) warnings.push(`${where}: ${ex.name} needs equipment you didn’t list.`);
        session[place].push({ ex: id, sets, reps: reps.lo === reps.hi ? `${reps.lo}` : `${reps.lo}-${reps.hi}`,
          weight: ex.load ? num(x.weight) : null, rest: Math.min(600, Math.round(num(x.rest) ?? 60)), note: str(x.note, 200) });
      }
    }
    plan.sessions.push(session);
  });
  return errors.length ? { errors } : { plan, warnings, errors: [] };
}

// ---------- The request to paste into Claude ----------
export function describeItem(item) {
  const ex = BY_ID[item.ex];
  const sets = item.sets.map(s => ex.load && num(s.w) !== null ? `${s.w}kg x ${s.r}` : `${s.r}`).join(', ');
  return `${item.ex}: ${sets}${ex.load ? '' : ' ' + ex.unit}`;
}
export function buildRequest(profile, workouts, today, extra = '') {
  const recent = workouts.filter(w => w.date >= addDays(today, -42)).slice(-24);
  const words = { easy: 'too easy', right: 'about right', hard: 'too hard' };
  const log = recent.map(w => `${w.date} ${w.title} (${w.place})\n` + w.items.map(i =>
    `  - ${describeItem(i)}${i.rating ? ` [${words[i.rating]}]` : ''}${i.note ? ` note: ${i.note}` : ''}`).join('\n')).join('\n');
  const ids = eq => availableWith(eq).map(e => `${e.id}${e.load ? '*' : ''}${e.unit === 'reps' ? '' : ` (${e.unit})`}`).join(', ');
  return `Please act as my strength coach and create my next workout plan. My Gym Buddy app will read your reply, so follow the format at the end exactly.

ABOUT ME
- Goals: ${[...profile.goals, profile.goalNote].filter(Boolean).join('; ') || 'general fitness'}
- Experience: ${profile.experience}
- Age: ${profile.age || 'not given'}
- Training days a week: ${profile.days}
- Time per session: about ${profile.minutes} minutes, including warm-up and rest
- Injuries or limits: ${profile.limits || 'none given'}
${extra.trim() ? `- For this plan: ${extra.trim()}\n` : ''}
MY RECENT WORKOUTS
${log || 'None yet. This is my first plan, so start conservatively.'}

RULES
- Create exactly ${profile.days} session${profile.days === 1 ? '' : 's'}. I repeat them each week.
- Give every session two versions: "gym" and "road". The road version is for when I travel, and should train the same muscles with a similar effort.
- Use only the exercise ids listed below. Do not invent new ones.
- Start each version with a short warm-up exercise.
- Use my recent results, ratings and notes to adjust the difficulty.
- Work around my injuries or limits.
- "reps" is a number or a range like "8-10". For ids marked (secs) or (mins) it means seconds or minutes.
- "weight" is in kg, and only for ids marked *. When an exercise uses two dumbbells, give the weight of one. Leave it out if you can't judge a sensible weight from my results.
- "rest" is in seconds. Keep each "note" to one short sentence, or leave it out.

GYM EXERCISE IDS
${ids(profile.gymEquipment)}

ROAD EXERCISE IDS
${ids(profile.roadEquipment.filter(q => ROAD_EQUIPMENT.includes(q)))}

FORMAT
Reply with one code block containing only valid JSON in this shape:
{
  "name": "Plan name",
  "weeks": 4,
  "sessions": [
    {
      "title": "Full body A",
      "focus": "One short line about the session",
      "gym": [{ "ex": "exercise-id", "sets": 3, "reps": "8-10", "weight": 20, "rest": 90, "note": "Optional tip" }],
      "road": [{ "ex": "exercise-id", "sets": 3, "reps": "10-15", "rest": 60 }]
    }
  ]
}`;
}

export function nextSessionIndex(plan, workouts) {
  for (let i = workouts.length - 1; i >= 0; i--)
    if (workouts[i].planId === plan.id) return (workouts[i].session + 1) % plan.sessions.length;
  return 0;
}

// Checks a backup file before it replaces anything.
export function validBackup(d) {
  return !!d && d.app === 'gym-buddy' && !!d.state && Array.isArray(d.state.workouts) && Array.isArray(d.state.targets) && Array.isArray(d.state.pauses)
    && d.state.workouts.every(w => w && typeof w.date === 'string' && /^\d{4}-\d\d-\d\d$/.test(w.date) && Array.isArray(w.items)
      && w.items.every(i => Object.hasOwn(BY_ID, i.ex) && Array.isArray(i.sets)));
}
