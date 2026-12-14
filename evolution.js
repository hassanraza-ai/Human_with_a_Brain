// Evolution acts on the same two rows of motor weights that the studio saves.
// Each lane owns its MuJoCo state. Only the model and servo parameters are shared.
class Evolution {
  static size = 12;
  static radius = 0.115;
  // Hand targets in metres, relative to the centre of a lane (Y up).
  static courses = [
    ['High and wide', [-0.57, 0.89, 0.22], [0.7, 0.4, 0.3]],
    ['Down low', [-0.47, 0.07, 0.3], [0.52, 0.24, 0.44]],
    ['Side stretch', [-0.79, 0.56, 0.19], [0.77, 0.64, 0.21]],
    ['Up and down', [-0.37, 0.29, 0.54], [0.45, 0.98, 0.13]],
    ['Out in front', [-0.34, 0.51, 0.54], [0.3, 0.67, 0.56]],
    ['Overhead', [-0.44, 1, 0.09], [0.52, 0.97, 0.18]],
  ];
  constructor(source, checkpoint, goal = null) {
    this.stepSize = source.stepSize;
    this.half = Math.ceil(1.28 / this.stepSize);
    this.lanes = Array.from({ length: Evolution.size }, () => ({ body: source.spawn() }));
    this.restart(checkpoint, goal);
  }
  restart(checkpoint, goal = this.goal) {
    this.goal = goal;
    this.fraction = 0;
    this.generation = 1;
    this.round = 0;
    this.history = [];
    this.records = Array(Evolution.courses.length + 1).fill(null);
    this.discoveries = [];
    this.wins = 0;

    if (Evolution.valid(checkpoint, goal)) {
      const { generation, round, history, records, wins, discoveries, weights } = checkpoint;
      Object.assign(this, { generation, round, history, records, wins, discoveries });
      // A checkpoint always describes the start of the next trial.

      this.start(weights);
    } else this.start(this.lanes.map(() => this.randomPolicy()));
  }
  static valid(saved, goal = null) {
    const validPolicy = (weights) => Motor.valid({ version: 1, skill: 'Reach', weights });
    const point = (p) =>
      Array.isArray(p) && p.length === 3 && p.every((x) => Number.isFinite(x) && Math.abs(x) <= 2);
    const { min, max } = goal ? RewardModel.bounds(goal) : { min: 0, max: 100 };
    const score = (n) => Number.isFinite(n) && n >= min - 1e-8 && n <= max + 1e-8;
    return (
      saved?.version === 1 &&
      (goal ? saved.goal === goal.id && saved.round === 0 : !saved.goal) &&
      Number.isSafeInteger(saved.generation) &&
      saved.generation > 0 &&
      Number.isSafeInteger(saved.round) &&
      saved.round >= 0 &&
      Number.isSafeInteger(saved.wins) &&
      saved.wins >= 0 &&
      Array.isArray(saved.weights) &&
      saved.weights.length === this.size &&
      saved.weights.every(validPolicy) &&
      Array.isArray(saved.history) &&
      saved.history.length <= (goal ? 60 : 13) &&
      saved.history.every((h) => h && score(h.best) && score(h.mean)) &&
      Array.isArray(saved.records) &&
      saved.records.length === this.courses.length + 1 &&
      Array.isArray(saved.discoveries) &&
      saved.discoveries.length === Math.min(24, Math.ceil(saved.round / 2)) &&
      saved.discoveries.every((pair) => Array.isArray(pair) && pair.length === 2 && pair.every(point)) &&
      saved.records.every(
        (r) =>
          r === null ||
          (r && validPolicy(r.weights) && score(r.score) && Number.isSafeInteger(r.generation)),
      )
    );
  }
  get exploring() {
    return this.round % 2 === 1;
  }
  get courseIndex() {
    return this.exploring ? Evolution.courses.length : (this.round / 2) % Evolution.courses.length;
  }
  get course() {
    if (this.goal) return [this.goal.name];
    return this.exploring
      ? ['Discovery ' + Math.ceil(this.round / 2), ...this.discoveries.at(-1)]
      : Evolution.courses[this.courseIndex];
  }
  // Novelty search in reach space. Choose each hand independently so the
  // population has to combine two previously observed physical outcomes.
  discover() {
    const prior = [...Evolution.courses.map((c) => c.slice(1)), ...this.discoveries];
    const pair = [0, 1].map((side) => {
      let best,
        novelty = -1;
      for (const lane of this.lanes) {
        if (lane.fallen) continue;
        const [x, y, z] = lane.endpoints[side];
        if (!(
          (side ? x : -x) > 0.21 &&
          Math.abs(x) < 1 &&
          z > -0.08 &&
          z < 0.82 &&
          y > -0.18 &&
          y < 1.11
        ))
          continue;
        const nearest = Math.min(
          ...prior.map((p) => Math.hypot(x - p[side][0], y - p[side][1], z - p[side][2])),
        );
        if (nearest > novelty) {
          best = [x, y, z];
          novelty = nearest;
        }
      }
      // A trial can finish with every agent on the ground. Fall back to
      // a fresh interpolation between two plausible targets in that case.
      if (best) return best;
      const a = prior[0][side],
        b = prior[1][side],
        alpha = Motor.random();
      return a.map((v, i) => v + alpha * (b[i] - v));
    });
    this.discoveries.push(pair);
    if (this.discoveries.length > 24) this.discoveries.shift();
    this.records[Evolution.courses.length] = null;
  }
  get hand() {
    return this.step <= this.half ? 0 : 1;
  }
  get target() {
    if (this.goal) return null;
    return this.course[1 + this.hand];
  }
  get progress() {
    return this.step / (2 * this.half);
  }
  randomPolicy() {
    const w = Motor.blank();
    for (const k of [0, Motor.size]) {
      for (const i of [0, 4]) {
        w[k + i] = Motor.random() * 1.45;
        w[k + i + 1] = Motor.random() * 1.5 - 0.4;
        w[k + i + 2] = Motor.random() * 0.95;
        w[k + i + 3] = Motor.random() * 0.45;
      }
      const bend = Motor.random() * 0.22;
      for (const j of [8, 11]) {
        w[k + j] = bend + (Motor.random() - 0.5) * 0.075;
        w[k + j + 1] = bend;
        w[k + j + 2] = bend * 0.82;
      }
      w[k + 14] = Motor.random() * 0.35 - 0.13;
      w[k + 15] = (Motor.random() - 0.5) * 0.45;
      w[k + 16] = (Motor.random() - 0.5) * 0.28;
    }
    return w;
  }
  breed(parents) {
    // Preserve the winner exactly. Mix whole arms, legs and torso between
    // survivors, then perturb the weights. Two immigrants maintain diversity.
    const policies = [parents[0]];
    const pick = () => parents[Math.floor(Motor.random() * parents.length)];
    for (let i = 1; i < Evolution.size - 2; i++) {
      const genes = parents[0].slice();
      const sigma = [0.055, 0.15, 0.33][i % 3];
      for (const k of [0, Motor.size])
        for (const [start, end] of [
          [0, 4],
          [4, 8],
          [8, 14],
          [14, 18],
        ]) {
          const parent = i < 5 || Motor.random() < 0.5 ? parents[0] : pick();
          for (let j = start; j < end; j++) {
            const noise =
              (Motor.random() + Motor.random() - 1) * 2 * sigma * (j < 8 ? 1 : this.goal ? 0.55 : 0.18);
            genes[k + j] = Motor.clamp(parent[k + j] + noise, Motor.signed(j) ? -2.1 : 0, 2.1);
          }
        }
      policies.push(genes);
    }
    return policies.concat([this.randomPolicy(), this.randomPolicy()]);
  }
  start(policies) {
    this.step = 0;
    this.rest = 0;
    this.lanes.forEach((lane, i) => {
      lane.body.reset();
      lane.weights = policies[i];
      lane.policy = new Map([['Reach', lane.weights]]);
      lane.errors = [0, 0];
      lane.endpoints = [
        [0, 0, 0],
        [0, 0, 0],
      ];
      lane.hit = false;
      lane.fallen = false;
      lane.score = null;
      lane.meter = this.goal ? RewardModel.meter(this.goal, this.half, this.stepSize) : null;
      lane.distance = null;
    });
  }
  simulate() {
    const step = ++this.step;
    const phase = RewardModel.phase(step, this.half, this.stepSize);
    const side = this.hand;
    const target = this.target;
    const sampleCount = Math.round(0.15 / this.stepSize);
    for (const lane of this.lanes) {
      const body = lane.body;
      body.advance(Motor.forward(lane.policy, 'Reach', phase).target);
      if (RewardModel.fallen(body)) lane.fallen = true;
      if (this.goal) {
        lane.meter.sample(body, step);
        continue;
      }
      const [x, y, z] = target;
      const hand = body.hand(side);
      lane.distance = Math.hypot(hand[0] - x, hand[1] - y, hand[2] - z);
      lane.hit = lane.distance <= Evolution.radius && !lane.fallen;
      // Average the last 150 ms, so a lucky pass through the target is not enough.
      if ((side + 1) * this.half - step < sampleCount) {
        lane.errors[side] += lane.distance / sampleCount;
        for (let j = 0; j < 3; j++) lane.endpoints[side][j] += hand[j] / sampleCount;
      }
    }
    if (step === 2 * this.half) this.rank();
  }
  rank() {
    for (const lane of this.lanes) {
      if (this.goal) {
        lane.score = lane.meter.report().score;
        continue;
      }
      const [a, b] = lane.errors;
      lane.score = lane.fallen ? 0 : 100 * Math.exp(-(0.35 * (a + b) + 0.3 * Math.max(a, b)) / 0.38);
    }
    this.ranked = [...this.lanes].sort((a, b) => b.score - a.score);
    const winner = this.ranked[0];

    if (!this.championRecord || winner.score > this.championRecord.score)
      this.records[this.courseIndex] = {
        weights: winner.weights,
        score: winner.score,
        generation: this.generation,
      };
    this.history.push({
      best: winner.score,
      mean: this.lanes.reduce((n, l) => n + l.score, 0) / this.lanes.length,
    });
    if (this.goal && this.history.length > 60) this.history.shift();
    this.solved = !this.goal && !winner.fallen && winner.errors.every((e) => e <= Evolution.radius);
    this.rest = Math.round(0.48 / this.stepSize);
  }
  get championRecord() {
    return this.records[this.courseIndex];
  }
  next() {
    let parents = this.ranked.slice(0, 3).map((l) => l.weights);
    if (!this.goal && ((this.solved && this.history.length >= 5) || this.history.length >= 14)) {
      if (this.solved) this.wins++;
      this.round++;
      if (this.exploring) this.discover();
      this.history = [];

      if (this.championRecord) parents = [this.championRecord.weights, ...parents.slice(0, 2)];
    }
    this.generation++;
    this.start(this.breed(parents));
  }
  checkpoint() {
    return {
      version: 1,
      ...(this.goal ? { goal: this.goal.id } : {}),
      generation: this.generation,
      round: this.round,
      history: this.history,
      records: this.records,
      wins: this.wins,
      discoveries: this.discoveries,
      weights: this.lanes.map((l) => l.weights),
    };
  }
  advance(seconds, onNext) {
    this.fraction += seconds;
    while (this.fraction >= this.stepSize) {
      this.fraction -= this.stepSize;
      if (!this.rest) this.simulate();
      else if (!--this.rest) {
        this.next();
        onNext?.(this.checkpoint());
      }
    }
  }
}
