import { EXERCISES, BY_ID, EQUIPMENT, ROAD_EQUIPMENT, PATTERNS, availableWith, videoUrl } from './exercises.js';
import * as G from './logic.js';

const KEY = 'gym-buddy:v1';
const blank = () => ({ profile: null, plan: null, workouts: [], active: null, targets: [], pauses: [], place: 'gym', backupAt: null });
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const view = $('#view'), nav = $('#nav');

let state = blank(), loadError = false;
try { const saved = localStorage.getItem(KEY); if (saved) state = { ...blank(), ...JSON.parse(saved) }; } catch { loadError = true; }
function save() {
  if (loadError) return;
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch { toast('Your phone couldn’t save that. Free up some space, then try again.'); }
}

let screen = 'today', arg = null, draft = null, pending = null, offlineReady = false, search = '';
const go = (s, a = null) => { screen = s; arg = a; render(); scrollTo(0, 0); };
let toastTimer;
function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, 4000); }

const niceDate = iso => new Date(iso + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const placeName = p => p === 'gym' ? 'Gym' : 'On the road';
const targetText = x => { const ex = BY_ID[x.ex]; return `${x.sets} × ${x.reps.replace('-', '–')} ${G.unitWord(ex, 2)}${ex.side ? ' each side' : ''}`; };
const streak = () => G.streakInfo({ dates: state.workouts.map(w => w.date), targets: state.targets, pauses: state.pauses, today: G.localDate() });

// The week drawn as a barbell: one pair of plates for each session you planned.
function barbell(done, target) {
  const n = Math.min(7, Math.max(target, done)), cols = ['red', 'blue', 'yellow', 'green', 'red', 'blue', 'yellow'];
  let s = '<rect class="bar" x="4" y="56" width="332" height="8" rx="4"/><rect class="bar" x="118" y="50" width="6" height="20" rx="2"/><rect class="bar" x="216" y="50" width="6" height="20" rx="2"/>';
  for (let i = 0; i < n; i++) {
    const h = 104 - i * 9, c = i < done ? cols[i] : 'empty';
    for (const x of [103 - i * 15, 224 + i * 15]) s += `<rect class="plate ${c}" x="${x}" y="${60 - h / 2}" width="13" height="${h}" rx="4"/>`;
  }
  return `<svg class="barbell" viewBox="0 0 340 120" role="img" aria-label="${done} of ${target} sessions done this week">${s}</svg>`;
}

const placeToggle = () => `<div class="seg" role="group" aria-label="Where are you training?">${['gym', 'road'].map(p =>
  `<button data-act="place" data-v="${p}" aria-pressed="${state.place === p}">${placeName(p)}</button>`).join('')}</div>`;
const exRows = items => `<ul class="rows">${items.map(x => `<li><button class="row" data-act="guide" data-v="${x.ex}"><span><b>${esc(BY_ID[x.ex].name)}</b>${x.note ? `<small>${esc(x.note)}</small>` : ''}</span><span class="num">${targetText(x)}</span></button></li>`).join('')}</ul>`;

// ---------- Screens ----------
const screens = {
  today() {
    const s = streak(), left = Math.max(0, s.target - s.done);
    const hero = `<section class="hero"><p class="big">${s.streak}</p><p class="lead">${s.streak === 1 ? 'week' : 'weeks'} in a row<small>Best: ${s.best}</small></p>
      ${barbell(s.done, s.target)}<p class="week">${s.paused ? 'Your streak is paused while you recover.' : left ? `${s.done} of ${s.target} done this week. ${left} to go.` : 'You’ve hit your target this week.'}</p></section>`;
    let body = '';
    if (state.active) body = `<section><h2>${esc(state.active.title)} is in progress</h2><button class="primary" data-act="resume">Continue workout</button></section>`;
    else if (!state.plan) body = `<section><h2>Get your first plan</h2><p>The app writes the request, Claude writes the plan, and you paste it back here.</p><button class="primary" data-act="go" data-v="plan">Create a plan</button></section>`;
    else {
      const i = arg ?? G.nextSessionIndex(state.plan, state.workouts), x = state.plan.sessions[i];
      body = `<section><label class="field">Next session<select id="pick">${state.plan.sessions.map((q, k) => `<option value="${k}" ${k === i ? 'selected' : ''}>${esc(q.title)}</option>`).join('')}</select></label>
        ${x.focus ? `<p>${esc(x.focus)}</p>` : ''}${placeToggle()}<button class="primary" data-act="start" data-v="${i}">Start workout</button>${exRows(x[state.place])}</section>`;
    }
    const old = state.workouts.length >= 3 && (!state.backupAt || Date.now() - state.backupAt > 14 * 864e5);
    return `${installHint()}${hero}${old ? '<p class="note">Your workouts are stored only on this device. <button class="link" data-act="backup">Save a backup</button></p>' : ''}${body}
      <section>${s.paused ? '<button data-act="well">I’m better, restart my streak</button>' : '<button data-act="ill">I’m ill, pause my streak</button>'}</section>`;
  },

  plan() {
    const p = state.plan;
    return `<h1>Plan</h1>${p ? `<section><h2>${esc(p.name)}</h2><p>Added ${niceDate(G.localDate(new Date(p.importedAt)))}. Made to last ${plural(p.weeks, 'week')}.</p>${placeToggle()}
      ${p.sessions.map(s => `<h3>${esc(s.title)}</h3>${exRows(s[state.place])}`).join('')}</section>` : ''}
      <section><h2>${p ? 'Get a new plan' : 'Create your plan'}</h2>
      <h3>1. Copy the request</h3><p>It includes your setup answers${state.workouts.length ? ', recent results and notes' : ''}.</p>
      <label class="field">Anything special this time? (optional)<textarea id="extra" rows="2" placeholder="For example: more upper body, or away for two weeks"></textarea></label>
      <button class="primary" data-act="copy">Copy request</button><textarea id="request" rows="6" readonly hidden aria-label="Request for Claude"></textarea>
      <h3>2. Ask Claude</h3><p>Open Claude, start a new chat, then paste and send the request.</p>
      <h3>3. Paste the plan here</h3><label class="field">Claude’s reply<textarea id="reply" rows="5" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Paste the whole reply"></textarea></label>
      <div id="problems" role="alert"></div><button class="primary" data-act="check">Check plan</button></section>`;
  },

  preview() {
    const { plan, warnings } = pending;
    return `<h1>${esc(plan.name)}</h1><p>Check it looks right before you use it. ${plural(plan.sessions.length, 'session')} for ${plural(plan.weeks, 'week')}.</p>
      ${warnings.length ? `<div class="problem"><b>Worth checking</b><ul>${warnings.map(w => `<li>${esc(w)}</li>`).join('')}</ul></div>` : ''}
      <button class="primary" data-act="use">Use this plan</button><button data-act="go" data-v="plan">Cancel</button>${state.plan ? '<p>This replaces your current plan. Your workout history stays.</p>' : ''}
      ${plan.sessions.map(s => `<section><h2>${esc(s.title)}</h2><p>${esc(s.focus)}</p><h3>Gym</h3>${exRows(s.gym)}<h3>On the road</h3>${exRows(s.road)}</section>`).join('')}`;
  },

  workout() {
    const a = state.active;
    return `<h1>${esc(a.title)}</h1><p>${placeName(a.place)}. Everything saves as you go.</p>${a.items.map(workoutCard).join('')}
      <button class="primary" data-act="finish">Finish workout</button><button class="danger" data-act="discard">Discard workout</button>`;
  },

  history() {
    const w = [...state.workouts].reverse();
    return `<h1>History</h1>${w.length ? `<ul class="rows">${w.map(x => `<li><button class="row" data-act="log" data-v="${x.id}"><span><b>${esc(x.title)}</b><small>${niceDate(x.date)}, ${placeName(x.place).toLowerCase()}</small></span><span class="num">${plural(x.items.reduce((n, i) => n + i.sets.length, 0), 'set')}</span></button></li>`).join('')}</ul>` : '<p>Your finished workouts will appear here.</p>'}`;
  },

  log() {
    const w = state.workouts.find(x => x.id === arg);
    if (!w) return screens.history();
    const r = { easy: 'Too easy', right: 'About right', hard: 'Too hard' };
    return `<button class="back" data-act="go" data-v="history">Back to history</button><h1>${esc(w.title)}</h1><p>${niceDate(w.date)}, ${placeName(w.place).toLowerCase()}, ${plural(Math.max(1, Math.round((w.endedAt - w.startedAt) / 6e4)), 'minute')}</p>
      ${w.items.map(i => `<section><h2>${esc(BY_ID[i.ex].name)}</h2><p class="num">${setsText(i)}</p>${i.rating ? `<p>${r[i.rating]}</p>` : ''}${i.note ? `<p class="quote">${esc(i.note)}</p>` : ''}</section>`).join('')}
      <button class="danger" data-act="delete" data-v="${w.id}">Delete this workout</button>`;
  },

  exercises() {
    return `<h1>Exercises</h1><label class="field">Search<input id="search" type="search" value="${esc(search)}" placeholder="Name or muscle"></label><div id="results">${exerciseList()}</div>`;
  },

  settings() {
    const p = state.profile;
    return `<h1>Settings</h1><section><h2>Your setup</h2><p>${esc([...p.goals, p.goalNote].filter(Boolean).join(', '))}. ${plural(p.days, 'day')} a week, ${p.minutes} minutes each.</p><button data-act="edit">Change my answers</button></section>
      <section><h2>Backup</h2><p>Your workouts are stored only on this device. Save a backup to Files or iCloud Drive now and then.${state.backupAt ? ` Last backup: ${niceDate(G.localDate(new Date(state.backupAt)))}.` : ''}</p>
      <button class="primary" data-act="backup">Save a backup</button><label class="btn">Restore a backup<input id="restore" type="file" accept=".json,application/json" class="hide"></label></section>
      <section><h2>Offline</h2><p id="offline">${offlineText()}</p></section>`;
  },

  setup() {
    const d = draft, last = setupSteps.length - 1;
    return `<p class="step">Step ${d.step + 1} of ${last + 1}</p>${d.step === 0 && !state.profile ? installHint() : ''}<form id="setup">${setupSteps[d.step](d.p)}<div id="problems" role="alert"></div>
      <button class="primary">${d.step === last ? 'Save' : 'Next'}</button></form>${d.step ? '<button data-act="stepback">Back</button>' : ''}${state.profile ? '<button data-act="go" data-v="settings">Cancel</button>' : ''}
      ${!state.profile && d.step === 0 ? '<label class="btn">I have a backup to restore<input id="restore" type="file" accept=".json,application/json" class="hide"></label>' : ''}`;
  },

  broken: () => `<h1>Your saved data couldn’t be opened</h1><p>Nothing has been deleted. Close the app and open it again. If this keeps happening, restore your latest backup.</p><label class="btn">Restore a backup<input id="restore" type="file" accept=".json,application/json" class="hide"></label>`,
};

const offlineText = () => offlineReady ? 'Ready. You can open and use the app with no internet.' : 'Not ready yet. Keep the app open with internet until this changes.';
const setsText = i => { const ex = BY_ID[i.ex]; return i.sets.map(s => ex.load && s.w !== '' ? `${esc(s.w)} kg × ${esc(s.r)}` : `${esc(s.r)} ${G.unitWord(ex, 2)}`).join(', '); };
function installHint() {
  const ios = /iPhone|iPad/.test(navigator.userAgent), installed = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  return ios && !installed ? '<p class="note"><b>Add this to your Home Screen first.</b> Tap Share, then Add to Home Screen, and open it from there. Anything you enter in Safari won’t carry over unless you save a backup.</p>' : '';
}
function exerciseList() {
  const q = search.trim().toLowerCase();
  const hit = EXERCISES.filter(e => (e.name + ' ' + e.muscles).toLowerCase().includes(q));
  return Object.entries(PATTERNS).map(([k, label]) => {
    const xs = hit.filter(e => e.pattern === k);
    return xs.length ? `<h2>${label}</h2><ul class="rows">${xs.map(e => `<li><button class="row" data-act="guide" data-v="${e.id}"><span><b>${e.name}</b><small>${e.muscles}</small></span></button></li>`).join('')}</ul>` : '';
  }).join('') || '<p>No exercises match that search.</p>';
}

function workoutCard(it, i) {
  const ex = BY_ID[it.ex], last = G.lastResult(state.workouts, it.ex);
  return `<section class="card" id="ex${i}"><div class="cardhead"><h2>${esc(ex.name)}</h2><p class="num">${targetText(it.target)}</p></div>
    <p class="hint ${it.hint.kind}">${esc(it.hint.text)}</p>
    ${last ? `<p class="last"><b>Last time (${niceDate(last.date)}):</b> ${setsText(last)}${last.note ? `<br><b>Your note:</b> ${esc(last.note)}` : ''}</p>` : ''}
    ${it.target.note ? `<p>${esc(it.target.note)}</p>` : ''}
    <div class="sets ${ex.load ? '' : 'noload'}"><span>Set</span>${ex.load ? `<span>${ex.each ? 'kg each' : 'kg'}</span>` : ''}<span>${{ reps: 'Reps', secs: 'Seconds', mins: 'Minutes' }[ex.unit]}</span><span>Done</span>
    ${it.sets.map((s, k) => `<b>${k + 1}</b>${ex.load ? `<input data-set="${i},${k},w" inputmode="decimal" autocomplete="off" value="${esc(s.w)}" aria-label="${esc(ex.name)} set ${k + 1} weight">` : ''}
      <input data-set="${i},${k},r" inputmode="numeric" autocomplete="off" value="${esc(s.r)}" aria-label="${esc(ex.name)} set ${k + 1} ${ex.unit}"><button class="tick" data-act="tick" data-v="${i},${k}" aria-pressed="${s.done}" aria-label="${esc(ex.name)} set ${k + 1} done"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13l5 5L20 7"/></svg></button>`).join('')}</div>
    <div class="tools"><button data-act="addset" data-v="${i}">Add set</button>${it.sets.length > 1 ? `<button data-act="dropset" data-v="${i}">Remove set</button>` : ''}<button data-act="guide" data-v="${it.ex}">How to</button><button data-act="swap" data-v="${i}">Swap</button></div>
    <p class="ask">How did it feel?</p><div class="seg three" role="group" aria-label="How did ${esc(ex.name)} feel?">${[['easy', 'Too easy'], ['right', 'About right'], ['hard', 'Too hard']].map(([v, t]) => `<button data-act="rate" data-v="${i},${v}" aria-pressed="${it.rating === v}">${t}</button>`).join('')}</div>
    <label class="field">Notes for next time<textarea data-note="${i}" rows="2">${esc(it.note)}</textarea></label></section>`;
}
const redrawCard = i => { $(`#ex${i}`).outerHTML = workoutCard(state.active.items[i], i); };

// ---------- Setup questions ----------
const checks = (name, options, chosen) => `<div class="checks">${options.map(([v, t]) => `<label><input type="checkbox" name="${name}" value="${esc(v)}" ${chosen.includes(v) ? 'checked' : ''}><span>${esc(t)}</span></label>`).join('')}</div>`;
const radios = (name, options, chosen) => checks(name, options, [String(chosen)]).replaceAll('type="checkbox"', 'type="radio"');
const same = a => a.map(x => [String(x), String(x)]);
const setupSteps = [
  p => `<h1>What are you training for?</h1><p>Choose as many as you like.</p>${checks('goals', same(['Get stronger', 'Build muscle', 'Lose body fat', 'Improve fitness', 'Move better', 'Stay healthy']), p.goals)}
    <label class="field">Anything more specific? (optional)<textarea name="goalNote" rows="2" placeholder="For example: do 10 pull-ups by June">${esc(p.goalNote)}</textarea></label>`,
  p => `<h1>How much training have you done?</h1>${radios('experience', [['Beginner (new or returning after a long break)', 'I’m new, or coming back after a long break'], ['Intermediate (training regularly for months)', 'I’ve trained regularly for some months'], ['Advanced (training consistently for years)', 'I’ve trained consistently for years']], p.experience)}
    <label class="field">Your age (optional)<input name="age" inputmode="numeric" value="${esc(p.age)}"></label>`,
  p => `<h1>How often will you train?</h1><p>This sets your weekly streak target, so choose what you can keep up.</p><h2>Days a week</h2><div class="pills">${radios('days', same([1, 2, 3, 4, 5, 6]), p.days)}</div>
    <h2>Minutes per session</h2><div class="pills">${radios('minutes', same([20, 30, 45, 60, 75, 90]), p.minutes)}</div>`,
  p => `<h1>What does your gym have?</h1><p>Tick everything you can use.</p>${checks('gymEquipment', Object.entries(EQUIPMENT), p.gymEquipment)}`,
  p => `<h1>What can you use on the road?</h1><p>Leave these blank for bodyweight only.</p>${checks('roadEquipment', ROAD_EQUIPMENT.map(k => [k, EQUIPMENT[k]]), p.roadEquipment)}`,
  p => `<h1>Any injuries or limits?</h1><label class="field">Include sore joints, medical conditions or movements to avoid<textarea name="limits" rows="4">${esc(p.limits)}</textarea></label>
    <p class="note">Check with a doctor before starting if you have a heart condition, chest pain, dizziness, a recent injury or surgery, or are pregnant.</p>`,
];
function openSetup() {
  draft = { step: 0, p: { goals: [], goalNote: '', experience: '', age: '', days: '', minutes: '', gymEquipment: [], roadEquipment: [], limits: '', ...structuredClone(state.profile || {}) } };
  go('setup');
}
function submitSetup(form) {
  const f = new FormData(form), p = draft.p;
  const problem = [
    () => { p.goals = f.getAll('goals'); p.goalNote = f.get('goalNote').trim(); return p.goals.length || p.goalNote ? '' : 'Choose at least one goal.'; },
    () => { p.experience = f.get('experience') || ''; p.age = f.get('age').trim(); return !p.experience ? 'Choose the option closest to you.' : p.age && !/^\d{1,3}$/.test(p.age) ? 'Enter your age as a number.' : ''; },
    () => { p.days = Number(f.get('days')) || ''; p.minutes = Number(f.get('minutes')) || ''; return p.days && p.minutes ? '' : 'Choose your days and minutes.'; },
    () => { p.gymEquipment = f.getAll('gymEquipment'); return ''; },
    () => { p.roadEquipment = f.getAll('roadEquipment'); return ''; },
    () => { p.limits = f.get('limits').trim(); return ''; },
  ][draft.step]();
  if (problem) { $('#problems').innerHTML = `<p class="problem">${problem}</p>`; return; }
  if (draft.step < setupSteps.length - 1) { draft.step++; go('setup'); return; }
  const first = !state.profile;
  state.profile = p;
  const from = G.weekStart(G.localDate());
  if (state.targets.at(-1)?.days !== p.days) state.targets = [...state.targets.filter(t => t.from < from), { from, days: p.days }];
  save(); draft = null;
  navigator.storage?.persist?.().catch(() => {});
  if (first) go('plan'); else { go('settings'); toast('Saved. Your next plan request will use these answers.'); }
}

// ---------- Workout ----------
function makeItem(target) {
  const ex = BY_ID[target.ex], hint = G.suggest(ex, target, G.lastResult(state.workouts, target.ex), state.plan?.importedAt);
  return { ex: target.ex, target, hint, note: '', rating: null,
    sets: Array.from({ length: target.sets }, () => ({ w: hint.weight === null ? '' : String(hint.weight), r: String(hint.reps), done: false })) };
}
let restEnd = 0, wake = null;
function startRest(secs) { restEnd = secs ? Date.now() + secs * 1000 : 0; tickRest(); }
function tickRest() {
  const el = $('#rest'), left = Math.ceil((restEnd - Date.now()) / 1000);
  if (!restEnd || screen !== 'workout') { el.hidden = true; return; }
  if (left < -20) { restEnd = 0; el.hidden = true; return; }
  el.hidden = false; el.classList.toggle('over', left <= 0);
  $('#resttext').textContent = left > 0 ? `Rest ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : 'Rest over. Next set.';
}
setInterval(tickRest, 500);
async function keepAwake() {
  if (screen === 'workout' && !wake && document.visibilityState === 'visible') {
    try { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } catch { /* not supported */ }
  } else if (screen !== 'workout' && wake) wake.release().catch(() => {});
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  keepAwake(); tickRest(); if (screen === 'today') render();
});

function openGuide(id) {
  const e = BY_ID[id];
  $('#sheetbody').innerHTML = `<h1>${e.name}</h1><p>${e.muscles}</p><ol>${e.steps.map(s => `<li>${s}</li>`).join('')}</ol><p class="note"><b>Tip:</b> ${e.tip}</p>
    <p>${e.equip.length ? 'Needs: ' + e.equip.map(q => EQUIPMENT[q].toLowerCase()).join(', ') + '.' : 'No gym equipment needed.'}</p><a class="btn" href="${videoUrl(e)}" target="_blank" rel="noopener">Find a video on YouTube (needs internet)</a>`;
  $('#sheet').showModal();
}
function openSwap(i) {
  const it = state.active.items[i], ex = BY_ID[it.ex];
  const kit = state.active.place === 'gym' ? state.profile.gymEquipment : state.profile.roadEquipment;
  const xs = availableWith(kit).filter(e => e.pattern === ex.pattern && e.id !== ex.id);
  $('#sheetbody').innerHTML = `<h1>Swap ${esc(ex.name.toLowerCase())}</h1>${it.sets.some(s => s.done) ? '<p>Sets you’ve ticked for this exercise will be cleared.</p>' : ''}${xs.length ? `<ul class="rows">${xs.map(e => `<li><button class="row" data-act="doswap" data-v="${i},${e.id}"><span><b>${e.name}</b><small>${e.muscles}</small></span></button></li>`).join('')}</ul>` : '<p>There’s no similar exercise for your equipment.</p>'}`;
  $('#sheet').showModal();
}
async function backup() {
  const name = `gym-buddy-${G.localDate()}.json`;
  const file = new File([JSON.stringify({ app: 'gym-buddy', version: 1, state })], name, { type: 'application/json' });
  try {
    if (navigator.canShare?.({ files: [file] }) && /iPhone|iPad/.test(navigator.userAgent)) await navigator.share({ files: [file] });
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); }
    state.backupAt = Date.now(); save(); render(); toast('Backup created.');
  } catch (e) { if (e.name !== 'AbortError') toast('The backup didn’t save. Try again.'); }
}
async function restore(file) {
  let d; try { d = JSON.parse(await file.text()); } catch { /* handled below */ }
  if (!G.validBackup(d)) { toast('That isn’t a Gym Buddy backup, so nothing was changed.'); return; }
  if ((state.workouts.length || loadError) && !confirm(`Replace everything in the app with this backup of ${plural(d.state.workouts.length, 'workout')}?`)) return;
  loadError = false; state = { ...blank(), ...d.state }; save(); draft = null;
  if (state.profile) go('today'); else openSetup();
  toast('Backup restored.');
}

const acts = {
  go: v => go(v), place: v => { state.place = v; save(); render(); }, guide: openGuide, log: v => go('log', v), edit: openSetup, backup,
  stepback: () => { draft.step--; go('setup'); }, resume: () => go('workout'), close: () => $('#sheet').close(), skiprest: () => startRest(0),
  ill: () => { if (confirm('Pause your streak while you’re ill? Travel days don’t need this, because road workouts count.')) { state.pauses.push({ from: G.localDate(), to: null }); save(); render(); } },
  well: () => { state.pauses.forEach(p => { p.to ??= G.localDate(); }); save(); render(); },
  async copy() {
    const text = G.buildRequest(state.profile, state.workouts, G.localDate(), $('#extra').value);
    try { await navigator.clipboard.writeText(text); toast('Copied. Now paste it into Claude.'); }
    catch { const t = $('#request'); t.hidden = false; t.value = text; t.focus(); t.select(); toast('Select all of the text and copy it.'); }
  },
  check() {
    const r = G.parsePlan($('#reply').value, state.profile);
    if (r.errors.length) {
      $('#problems').innerHTML = `<div class="problem"><b>This plan can’t be used yet</b><ul>${r.errors.map(e => `<li>${esc(e)}</li>`).join('')}</ul><p>If copying again doesn’t help, send this list to Claude and ask for a corrected plan.</p></div>`;
      return;
    }
    pending = r; go('preview');
  },
  use: () => { state.plan = { ...pending.plan, id: crypto.randomUUID(), importedAt: Date.now() }; pending = null; save(); go('today'); toast('Your plan is ready to use offline.'); },
  start(v) {
    if (state.active) { go('workout'); return; }
    const s = state.plan.sessions[+v], now = Date.now();
    state.active = { id: crypto.randomUUID(), planId: state.plan.id, session: +v, title: s.title, place: state.place, date: G.localDate(), startedAt: now, items: s[state.place].map(makeItem) };
    save(); go('workout');
  },
  tick(v) {
    const [i, k] = v.split(',').map(Number), it = state.active.items[i], s = it.sets[k];
    if (!s.done && !G.num(s.r)) { toast('Enter a number first.'); return; }
    if (!s.done && s.w !== '' && G.num(s.w) === null) { toast('Check the weight for this set.'); return; }
    s.done = !s.done; save(); redrawCard(i);
    if (s.done) startRest(it.target.rest);
  },
  addset(i) { const s = state.active.items[i].sets; s.push({ ...s.at(-1), done: false }); save(); redrawCard(i); },
  dropset(i) { state.active.items[i].sets.pop(); save(); redrawCard(i); },
  rate(v) { const [i, r] = v.split(','), it = state.active.items[i]; it.rating = it.rating === r ? null : r; save(); redrawCard(i); },
  swap: v => openSwap(+v),
  doswap(v) {
    const [i, id] = v.split(','), old = state.active.items[i], ex = BY_ID[id];
    const reps = BY_ID[old.ex].unit === ex.unit ? old.target.reps : { reps: '8-12', secs: '30-45', mins: '10-15' }[ex.unit];
    state.active.items[i] = makeItem({ ex: id, sets: old.target.sets, reps, weight: null, rest: old.target.rest, note: '' });
    save(); $('#sheet').close(); redrawCard(i);
  },
  finish() {
    const a = state.active, items = a.items.map(({ ex, sets, note, rating }) => ({ ex, note: note.trim(), rating, sets: sets.filter(s => s.done).map(({ w, r }) => ({ w: G.num(w) === null ? '' : String(G.num(w)), r: String(G.num(r)) })) })).filter(i => i.sets.length);
    if (!items.length) { toast('Tick at least one set before you finish.'); return; }
    const open = a.items.reduce((n, i) => n + i.sets.filter(s => !s.done).length, 0);
    if (open && !confirm(`${plural(open, 'set')} not ticked, so ${open === 1 ? 'it' : 'they'} won’t be saved. Finish anyway?`)) return;
    const { id, planId, session, title, place, date, startedAt } = a;
    state.workouts.push({ id, planId, session, title, place, date, startedAt, endedAt: Date.now(), items });
    state.active = null; restEnd = 0; save(); go('today');
    const s = streak(); toast(s.done >= s.target ? 'Workout saved. Weekly target hit!' : 'Workout saved.');
  },
  discard: () => { if (confirm('Discard this workout? Everything you logged in it will be lost.')) { state.active = null; restEnd = 0; save(); go('today'); } },
  delete: v => { if (confirm('Delete this workout? This can’t be undone.')) { state.workouts = state.workouts.filter(w => w.id !== v); save(); go('history'); } },
};

document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (b) acts[b.dataset.act](b.dataset.v);
  else if (e.target === $('#sheet')) $('#sheet').close();
});
document.addEventListener('submit', e => { e.preventDefault(); if (e.target.id === 'setup') submitSetup(e.target); });
document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.set) { const [i, k, f] = t.dataset.set.split(','); state.active.items[i].sets[k][f] = t.value.trim(); save(); }
  else if (t.dataset.note) { state.active.items[t.dataset.note].note = t.value; save(); }
  else if (t.id === 'search') { search = t.value; $('#results').innerHTML = exerciseList(); }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'pick') { arg = +t.value; render(); }
  else if (t.id === 'restore' && t.files[0]) { restore(t.files[0]); t.value = ''; }
  else if (t.dataset.set) { // carry a changed value to the sets below that aren't done yet
    const [i, k, f] = t.dataset.set.split(',');
    state.active.items[i].sets.forEach((s, n) => {
      if (n > +k && !s.done) { s[f] = t.value.trim(); const el = $(`[data-set="${i},${n},${f}"]`); if (el) el.value = s[f]; }
    });
    save();
  }
});

function render() {
  if (loadError) screen = 'broken';
  view.innerHTML = screens[screen]();
  nav.hidden = ['setup', 'broken', 'preview'].includes(screen);
  const tab = { log: 'history', workout: 'today' }[screen] || screen;
  nav.querySelectorAll('button').forEach(b => b.toggleAttribute('aria-current', b.dataset.v === tab));
  tickRest(); keepAwake();
}
if (loadError) render(); else if (!state.profile) openSetup(); else go(state.active ? 'workout' : 'today');

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.ready.then(() => { offlineReady = true; const el = $('#offline'); if (el) el.textContent = offlineText(); });
}
