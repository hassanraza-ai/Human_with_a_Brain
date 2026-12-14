// A two-phase neural controller. Every skill owns two hidden units and
// two trainable rows. All skills share the same motor and sensor channels.
const Motor = (() => {
  // Draw entropy in batches so creative runs never start from a fixed seed.
  const pool = new Uint32Array(1024);
  let remaining = 0;
  function random() {
    if (typeof crypto === 'undefined' || !crypto.getRandomValues) return Math.random();
    if (!remaining) {
      crypto.getRandomValues(pool);
      remaining = pool.length;
    }
    return pool[--remaining] / 4294967296;
  }
  const groups = ['Right arm', 'Left arm', 'Right leg', 'Left leg', 'Head & torso'];
  const names = [
    'Arm lift',
    'Reach',
    'Elbow',
    'Grip',
    'Arm lift',
    'Reach',
    'Elbow',
    'Grip',
    'Hip flex',
    'Knee bend',
    'Ankle',
    'Hip flex',
    'Knee bend',
    'Ankle',
    'Bow',
    'Turn head',
    'Nod',
    'Jaw',
  ];
  const size = names.length;
  const groupOf = (i) => (i < 4 ? 0 : i < 8 ? 1 : i < 11 ? 2 : i < 14 ? 3 : 4);
  const jointName = (i) => groups[groupOf(i)] + ' · ' + names[i];
  const clamp = (x, min = -1, max = 1) => Math.max(min, Math.min(max, x));
  const blank = () => Array(2 * size).fill(0);
  const signed = (i) => [1, 5, 8, 10, 11, 13, 14, 15, 16].includes(i % size);
  const bound = (x, i) => clamp(x, signed(i) ? -2.1 : 0, 2.1);
  const validName = (name) =>
    typeof name === 'string' && /^[A-Za-z][A-Za-z0-9 -]{0,27}$/.test(name) && name === name.trim();
  function valid(record) {
    return (
      record?.version === 1 &&
      validName(record.skill) &&
      Array.isArray(record.weights) &&
      record.weights.length === 2 * size &&
      record.weights.every((w, i) => Number.isFinite(w) && w === bound(w, i))
    );
  }
  function forward(bank, skill, phase) {
    const gates = [];
    const sums = Array(size).fill(0);
    for (const [name, weights] of bank) {
      const cue = Number(name === skill);
      for (let k = 0; k < 2; k++) {
        const active = Math.max(0, cue + (k ? phase : 1 - phase) - 1);
        gates.push(active);
        if (active) for (let j = 0; j < size; j++) sums[j] += active * weights[k * size + j];
      }
    }
    const target = sums.map((x) => Math.tanh(x));
    return { gates, target };
  }
  function distance(a, b) {
    return a.reduce((sum, v, i) => sum + (v - b[i]) ** 2, 0) / a.length;
  }
  const decode = (w) => w.map((x) => Math.tanh(x));
  function fit(weights, goal) {
    return 1 - Math.sqrt(distance(decode(weights), goal));
  }
  // Maximize a task-specific return without supplying target joint angles.
  function reward({ pose, penalty }, task) {
    const a = pose.slice(0, size),
      b = pose.slice(size);
    const effort = pose.reduce((s, x) => s + x * x, 0) / pose.length;
    let score;
    if (task === 'lift')
      score = 0.55 * b[0] + 0.3 * b[4] + 0.15 * (1 - Math.abs(b[0] - b[4])) - 0.24 * (a[0] + a[4]);
    if (task === 'squat')
      score =
        0.32 * (b[9] + b[12]) +
        0.18 * (b[8] + b[11]) -
        0.2 * (a[9] + a[12]) -
        0.3 * (Math.abs(b[9] - b[12]) + Math.abs(b[8] - b[11])) -
        0.2 * (Math.abs(b[9] - b[8]) + Math.abs(b[12] - b[11]));
    if (task === 'step')
      score =
        0.26 * (a[8] + a[9] + b[11] + b[12]) - 0.18 * (a[12] + b[9] + Math.abs(a[11]) + Math.abs(b[8]));
    if (task === 'bow')
      score = 0.8 * b[14] + 0.2 * b[16] - 0.45 * Math.abs(a[14]) - 0.2 * Math.abs(b[15]);
    return score - 0.38 * effort - penalty;
  }
  function train(mode, start, goal, task, reference, episode) {
    const archive = reference.map(decode);
    // Each search favors a new combination of joints. Compare what the
    // body actually achieved against the remembered movements.
    const direction = mode === 'explore' ? blank().map(() => random() * 2 - 1) : [];
    const novelty = (w) => {
      const { pose, penalty } = episode(w);
      const preference = pose.reduce((sum, v, i) => sum + v * direction[i], 0) / pose.length;
      const difference = Math.min(...archive.map((other) => distance(pose, other)));
      const motion = distance(pose.slice(0, size), pose.slice(size));
      return (
        Math.sqrt(difference) +
        0.25 * Math.sqrt(motion) -
        0.35 * distance(pose, blank()) +
        preference -
        penalty
      );
    };
    const score =
      mode === 'teach'
        ? (w) => fit(w, goal)
        : mode === 'reward'
          ? (w) => reward(episode(w), task)
          : novelty;
    let weights = start.slice();
    let step = 0;
    const initial = score(weights);
    let best = initial;
    function advance() {
      if (mode === 'teach') {
        weights = weights.map((w, i) => {
          const y = Math.tanh(w);
          return bound(w + 0.27 * (goal[i] - y) * (1 - y * y), i);
        });
      } else {
        // A pair of opposite policy perturbations. Evaluate both from an
        // identical free-standing state in the physics simulator.
        const noise = weights.map(
          (_, i) => (random() - 0.5) * (mode === 'explore' ? 0.52 : 0.32) * (1 - step / 80),
        );
        const base = weights;
        for (const sign of [-1, 1]) {
          const candidate = base.map((x, i) => bound(x + sign * noise[i], i));
          const value = score(candidate);
          if (value > best) {
            best = value;
            weights = candidate;
          }
        }
      }
      step++;
      return { step, initial, score: mode === 'reward' ? best : score(weights), weights };
    }
    return advance;
  }
  return {
    random,
    bound,
    groups,
    names,
    size,
    groupOf,
    jointName,
    clamp,
    blank,
    signed,
    validName,
    valid,
    forward,
    decode,
    train,
  };
})();
