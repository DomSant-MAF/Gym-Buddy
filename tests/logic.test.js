import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { EXERCISES, BY_ID, EQUIPMENT, PATTERNS, availableWith } from '../js/exercises.js';
import * as G from '../js/logic.js';

const profile = { goals: ['Get stronger'], goalNote: '', experience: 'Beginner', age: '40', days: 3, minutes: 45, limits: 'sore knee', gymEquipment: ['dumbbells', 'bench'], roadEquipment: [] };
const plan = (gym, road = { ex: 'push-up', sets: 3, reps: '8-10' }) => JSON.stringify({ name: 'P', weeks: 4, sessions: [{ title: 'A', gym: [gym], road: [road] }] });
const ok = { ex: 'goblet-squat', sets: 3, reps: '8-10', weight: 16, rest: 90 };

test('library is complete and consistent', () => {
  assert.equal(new Set(EXERCISES.map(e => e.id)).size, EXERCISES.length);
  for (const e of EXERCISES) {
    assert.ok(e.steps.length >= 4 && e.tip && PATTERNS[e.pattern], e.id);
    assert.ok(e.equip.every(q => EQUIPMENT[q]), e.id);
    if (e.harder) assert.ok(BY_ID[e.harder], e.id);
  }
  const road = availableWith([]).map(e => e.pattern);
  for (const p of ['squat', 'hinge', 'lunge', 'push', 'press', 'pull', 'core', 'cardio']) assert.ok(road.includes(p), p);
});
test('weeks start on Monday, across years', () => {
  assert.equal(G.weekStart('2027-01-01'), '2026-12-28');
  assert.equal(G.weekStart('2026-12-28'), '2026-12-28');
  assert.equal(G.weekStart('2027-01-03'), '2026-12-28');
});
const targets = [{ from: '2026-11-30', days: 2 }];
const wk = ['2026-11-30', '2026-12-02', '2026-12-08', '2026-12-10'];
test('streak counts weeks, not days, and the current week cannot break it', () => {
  const s = G.streakInfo({ dates: wk, targets, today: '2026-12-15' });
  assert.deepEqual([s.streak, s.best, s.done, s.target], [2, 2, 0, 2]);
});
test('a missed week resets the streak, illness freezes it', () => {
  const later = [...wk, '2026-12-22', '2026-12-23'];
  assert.equal(G.streakInfo({ dates: later, targets, today: '2026-12-24' }).streak, 1);
  assert.equal(G.streakInfo({ dates: later, targets, today: '2026-12-24', pauses: [{ from: '2026-12-15', to: '2026-12-18' }] }).streak, 3);
  assert.equal(G.streakInfo({ dates: wk, targets, today: '2027-01-20', pauses: [{ from: '2026-12-15', to: null }] }).streak, 2);
});
test('changing the target does not rewrite past weeks', () => {
  assert.equal(G.streakInfo({ dates: wk, targets: [...targets, { from: '2026-12-14', days: 5 }], today: '2026-12-15' }).streak, 2);
});
const last = (rating, sets) => ({ rating, at: 10, sets: sets.map(([w, r]) => ({ w: String(w), r: String(r) })) });
test('suggestions follow ratings', () => {
  const ex = BY_ID['goblet-squat'], three = r => [[20, r], [20, r], [20, r]];
  assert.equal(G.suggest(ex, ok, last('easy', three(8))).weight, 22.5);
  assert.equal(G.suggest(ex, ok, last('hard', three(6))).weight, 18);
  assert.equal(G.suggest(ex, ok, last('hard', three(9))).weight, 20);
  assert.equal(G.suggest(ex, ok, last('right', three(10))).weight, 22.5);
  const same = G.suggest(ex, ok, last('right', three(8)));
  assert.deepEqual([same.weight, same.reps], [20, 9]);
  assert.equal(G.suggest(ex, ok, last('easy', three(8)), 99).weight, 16, 'a newer plan wins');
  assert.equal(G.suggest(ex, ok, null).weight, 16);
  const pu = G.suggest(BY_ID['push-up'], { sets: 3, reps: '8-10' }, last('easy', [['', 10], ['', 10], ['', 10]]));
  assert.deepEqual([pu.reps, pu.harder], [12, 'feet-raised-push-up']);
});
test('reads a plan with chat text around it and curly quotes', () => {
  assert.equal(G.parsePlan('Here you go!\n```json\n' + plan(ok) + '\n```\nEnjoy', profile).plan.sessions[0].gym[0].weight, 16);
  assert.ok(G.parsePlan('{“sessions”:[{“gym”:[{“ex”:“push-up”,“sets”:3,“reps”:10}],“road”:[{“ex”:“push-up”,“sets”:3,“reps”:“8–10”}]}]}', profile).plan);
});
test('rejects bad plans and warns about missing equipment', () => {
  for (const bad of ['', 'hello', plan(ok).slice(0, -8), '{"sessions":[]}', '{"sessions":[null]}', plan({ ...ok, ex: 'made-up' }), plan({ ...ok, ex: 'constructor' }), plan({ ...ok, sets: 99 }), plan({ ...ok, reps: 'lots' }), plan(null)])
    assert.ok(G.parsePlan(bad, profile).errors.length, bad);
  assert.equal(G.parsePlan(plan({ ...ok, ex: 'back-squat' }), profile).warnings.length, 1);
});
test('request includes answers, results, notes and only usable exercises', () => {
  const w = [{ date: '2026-12-20', title: 'A', place: 'gym', items: [{ ex: 'goblet-squat', rating: 'easy', note: 'felt light', sets: [{ w: '20', r: '10' }] }] }];
  const r = G.buildRequest(profile, w, '2026-12-30');
  for (const s of ['sore knee', '20kg x 10', 'too easy', 'felt light', 'goblet-squat*']) assert.ok(r.includes(s), s);
  assert.ok(!r.includes('back-squat') && !r.includes('leg-press'));
});
test('backups are checked', () => {
  assert.ok(G.validBackup({ app: 'gym-buddy', state: { workouts: [], targets: [], pauses: [] } }));
  assert.ok(!G.validBackup({ state: {} }) && !G.validBackup(null) && !G.validBackup([]));
});
test('every file the offline copy needs exists', () => {
  const files = readFileSync('sw.js', 'utf8').match(/FILES = (\[.*?\])/)[1].replaceAll("'", '"');
  for (const f of JSON.parse(files)) assert.ok(f === './' || existsSync(f), f);
});
