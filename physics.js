// The free joint and all hinge angles are owned by MuJoCo during playback.
// Coordinates are metres (Y up), angles radians, control torques N·m.
function createBody(mj, model, network) {
  const data = new mj.MjData(model);
  const stepSize = model.opt.timestep;
  const trunk = model.body('trunk').id;
  const pelvis = model.body('pelvis').id;
  const feet = ['footR', 'footL'].map((name) => model.body(name).id);
  const hands = ['handR', 'handL'].map((name) => model.body(name).id * 3);
  const weight = model.body_mass.reduce((sum, m) => sum + m) * 9.81;
  const joints = Array.from({ length: model.nu }, (_, i) => model.actuator_trnid[2 * i]);
  const addresses = joints.map((j) => model.jnt_qposadr[j]);
  const limits = joints.map((j, i) => model.actuator_ctrlrange[2 * i + 1]);
  const ranges = joints.map((j) => [model.jnt_range[2 * j], model.jnt_range[2 * j + 1]]);
  const radians = [
    2.3, 1.55, 2.12, 1, 2.3, 1.55, 2.12, 1, 1.35, 2.06, 0.76, 1.35, 2.06, 0.76, 1.18, 1.19, 0.64, 0.19,
  ];
  const stiffness = [
    130, 122, 65, 3, 130, 122, 65, 3, 1400, 1600, 110, 1400, 1600, 110, 1650, 28, 40, 3,
  ];
  const damping = [12, 12, 4.6, 0.2, 12, 12, 4.6, 0.2, 77, 58, 6, 77, 58, 6, 115, 1.6, 2.4, 0.15];
  const drives = [];
  function configure(next) {
    network = next;
    const width = network.hidden.length;
    drives.length = 0;
    for (let index = 0; index < addresses.length; index++)
      drives.push({
        inputs: new Float64Array(4),
        units: new Float64Array(width),
        silenced: new Uint8Array(width),
        bias: new Float64Array(width),
        weights: new Float64Array(width),
        output: 0,
      });
    reset();
  }
  function applyEdits() {
    for (const d of drives) {
      d.bias.fill(0);
      d.silenced.fill(0);
      d.weights.set(network.readout);
    }
    for (const [id, edit] of Object.entries(network.edits || {})) {
      const [i, k] = id.split('/').map(Number);
      drives[i].bias[k] = edit.bias;
      drives[i].weights[k] = edit.weight;
      drives[i].silenced[k] = Number(edit.muted);
    }
  }
  const values = new Array(addresses.length).fill(0);
  let enabled = true,
    pushTime = 0;
  const bound = (v) => Math.max(-2, Math.min(2, v));
  function reset() {
    mj.mj_resetData(model, data);
    data.qpos.fill(0, 7);
    mj.mj_forward(model, data);
    values.fill(0);
    pushTime = 0;
    applyEdits();
    for (const drive of drives) {
      drive.inputs.fill(0);
      drive.units.fill(0);
      drive.output = 0;
    }
  }
  function advance(target, support = 0) {
    const q = data.qpos,
      velocity = data.qvel,
      loads = data.qfrc_bias,
      controls = data.ctrl;
    const positions = data.xpos;
    const rotation = data.xmat;
    const com = data.subtree_com;
    mj.mj_subtreeVel(model, data);
    const speed = data.subtree_linvel;
    // Project the centre of mass onto the character's forward axis. Postural
    // feedback can act only via the ankles, so loss of traction matters.
    const fx = rotation[11],
      fz = rotation[17];
    const ankleX = (positions[feet[0] * 3] + positions[feet[1] * 3]) * 0.5;
    const ankleZ = (positions[feet[0] * 3 + 2] + positions[feet[1] * 3 + 2]) * 0.5;
    const offset = (com[0] - ankleX) * fx + (com[2] - ankleZ) * fz;
    const forwardSpeed = speed[0] * fx + speed[2] * fz;
    const balance = -0.5 * weight * offset - 450 * (offset - 0.022) - 185 * forwardSpeed;
    for (let i = 0; i < addresses.length; i++) {
      const a = addresses[i],
        drive = drives[i],
        x = drive.inputs;
      const goal = Math.max(ranges[i][0], Math.min(ranges[i][1], target[i] * radians[i]));
      x[0] = bound((stiffness[i] * (goal - q[a])) / limits[i]);
      x[1] = bound((-damping[i] * velocity[a - 1]) / limits[i]);
      x[2] = bound(loads[a - 1] / limits[i]);
      x[3] = i === 10 || i === 13 ? bound(balance / limits[i]) : 0;
      let sum = 0;
      for (let k = 0; k < network.hidden.length; k++) {
        const w = network.hidden[k];
        const h = drive.silenced[k]
          ? 0
          : Math.tanh(x[0] * w[0] + x[1] * w[1] + x[2] * w[2] + x[3] * w[3] + drive.bias[k]);
        drive.units[k] = h;
        sum += drive.weights[k] * h;
      }
      drive.output = enabled ? Math.tanh(sum) : 0;
      controls[i] = drive.output * limits[i];
    }
    const external = data.xfrc_applied;
    external[6 * trunk + 2] = pushTime > 0 ? 105 : 0;
    // Optional walking support is a capped restoring torque about horizontal
    // axes only. It is absent from training, free playback and evaluation.
    const tx = 6 * pelvis + 3,
      tz = tx + 2;
    if (support) {
      const v = data.cvel,
        i = 9 * pelvis;
      const torque = (tilt, rate) => support * Math.max(-95, Math.min(95, 720 * tilt - 140 * rate));
      external[tx] = torque(-rotation[i + 7], v[6 * pelvis]);
      external[tz] = torque(rotation[i + 1], v[6 * pelvis + 2]);
    } else external[tx] = external[tz] = 0;
    pushTime = Math.max(0, pushTime - stepSize);
    mj.mj_step(model, data);
    for (let i = 0; i < addresses.length; i++) values[i] = q[addresses[i]] / radians[i];
  }
  function status() {
    const p = data.qpos;
    return {
      height: p[1] + 0.822,
      contacts: data.ncon,
      effort: data.ctrl.reduce((s, t) => s + Math.abs(t), 0),
      time: data.time,
    };
  }
  configure(network);
  return {
    configure,
    applyEdits,
    advance,
    reset,
    ranges,
    // Steering translates the free joint on the ground and rotates its
    // heading about world Y. Leave gravity, balance and limb torques intact.
    steer(dx, dz, turn) {
      const q = data.qpos;
      q[0] += dx;
      q[2] += dz;
      if (!turn) return;
      const c = Math.cos(turn / 2),
        s = Math.sin(turn / 2);
      const w = q[3],
        x = q[4],
        y = q[5],
        z = q[6];
      q[3] = c * w - s * y;
      q[4] = c * x + s * z;
      q[5] = c * y + s * w;
      q[6] = c * z - s * x;
      const v = data.qvel,
        vx = v[0],
        vz = v[2];
      v[0] = vx * Math.cos(turn) + vz * Math.sin(turn);
      v[2] = vz * Math.cos(turn) - vx * Math.sin(turn);
    },
    // Called on an independent preview state, never the live simulation.
    previewPose(angles, x, z) {
      const q = data.qpos;
      q[0] = x;
      q[2] = z;
      q[1] = 0.1;
      q[3] = 1;
      q.fill(0, 4, 7);
      for (let i = 0; i < angles.length; i++) q[addresses[i]] = angles[i];
      mj.mj_forward(model, data);
      const low = Math.min(
        ...feet.map((f) => {
          const rot = data.xmat.subarray(9 * f, 9 * f + 9);
          return (
            data.xpos[3 * f + 1] -
            0.0398 * rot[4] +
            0.055 * rot[5] -
            0.056 * Math.abs(rot[3]) -
            0.035 * Math.abs(rot[4]) -
            0.124 * Math.abs(rot[5])
          );
        }),
      );
      const root = q.slice(0, 7);
      root[1] += -0.822 - low;
      return { values: angles.map((v, i) => v / radians[i]), root };
    },
    angle(index) {
      return values[index] * radians[index];
    },
    foot(side) {
      const start = feet[side] * 3;
      return data.xpos.subarray(start, start + 3);
    },
    // Hand origins are at the base of the fingers, in world metres.
    hand(side) {
      const start = hands[side];
      return data.xpos.subarray(start, start + 3);
    },
    spawn() {
      return createBody(mj, model, network);
    },
    values,
    get network() {
      return network;
    },
    drives,
    stepSize,
    status,
    gains: radians.map((r, i) => (r * stiffness[i]) / limits[i]),
    get root() {
      return data.qpos.subarray(0, 7);
    },
    get enabled() {
      return enabled;
    },
    enable(value) {
      enabled = value;
    },
    push() {
      pushTime = 0.12;
    },
  };
}
async function loadPhysics() {
  const [{ default: load }, xml, network] = await Promise.all([
    import('./physics/mujoco.js'),
    fetch('physics/human.xml').then((r) => r.text()),
    fetch('physics/servo.json').then((r) => r.json()),
  ]);
  const mj = await load();
  const model = mj.MjModel.from_xml_string(xml);
  const body = createBody(mj, model, network);
  // Rollouts use an independent state so training cannot reset the live body.
  const trial = createBody(mj, model, network);
  body.useNetwork = (next) => {
    body.configure(next);
    trial.configure(next);
  };
  const posing = body.spawn();
  body.poseFrame = (angles) => posing.previewPose(angles, body.root[0], body.root[2]);
  body.evaluateGoal = (weights, goal) => RewardModel.rollout(trial, weights, goal);
  body.episode = (weights) => {
    trial.reset();
    const policy = new Map([['candidate', weights]]);
    const steps = Math.round(1.28 / trial.stepSize);
    let a,
      penalty = 0;
    for (let i = -Math.round(0.55 / trial.stepSize); i <= steps; i++) {
      const p = Math.max(0, i / steps);
      trial.advance(Motor.forward(policy, 'candidate', p * p * (3 - 2 * p)).target);
      if (i === 0) a = trial.values.slice();
      const root = trial.root;
      const tilt = 2 * (root[4] ** 2 + root[6] ** 2);
      penalty = Math.max(penalty, Math.max(0, tilt - 0.18) + Math.max(0, -0.28 - root[1]));
    }
    return { pose: a.concat(trial.values), penalty };
  };
  return body;
}
