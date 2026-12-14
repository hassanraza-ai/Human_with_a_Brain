// Run node physics/evolution-check.mjs from the project root. The seed is
// local to this regression test. Browser populations vary on every new run.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInThisContext } from 'node:vm';
import load from './mujoco.js';

const read = (path) => readFileSync(path, 'utf8');
let seed = 10000;
const rng = Object.create(Math);
rng.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const { Motor, createBody, Evolution } = runInThisContext(
  '(Math,crypto)=>{\n' +
    ['motor.js', 'physics.js', 'rewards.js', 'evolution.js'].map(read).join('\n') +
    '\nreturn {Motor,createBody,Evolution};}',
)(rng);
const mj = await load();
const model = mj.MjModel.from_xml_string(read('physics/human.xml'));
const body = createBody(mj, model, JSON.parse(read('physics/servo.json')));
const pop = new Evolution(body);
assert.equal(pop.lanes.length, 12);
assert.equal(new Set(pop.lanes.map((l) => l.body)).size, 12);
const copy = (x) => JSON.parse(JSON.stringify(x));
let first, last, discovery;
for (let gen = 1; gen <= 20; gen++) {
  assert.equal(pop.generation, gen);
  assert.ok(Evolution.valid(pop.checkpoint()));
  assert.equal(new Set(pop.lanes.map((l) => l.weights.join(','))).size, 12);
  const round = pop.round;
  pop.advance(2.6);
  assert.ok(pop.rest > 0);
  assert.equal(pop.progress, 1);
  assert.ok(pop.lanes.every((l) => l.body.status().time > 2.56));
  assert.ok(pop.lanes.some((l) => l.distance !== pop.lanes[0].distance));
  const winner = pop.ranked[0];
  assert.ok(Motor.valid({ version: 1, skill: pop.course[0], weights: winner.weights }));
  assert.ok(winner.score > 0 && winner.score <= 100);
  assert.equal(pop.championRecord.score, winner.score);
  if (round === 0) {
    first ??= winner.score;
    if (last) assert.ok(winner.score >= last);
    last = winner.score;
  }
  const actual = pop.lanes.map((l) => l.endpoints);
  const champion = winner.weights.slice();
  let snapshot;
  pop.advance(0.47, (saved) => {
    snapshot = copy(saved);
  });
  assert.ok(Evolution.valid(snapshot));
  assert.deepEqual(pop.lanes[0].weights, champion);
  assert.equal(body.status().time, 0);
  if (round === 0 && pop.round === 1) {
    discovery = copy(pop.course);
    for (const side of [0, 1]) {
      assert.ok(actual.some((pair) => pair[side].every((v, j) => v === discovery[side + 1][j])));
    }
    pop.restart(snapshot);
    assert.deepEqual(pop.course, discovery);
    assert.deepEqual(pop.checkpoint(), snapshot);
  }
}
assert.ok(last - first > 10);
assert.ok(discovery && pop.round >= 2 && pop.wins > 0);
const invalid = copy(pop.checkpoint());
invalid.weights[0][2] = -10;
assert.ok(!Evolution.valid(invalid));
pop.restart(invalid);
assert.equal(pop.generation, 1);
assert.ok(pop.records.every((r) => r === null));
console.log('240 trials passed. First challenge best score', first.toFixed(1), 'to', last.toFixed(1));
console.log('Verified independent bodies, selection, discovered targets, saved progress and reset.');
