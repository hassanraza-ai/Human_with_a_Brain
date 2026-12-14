// A goal is data, never executable code. The solo trainer and population
// sample the same physical quantities along the same A -> B -> A cycle.
const RewardModel = (() => {
  const cm = (v) => 100 * v;
  const degrees = (v) => (v * 180) / Math.PI;
  // Each measurement has an editable target range and a distance scale
  // for converting physical errors to a smooth reinforcement signal.
  const sensors = new Map();
  function sensor(key, label, unit, min, max, target, scale, read) {
    sensors.set(key, { key, label, unit, min, max, target, scale, read });
  }
  for (const [side, arm] of ['Right', 'Left'].entries()) {
    sensor('height' + side, arm + ' hand height', 'cm', 0, 220, 155, 22, (b) =>
      cm(b.hand(side)[1] + 0.822),
    );
    sensor('reach' + side, arm + ' hand forward', 'cm', -80, 120, 48, 17, (b) =>
      cm(b.hand(side)[2] - b.root[2]),
    );
    sensor('foot' + side, arm + ' ankle height', 'cm', 0, 150, 20, 10, (b) =>
      cm(b.foot(side)[1] + 0.822),
    );
  }
  sensor('span', 'Distance between hands', 'cm', 0, 185, 125, 26, (b) => {
    const r = b.hand(0),
      l = b.hand(1);
    return cm(Math.hypot(r[0] - l[0], r[1] - l[1], r[2] - l[2]));
  });
  sensor('even', 'Hand height difference', 'cm', 0, 180, 15, 16, (b) =>
    cm(Math.abs(b.hand(0)[1] - b.hand(1)[1])),
  );
  sensor('hip', 'Pelvis height', 'cm', 0, 125, 75, 12, (b) => cm(b.root[1] + 0.822));
  sensor('tilt', 'Pelvis tilt', '°', 0, 180, 20, 12, (b) => {
    const q = b.root;
    return degrees(2 * Math.asin(Math.min(1, Math.hypot(q[4], q[6]))));
  });
  sensor(
    'effort',
    'Mean motor effort',
    '%',
    0,
    100,
    18,
    8,
    (b) => (100 * b.drives.reduce((sum, d) => sum + Math.abs(d.output), 0)) / b.drives.length,
  );
  sensor('fall', 'Falling', '', 0, 1, 1, 1, (b) => Number(fallen(b)));
  function snapshot(body) {
    return body.values.map((_, i) => body.angle(i));
  }
  sensor('pose', 'Captured pose error', '°', 0, 180, 0, 18, (b, rule) => {
    let error = 0;
    for (let i = 0; i < Motor.size; i++) error += (b.angle(i) - rule.reference[i]) ** 2;
    return degrees(Math.sqrt(error / Motor.size));
  });
  for (let i = 0; i < Motor.size; i++) {
    sensor(
      'joint' + i,
      Motor.jointName(i),
      '°',
      Motor.signed(i) ? -120 : 0,
      150,
      i === 17 ? 6 : 45,
      i === 17 ? 5 : 22,
      (b) => degrees(b.angle(i)),
    );
  }
  const phases = { cycle: 'Full cycle', a: 'Pose A', b: 'Pose B' };
  const operators = { above: 'Above', below: 'Below', near: 'Near' };
  function fallen(body) {
    const q = body.root;
    return q[1] + 0.822 < 0.5 || q[4] ** 2 + q[6] ** 2 > 0.32;
  }
  function validRule(r) {
    const s = sensors.get(r?.metric);
    return (
      !!s &&
      typeof r.when === 'string' &&
      typeof r.op === 'string' &&
      Object.hasOwn(phases, r.when) &&
      Object.hasOwn(operators, r.op) &&
      (r.metric !== 'pose' ||
        (Array.isArray(r.reference) &&
          r.reference.length === Motor.size &&
          r.reference.every((v) => Number.isFinite(v) && Math.abs(v) <= 2 * Math.PI))) &&
      Number.isFinite(r.target) &&
      r.target >= s.min &&
      r.target <= s.max &&
      Number.isInteger(r.points) &&
      r.points !== 0 &&
      Math.abs(r.points) <= 100
    );
  }
  function valid(goal) {
    return (
      !!goal &&
      typeof goal.id === 'string' &&
      /^[a-f0-9-]{36}$/i.test(goal.id) &&
      typeof goal.name === 'string' &&
      goal.name.trim() === goal.name &&
      goal.name.length > 0 &&
      goal.name.length <= 32 &&
      Array.isArray(goal.rules) &&
      goal.rules.length > 0 &&
      goal.rules.length <= 10 &&
      goal.rules.every(validRule)
    );
  }
  function validList(goals) {
    return (
      Array.isArray(goals) &&
      goals.length <= 100 &&
      goals.every(valid) &&
      new Set(goals.map((g) => g.id)).size === goals.length
    );
  }
  function match(rule, value) {
    if (rule.metric === 'fall') return Number(value > 0);
    const d = (value - rule.target) / sensors.get(rule.metric).scale;
    // Above/below award half credit at the threshold. The long tails
    // let the optimizer distinguish near misses even far from the goal.
    if (rule.op === 'near') return 1 / (1 + d * d);
    return 0.5 + (0.5 * (rule.op === 'above' ? d : -d)) / Math.hypot(1, d);
  }
  function bounds(goal) {
    let min = 0,
      max = 0;
    for (const r of goal.rules)
      if (r.points < 0) min += r.points;
      else max += r.points;
    return { min, max };
  }
  function meter(goal, half, dt) {
    const window = Math.round(0.15 / dt);
    const terms = goal.rules.map((rule) => ({
      rule,
      read: sensors.get(rule.metric).read,
      sum: 0,
      n: 0,
    }));
    function sample(body, step) {
      const end = step <= half ? half : 2 * half;
      const at = end - step < window ? (step <= half ? 'b' : 'a') : null;
      for (const term of terms) {
        const { rule } = term;
        if (rule.when !== 'cycle' && rule.when !== at) continue;
        const value = term.read(body, rule);
        term.sum += value;
        term.n++;
      }
    }
    function report() {
      let reward = 0,
        penalty = 0;
      const rows = terms.map(({ rule, sum, n }) => {
        const value = n === 0 ? null : rule.metric === 'fall' ? Number(sum > 0) : sum / n;
        const fraction = value === null ? 0 : match(rule, value);
        const points = fraction === 0 ? 0 : rule.points * fraction;
        if (points > 0) reward += points;
        else penalty += points;
        return { value, points };
      });
      return { rows, reward, penalty, score: reward + penalty };
    }
    return { sample, report };
  }
  function phase(step, half, dt) {
    const p =
      step <= half ? Math.min(1, (step * dt) / 1.28) : Math.max(0, 1 - ((step - half) * dt) / 1.28);
    return p * p * (3 - 2 * p);
  }
  function rollout(body, weights, goal) {
    body.reset();
    const dt = body.stepSize,
      half = Math.ceil(1.28 / dt);
    const trial = meter(goal, half, dt);
    const bank = new Map([['move', weights]]);
    for (let i = 1; i <= 2 * half; i++) {
      body.advance(Motor.forward(bank, 'move', phase(i, half, dt)).target);
      trial.sample(body, i);
    }
    return trial.report();
  }
  // Antithetic evolution strategy. Evaluate both directions around the
  // same policy, then update its mean using four paired return differences.
  // Only a tested policy can become the best checkpoint.
  function train(start, goal, evaluate) {
    let bestWeights = start.slice(),
      center = start.slice(),
      best = evaluate(start, goal);
    let step = 0,
      trials = 1;
    const initial = best.score,
      gradient = Motor.blank();
    function test(weights) {
      const result = evaluate(weights, goal);
      trials++;
      if (result.score > best.score) {
        best = result;
        bestWeights = weights;
      }
      return result.score;
    }
    return () => {
      const sigma = 0.18 * (1 - (0.75 * (step % 60)) / 60);
      const noise = center.map(
        () => Math.sqrt(-2 * Math.log(1 - Motor.random())) * Math.cos(2 * Math.PI * Motor.random()),
      );
      const sample = (sign) => center.map((w, i) => Motor.bound(w + sign * sigma * noise[i], i));
      const delta = test(sample(1)) - test(sample(-1));
      for (let i = 0; i < gradient.length; i++) gradient[i] += delta * noise[i];
      if (++step % 4 === 0) {
        const norm = Math.hypot(...gradient);
        if (norm > 1e-10)
          test(center.map((w, i) => Motor.bound(w + (sigma * 3 * gradient[i]) / norm, i)));
        center = bestWeights;
        gradient.fill(0);
      }
      return { step, trials, initial, score: best.score, weights: bestWeights, report: best };
    };
  }
  return {
    sensors,
    phases,
    operators,
    snapshot,
    fallen,
    validRule,
    valid,
    validList,
    match,
    bounds,
    meter,
    rollout,
    train,
    phase,
  };
})();
