// Run from the repository root with node physics/characters-check.mjs.
import { readFileSync } from 'node:fs';
import { runInThisContext } from 'node:vm';
import assert from 'node:assert/strict';
import load from './mujoco.js';
const read = (path) => readFileSync(path, 'utf8');
const { Motor, createBody } = runInThisContext(
  ['motor.js', 'physics.js'].map(read).join('\n') + '\n;({Motor,createBody})',
);
const mj = await load();
const model = mj.MjModel.from_xml_string(read('physics/human.xml'));
const getBrain = (w) => JSON.parse(read('physics/servo' + (w === 16 ? '' : '-' + w) + '.json'));
const body = createBody(mj, model, getBrain(16));
const bank = new Map(JSON.parse(read('brain/seed.json')).map((r) => [r.skill, r.weights]));
const test = Motor.forward(bank, 'Wave', 0.7).target;
for (const width of [8, 16, 24, 32, 48, 64]) {
  const brain = getBrain(width);
  body.configure(brain);
  assert.equal(
    body.drives.reduce((n, d) => n + d.units.length, 0),
    18 * width,
  );
  body.advance(test);
  const base = body.values[0];
  brain.edits = { '0/0': { weight: 1.4, bias: 2, muted: false } };
  body.reset();
  body.advance(test);
  assert.ok(Math.abs(body.values[0] - base) > 1e-6);
  assert.equal(body.drives[1].bias[0], 0);
  brain.edits['0/0'].muted = true;
  body.applyEdits();
  body.advance(test);
  assert.equal(body.drives[0].units[0], 0);
  brain.edits = {};
  for (const name of bank.keys()) {
    body.reset();
    for (let j = 0; j < 1250; j++) {
      const phase = 1 - Math.abs(((j / 308) % 2) - 1);
      body.advance(Motor.forward(bank, name, phase * phase * (3 - 2 * phase)).target);
      assert.ok(body.status().height > 0.54, name + ' fell at width ' + width);
    }
  }
  console.log(width * 18, 'motor neurons passed movement and intervention tests');
}
// Verify stochastic exploration from exactly identical initial conditions.
const initial = bank.get('Wave');
function explore() {
  const next = Motor.train('explore', initial, null, null, [...bank.values()], (w) => {
    body.reset();
    const policy = new Map([['Test', w]]);
    let a;
    for (let j = 0; j <= 360; j++) {
      body.advance(Motor.forward(policy, 'Test', Math.max(0, (j - 60) / 300)).target);
      if (j === 60) a = body.values.slice();
    }
    return { pose: a.concat(body.values), penalty: body.status().height < 0.54 ? 1 : 0 };
  });
  let result;
  for (let j = 0; j < 20; j++) result = next();
  assert.ok(result.score > result.initial);
  return JSON.stringify(result.weights);
}
assert.equal(new Set([explore(), explore(), explore()]).size, 3);
console.log('Three separate creative runs from the same skill produced distinct weights.');
