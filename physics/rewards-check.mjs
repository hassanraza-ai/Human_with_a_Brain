// Run node physics/rewards-check.mjs from the repository root.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInThisContext } from 'node:vm';
import load from './mujoco.js';

const read = (p) => readFileSync(p, 'utf8');
const mj = await load();
const model = mj.MjModel.from_xml_string(read('physics/human.xml'));
// Supply a reproducible RNG to this test only. Browser runs use Web Crypto.
let seed = 104;
const rng = Object.create(Math);
rng.random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
const {
  Motor,
  createBody,
  RewardModel: R,
  Evolution,
} = runInThisContext(
  '(Math,crypto)=>{' +
    ['motor.js', 'physics.js', 'rewards.js', 'evolution.js'].map(read).join('\n') +
    ';return {Motor,createBody,RewardModel,Evolution}}',
)(rng);
const body = createBody(mj, model, JSON.parse(read('physics/servo.json')));
const bank = new Map(JSON.parse(read('brain/seed.json')).map((r) => [r.skill, r.weights]));
const evaluate = (weights, goal) => R.rollout(body, weights, goal);
const hand = { metric: 'height0', op: 'above', when: 'b', target: 148, points: 10 };
const fall = { metric: 'fall', op: 'above', when: 'cycle', target: 1, points: -20 };
const goal = { name: 'Reach', id: 'b90baac7-7572-4004-94f0-3023cc5070d4', rules: [hand, fall] };
assert.ok(R.valid(goal));
assert.ok(R.validList([goal]));
assert.ok(!R.validList([goal, goal]));
for (const invalid of [
  { points: 0 },
  { points: -101 },
  { points: NaN },
  { target: Infinity },
  { metric: 'unknown' },
  { when: 'never' },
  { op: 'constructor' },
  { metric: 'pose', reference: [0] },
]) {
  assert.ok(!R.validRule({ ...hand, ...invalid }));
}
assert.equal(R.match(hand, 148), 0.5);
assert.equal(R.match({ ...hand, op: 'near' }, 148), 1);
assert.ok(R.match({ ...hand, op: 'below' }, 100) > 0.9);
const posture = {
  metric: 'pose',
  reference: R.snapshot(body),
  target: 0,
  op: 'near',
  points: -8,
  when: 'cycle',
};
assert.ok(R.validRule(posture));
const meter = R.meter({ rules: [posture, fall] }, 308, body.stepSize);
meter.sample(body, 1);
assert.equal(meter.report().score, -8);
body.enable(false);
for (let step = 2; step <= 616; step++) {
  body.advance(Array(18).fill(0));
  meter.sample(body, step);
}
assert.equal(meter.report().rows[1].points, -20);
body.enable(true);
const w = bank.get('Wave');
const base = evaluate(w, goal).rows[0].value;
for (const type of [1, -1]) {
  const task = { ...goal, rules: [{ ...hand, points: 10 * type }, fall] };
  const advance = R.train(w, task, evaluate);
  let result,
    last = -Infinity;
  for (let i = 0; i < 60; i++) {
    result = advance();
    assert.ok(result.score >= last);
    last = result.score;
  }
  assert.equal(result.trials, 136);
  assert.ok(result.score > result.initial);
  const check = evaluate(result.weights, task);
  assert.deepEqual(check, result.report);
  assert.ok((check.rows[0].value - base) * type > 5);
  assert.equal(check.rows[1].points, 0);
  assert.equal(check.reward + check.penalty, check.score);
  console.log(
    type > 0 ? 'Reward' : 'Penalty',
    base.toFixed(1),
    'to',
    check.rows[0].value.toFixed(1),
    'cm',
  );
}
// A penalty-only goal must rank negative scores correctly, preserve an
// elite and restore from storage without mixing in the reach curriculum.
const custom = { ...goal, rules: [{ ...hand, points: -10 }, fall, posture] };
const pop = new Evolution(body, null, custom);
let best = -Infinity;
for (let i = 0; i < 3; i++) {
  while (!pop.rest) pop.simulate();
  assert.ok(pop.ranked[0].score < 0 && pop.ranked[0].score >= best);
  best = pop.ranked[0].score;
  assert.equal(evaluate(pop.ranked[0].weights, custom).score, best);
  pop.next();
  const saved = JSON.parse(JSON.stringify(pop.checkpoint()));
  assert.ok(Evolution.valid(saved, custom));
  assert.ok(!Evolution.valid(saved));
  pop.restart(saved);
  assert.equal(pop.championRecord.score, best);
}
console.log('Goals, captured poses, falls, negative scores and population replay passed.');
