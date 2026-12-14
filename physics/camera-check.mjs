// Run from the project root with node physics/camera-check.mjs.
// Exercise the production camera math without a GPU or a browser.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInThisContext } from 'node:vm';
const read = (file) => readFileSync(file, 'utf8');
const { THREE: T, createClearance } = runInThisContext(
  '(()=>{' +
    read('three.js') +
    '\n' +
    read('camera-clearance.js') +
    '\nreturn {THREE,createClearance}})()',
);
const vec = (...p) => new T.Vector3(...p);
const bones = {};
const bone = (name, x, y, z) => {
  const node = new T.Group();
  node.position.set(x, y, z);
  bones[name] = node;
};
bone('spine04', 0, 0.19, 0);
bone('head', 0, 0.76, 0.04);
for (const [side, s] of [
  ['L', 1],
  ['R', -1],
]) {
  bone('upperarm01' + side, s * 0.18, 0.55, 0.03);
  bone('lowerarm01' + side, s * 0.3, 0.42, 0.33);
  bone('wrist' + side, s * 0.38, 0.39, 0.59);
  bone('upperleg01' + side, s * 0.09, 0.1, 0);
  bone('lowerleg01' + side, s * 0.17, -0.33, 0.04);
  bone('foot' + side, s * 0.19, -0.75, 0);
}
const floor = -0.822;
const bounds = (p) => {
  p.y = Math.max(floor + 0.16, p.y);
};
const tree = { x: 0, z: 3, height: 6, radius: 0.27, canopy: 1 };
const seat = new T.Mesh(new T.SphereGeometry(0.4));
seat.position.set(2, floor, 0);
seat.rotation.y = 0.65;
seat.scale.x = 2;
const guard = createClearance({
  bones: () => bones,
  obstacles: [tree],
  builder: { objects: [seat] },
  floor,
  bound: bounds,
});
guard.update([0, 0.1, 0]);
const focus = vec(0, 0.02, 0);
const close = guard.orbit(focus, vec(0, 0.02, 0.6), true);
assert.ok(close.distanceTo(vec(0, 0.02, 0.6)) < 1e-6, 'Clear close-ups must keep their requested zoom');
const blocked = guard.orbit(focus, vec(0, 0.02, 7), true);
assert.ok(blocked.z < 2.7 && blocked.z > 1, 'The orbit must stop before the trunk');
const eye = vec(0, 0.31, 1.55);
guard.fly(eye, vec(0, 0.31, -1.55));
assert.ok(eye.z > 0.23, 'A large dolly step must not tunnel through the body');
const hand = vec(0.38, 0.39, 0.78);
const near = guard.orbit(focus, hand.clone(), false);
assert.ok(near.distanceTo(hand) > 0.1, 'Include the fingertips beyond each wrist');
const prop = vec(3.8, floor + 0.2, 0);
guard.fly(prop, vec(1.2, floor + 0.2, 0));
assert.ok(prop.x > 2, 'The rotated object must stop the free camera');
for (let yaw = 0; yaw < 2 * Math.PI; yaw += Math.PI / 16) {
  for (let pitch = -1.4; pitch <= 1.4; pitch += 0.1) {
    const p = vec(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
      .multiplyScalar(0.59)
      .add(focus);
    guard.orbit(focus, p, true);
    assert.ok(p.y >= floor + 0.16);
    for (const node of Object.values(bones)) assert.ok(p.distanceTo(node.position) > 0.17);
  }
}
console.log('Camera passed zoom, orbit, floor, body, hand, tree and rotated-object checks.');
