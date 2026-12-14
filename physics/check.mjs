// Run from the project root with Node 24. Uses the same WASM and weights as the web app.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import load from './mujoco.js';

const read = (path) => readFileSync(path, 'utf8');
const mj = await load();
const model = mj.MjModel.from_xml_string(read('physics/human.xml'));
const createBody = runInNewContext(read('physics.js') + '\ncreateBody');
const Motor = runInNewContext(read('motor.js') + '\nMotor');
const network = JSON.parse(read('physics/servo.json'));
const body = createBody(mj, model, network);
const bank = new Map(JSON.parse(read('brain/seed.json')).map((row) => [row.skill, row.weights]));
const steps = (seconds) => Math.round(seconds / body.stepSize);
assert.equal(body.drives.length, 18);
assert.equal(
  body.drives.reduce((n, d) => n + d.units.length, 0),
  288,
);
assert.equal(steps(1), 240);

for (const skill of bank.keys()) {
  body.reset();
  let phase = 0,
    direction = 1,
    low = Infinity,
    high = 0;
  for (let i = 0; i < steps(60); i++) {
    phase = Motor.clamp(phase + (direction * body.stepSize) / 1.28, 0, 1);
    if (phase === 0 || phase === 1) direction *= -1;
    body.advance(Motor.forward(bank, skill, phase * phase * (3 - 2 * phase)).target);
    const { height } = body.status();
    low = Math.min(low, height);
    high = Math.max(high, height);
  }
  assert.ok(low > 0.55 && high < 1.1, skill + ' lost balance');
  if (skill === 'Squat') assert.ok(high - low > 0.24);
  console.log(skill, 'minimum pelvis height (m)', low.toFixed(3));
}

const rest = Array(18).fill(0);
function hold(seconds) {
  for (let i = 0; i < steps(seconds); i++) body.advance(rest);
}
body.reset();
hold(2);
const z = body.root[2];
assert.ok(body.status().contacts > 0 && body.status().effort > 0);
body.push();
hold(0.25);
assert.ok(body.root[2] > z + 0.01);
hold(3);
assert.ok(Math.abs(body.root[2] - z) < 0.005 && body.status().height > 0.9);
for (let i = 0; i < steps(0.65); i++) {
  body.push();
  body.advance(rest);
}
hold(2);
assert.ok(body.status().height < 0.5);

body.reset();
body.enable(false);
hold(2);
assert.equal(body.status().effort, 0);
assert.ok(body.status().height < 0.54);

body.enable(true);
const wave = Motor.forward(bank, 'Wave', 0).target;
body.reset();
body.advance(wave);
const reference = body.values[0];
const contributions = body.drives[0].units.map((x, i) => Math.abs(x * network.readout[i]));
const strongest = contributions.indexOf(Math.max(...contributions));
body.reset();
body.drives[0].silenced[strongest] = 1;
body.advance(wave);
assert.equal(body.drives[0].units[strongest], 0);
assert.ok(Math.abs(body.values[0] - reference) > 1e-6);
console.log('Passed contact, recovery, fall, motor shutdown and single neuron intervention tests.');

// Pose authoring must never move or advance the running character.
body.reset();
hold(1);
const before = [...body.root, ...body.values, body.status().time];
const preview = body.spawn();
const angles = rest.slice();
angles[0] = Math.PI / 2;
const sample = preview.previewPose(angles, 3, -5);
assert.equal(sample.root[0], 3);
assert.equal(sample.root[2], -5);
assert.ok(Math.abs(sample.root[1] - 0.1) < 0.01);
assert.ok(Math.abs(sample.values[0] * 2.3 - angles[0]) < 1e-8);
assert.deepEqual([...body.root, ...body.values, body.status().time], before);
assert.equal(body.ranges.length, Motor.size);

// Test assisted turns at walking speed, then execute a saved skill there.
for (const speed of [0.4, 1, 1.6]) {
  body.reset();
  for (let i = 0; i < steps(8); i++) {
    const duration = 1.24 / speed;
    const t = 1 - Math.abs((2 * ((i * body.stepSize) % duration)) / duration - 1);
    body.advance(Motor.forward(bank, 'March', t * t * (3 - 2 * t)).target, 1);
    const turn = i < steps(0.5) ? Math.PI / steps(0.5) : 0;
    body.steer(0, -speed * body.stepSize, turn);
    assert.ok(body.status().height > 0.65, 'Lost balance while steering at ' + speed);
  }
  assert.ok(body.root[2] < -6 * speed);
  assert.ok(Math.abs(Math.hypot(...body.root.slice(3)) - 1) < 1e-6);
  for (let i = 0; i < steps(3); i++) {
    const support = Math.min(1, Math.max(0, (1.5 - i * body.stepSize) * 2));
    body.advance(rest, support);
    assert.ok(body.status().height > 0.65, 'Lost balance on stopping');
  }
  for (let i = 0; i < steps(1); i++) body.advance(wave);
  assert.ok(body.status().height > 0.8 && body.values[0] > 0.25);
}
console.log('Passed pose isolation, assisted travel and saved motor activation.');
