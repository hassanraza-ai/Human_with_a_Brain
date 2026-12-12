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
