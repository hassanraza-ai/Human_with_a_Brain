'use strict';
const $ = (s) => document.querySelector(s);
const all = (s) => [...document.querySelectorAll(s)];
const paths = {
  group:
    'M8 21v-2a4 4 0 0 1 8 0v2M2 17v-2a4 4 0 0 1 5-4M22 17v-2a4 4 0 0 0-5-4M9 9a3 3 0 1 0 6 0 3 3 0 1 0-6 0M3 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0M17 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  box: 'M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5m-9 5v10',
  brain:
    'M12 5c-1-5-7-3-6 1-3 0-4 4-2 6-4 3 0 7 2 6 0 5 6 5 6 1V5c1-5 7-3 6 1 3 0 4 4 2 6 4 3 0 7-2 6 0 5-6 5-6 1M6 6q0 3 2 3m10-3q0 3-2 3M6 18q0-3 2-3m10 3q0-3-2-3',
  body: 'M9 5a3 3 0 1 0 6 0 3 3 0 1 0-6 0M4 21v-3c0-10 16-10 16 0v3z',
  help: 'M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0M9 9a3 3 0 1 1 4 3q-1 1-1 2m0 3v.1',
  sync: 'M3 10a9 9 0 0 1 15-5l3 3V3m0 5h-5M21 14a9 9 0 0 1-15 5l-3-3v5m0-5h5',
  merge:
    'M6 8v9M4 6a2 2 0 1 0 4 0 2 2 0 0 0-4 0M4 19a2 2 0 1 0 4 0 2 2 0 1 0-4 0M8 7c1 5 9 2 10 10m-2 2a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  fit: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  play: 'M7 4v16l13-8z',
  pause: 'M8 6v12m8-12v12',
  reset: 'M3 11a9 9 0 1 1 2 7M3 5v6h6',
  undo: 'M9 5l-6 6 6 6m-6-6h11q7 0 7 8',
  train: 'M14 2 4 14h7l-1 8 10-12h-7z',
  branch: 'M6 3v14m-2 2a2 2 0 1 0 4 0 2 2 0 0 0-4 0M6 15q12 0 12-8m-2-2a2 2 0 1 0 4 0 2 2 0 0 0-4 0',
};
function icon(name) {
  return (
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' +
    (name === 'pause' ? 3.4 : 1.8) +
    '" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    paths[name] +
    '"/></svg>'
  );
}
all('i').forEach((i) => (i.innerHTML = icon(i.dataset.icon)));
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let key = 'synapse-training-v1',
  previewTime = 0;
const local = new Map();
let main = new Map(),
  bank = new Map(),
  goals = new Map(),
  sharedUpdates = [];
let evolution,
  scene,
  skill,
  mode = 'teach',
  part = 0,
  pose = 0,
  phase = 0,
  clock = 0,
  direction = 1;
let playing = !reduced.matches,
  editing = false,
  run = null,
  undo = null,
  revision = 'Bundled',
  syncing = false;
let steps = 0,
  saving = true;
let body,
  accumulator = 0,
  holding = false;
function message(text) {
  $('#notice').textContent = text;
}
function save() {
  try {
    localStorage.setItem(
      key,
      JSON.stringify([...local].map(([skill, weights]) => ({ version: 1, skill, weights }))),
    );
    saving = true;
  } catch {
    saving = false;
    message('Storage unavailable. Export your skill before leaving.');
  }
}
function restore() {
  try {
    for (const row of JSON.parse(localStorage.getItem(key) || '[]'))
      if (Motor.valid(row)) local.set(row.skill, row.weights);
  } catch {
    saving = false;
  }
}
function refreshBank() {
  bank = new Map([...main, ...local]);
  $('#skill').replaceChildren(...[...bank.keys()].map((name) => new Option(name, name)));
  $('#skill').value = skill;
  WorldMode.skills();
}
function goal() {
  if (!goals.has(skill)) goals.set(skill, Motor.decode(bank.get(skill)));
  return goals.get(skill);
}
function source() {
  $('#revision').textContent =
    (local.has(skill) ? (saving ? 'Local skill' : 'Session only') : 'Main brain') + ' · ' + revision;
}
function showDialog(panel, title) {
  for (const element of all('#modal article,#modal form')) element.hidden = element.id !== panel;
  $('#dialogTitle').textContent = title;
  $('#modal').showModal();
}
function fill(input) {
  input.style.setProperty('--fill', (100 * (input.value - input.min)) / (input.max - input.min) + '%');
}
function playback(value) {
  playing = value;
  holding = false;
  if (value) editing = false;
  $('#state').textContent = run ? 'Training' : editing ? 'Pose preview' : value ? 'Running' : 'Paused';
  $('#play').innerHTML = icon(value ? 'pause' : 'play');
  $('#play').setAttribute('aria-label', value ? 'Pause' : 'Play');
}
function scrub(p) {
  phase = p;
  direction = p === 1 ? -1 : 1;
  editing = false;
  playback(false);
  holding = true;
  $('#state').textContent = 'Holding phase';
}
function setPose(index) {
  pose = index;
  phase = pose;
  direction = pose ? -1 : 1;
  editing = true;
  playback(false);
  joints();
}
function joints() {
  all('#poses button').forEach((b, i) => b.setAttribute('aria-pressed', i === pose));
  $('#part').value = part;
  $('#joints').replaceChildren();
  Motor.names.forEach((name, i) => {
    if (Motor.groupOf(i) !== part) return;
    const label = document.createElement('label');
    const row = document.createElement('div');
    const input = document.createElement('input');
    const output = document.createElement('output');
    label.textContent = name;
    label.htmlFor = input.id = 'motor' + i;
    input.type = 'range';
    input.min = Motor.signed(i) ? -97 : 0;
    input.max = 97;
    const position = i + pose * Motor.size;
    input.value = Math.round(goal()[position] * 100);
    output.textContent = input.value + '%';
    label.append(output);
    fill(input);
    input.oninput = () => {
      goal()[position] = Number(input.value) / 100;
      output.textContent = input.value + '%';
      fill(input);
      phase = pose;
      direction = pose ? -1 : 1;
      editing = true;
      playback(false);
      resetMetrics();
      message('Target changed. Train to save the movement.');
    };
    row.append(label, input);
    $('#joints').append(row);
  });
}
function resetMetrics() {
  GoalEditor.clear();
  steps = 0;
  $('#progress').value = 0;
  $('#score').textContent = '—';
}
function motors(value) {
  body.enable(value);
  $('#wake').hidden = value;
  $('#motors').textContent = value ? 'Motors on' : 'Motors off';
  $('#motors').setAttribute('aria-pressed', value);
}
function resetBody() {
  previewTime = 0;
  body.reset();
  motors(true);
  accumulator = 0;
}
function changeSkill(name, cycle = null) {
  if (cycle === null) resetBody();
  skill = name;
  Characters.remember(name);
  $('#skill').value = skill;
  $('#title').textContent = skill;
  pose = 0;
  phase = cycle === null ? 0 : 1 - Math.abs(2 * cycle - 1);
  direction = cycle >= 0.5 ? -1 : 1;
  editing = false;
  playback(!reduced.matches || cycle !== null);
  joints();
  resetMetrics();
  source();
  message(local.has(skill) ? 'Local version active.' : 'Ready to train.');
}
function chooseMode(next) {
  mode = next;
  for (const b of all('[data-mode]')) {
    const active = b.dataset.mode === mode;
    b.setAttribute('aria-pressed', active);
    $('#' + b.dataset.mode).hidden = !active;
  }
  $('#metric').textContent = { teach: 'Pose match', reward: 'Reward', explore: 'Novelty' }[mode];
  $('#train span').textContent = {
    teach: 'Train skill',
    reward: 'Run reinforcement',
    explore: 'Discover motion',
  }[mode];
  resetMetrics();
  message('Ready to train.');
  if (next === 'explore') playback(!reduced.matches);
}
function select(target) {
  if (target === 'world') return setView(0);
  if (target === 'brain') return setView(1);
  if (run) return;
  part = target;
  joints();
}
function setView(id, automatic = false) {
  const group = id === 2;
  if (group && run) return;
  if (!group && evolution.active) evolution.leave();
  if (group) {
    evolution.configure(Characters.suffix, GoalEditor.groupTask());
    evolution.enter(automatic);
  }
  if (group || location.hash === '#evolve') {
    history.replaceState(null, '', location.pathname + location.search + (group ? '#evolve' : ''));
  }
  scene.view(id);
  const brain = id === 1;
  $('#scene').classList.toggle('split', brain);
  $('#inspector').hidden = $('#returnBody').hidden = !brain;
  $('#learning').hidden = brain;
  $('#panelTitle').textContent = brain ? 'Live brain' : 'Training studio';
  $('#undo').hidden = brain;
  if (brain) Inspector.clear();
  $('#stopPreview').hidden = !run;
  if (!group) $('#studio').scrollTop = 0;
  $('#evolveView').setAttribute('aria-pressed', group);
  for (const selector of ['#watchBar', '#groupHud', '#evolution']) $(selector).hidden = !group;
  for (const selector of ['#soloBar', '.sceneTitle', '#studio', '#sync', '#share'])
    $(selector).hidden = group;
  $('#worldView').setAttribute('aria-pressed', id === 0);
  $('#brainView').setAttribute('aria-pressed', id === 1);
  $('#legend').hidden = id !== 1;
  WorldMode.view(id);
  $('#readout').textContent = id ? 'Select a neuron' : 'Click the character to inspect its brain';
}
function busy(lock) {
  for (const field of all(
    '#studio :is(button,select,input):not(#inspector *),#sync,#share,#evolveView',
  )) {
    field.disabled = lock;
  }
  $('#stopPreview').hidden = !lock;
  $('#train').disabled = false;
  $('#undo').disabled = lock || !undo;
  $('#sync').disabled = lock || syncing;
}
function start() {
  if (run) return finish(true);
  const before = bank.get(skill);
  const custom = mode === 'reward' && GoalEditor.current();
  const advance = custom
    ? RewardModel.train(before, custom, body.evaluateGoal)
    : Motor.train(mode, before, goal().slice(), $('#task').value, [...bank.values()], body.episode);
  run = {
    custom,
    advance,
    previous: local.get(skill),
    last: -Infinity,
    round: 1,
    archive: [...bank.values()],
  };
  resetMetrics();
  busy(true);
  $('#train span').textContent = 'Stop & keep';
  playback(!reduced.matches);
  editing = false;
}
function finish(stopped) {
  if (steps || run.round > 1) {
    undo = { name: skill, previous: run.previous };
    local.set(skill, bank.get(skill));
    if (mode !== 'teach') goals.delete(skill);
    save();
    source();
    joints();
  }
  const trials = run.trials;
  if (!steps && run.round > 1) steps = 60;
  run = null;
  busy(false);
  $('#train span').textContent = {
    teach: 'Train skill',
    reward: 'Run reinforcement',
    explore: 'Discover motion',
  }[mode];
  if (trials) {
    resetBody();
    phase = 0;
    direction = 1;
    if (saving) message(trials + ' trials · Best move saved locally.');
  } else if (saving)
    message(
      steps ? (stopped ? 'Stopped · ' : '') + steps + ' steps · Saved locally.' : 'Training cancelled.',
    );
  playback(!reduced.matches);
}
function learn(time) {
  if (!run || time - run.last < 40) return;
  const count =
    mode !== 'teach'
      ? 1
      : Math.min(60 - steps, steps ? Math.max(1, Math.floor((time - run.last) / 40)) : 1);
  run.last = time;
  let result;
  for (let i = 0; i < count; i++) result = run.advance();
  steps = result.step;
  bank.set(skill, result.weights);
  const label = (x) => (mode === 'teach' ? (100 * x).toFixed(1) + '%' : x.toFixed(3));
  const score = label(result.initial) + ' → ' + label(result.score);
  $('#score').textContent = score;
  $('#progress').value = steps;
  if (result.report) {
    run.trials = result.trials;
    GoalEditor.report(result.report);
  }
  const continuous = mode === 'explore' && $('#continuous').checked;
  message(
    (result.report ? result.trials + ' trials · ' : continuous ? 'Round ' + run.round + ' · ' : '') +
      'Step ' +
      steps +
      ' of 60',
  );
  if (steps === 60 && continuous) {
    run.archive.push(result.weights);
    if (run.archive.length > bank.size + 12) run.archive.splice(bank.size, 1);
    run.advance = Motor.train('explore', result.weights, null, null, run.archive, body.episode);
    run.round++;
    local.set(skill, result.weights);
    goals.delete(skill);
    save();
    steps = 0;
  } else if (steps === 60) finish(false);
}
let previous;
function commands() {
  const t = phase * phase * (3 - 2 * phase);
  const signals = Motor.forward(bank, skill, t);
  if (editing) {
    signals.gates.fill(0);
    signals.target = goal().slice(pose * Motor.size, (pose + 1) * Motor.size);
  }
  return { phase: t, signals };
}
function frame(now) {
  const dt = Math.min(0.2, (now - (previous ?? now)) / 1000);
  previous = now;
  if (evolution.active) {
    evolution.draw(dt, now);
    requestAnimationFrame(frame);
    return;
  }
  if (WorldMode.draw(dt)) {
    requestAnimationFrame(frame);
    return;
  }
  if (!$('#modal').open) {
    learn(now);
    if (playing || editing || holding || previewTime > 0) {
      const preview = !(playing || editing || holding);
      accumulator += preview ? Math.min(dt, previewTime) : dt * Number($('#speed').value);
      previewTime = preview ? Math.max(0, previewTime - dt) : 0;
      while (accumulator >= body.stepSize) {
        accumulator -= body.stepSize;
        clock += body.stepSize;
        if (playing) {
          phase += (direction * body.stepSize) / 1.28;
          if (phase >= 1 || phase <= 0) {
            direction *= -1;
            phase = Motor.clamp(phase, 0, 1);
          }
        }
        body.advance(commands().signals.target);
      }
    }
  }
  $('#phase').value = Math.round(100 * phase);
  fill($('#phase'));
  const { height, contacts, effort } = body.status();
  $('#torque').textContent = Math.round(effort) + ' N·m';
  $('#height').textContent = height.toFixed(2) + ' m';
  $('#contacts').textContent = contacts;
  $('#stand').hidden = height > 0.54;
  const { values, root, drives, network, gains } = body;
  scene.draw({
    skill,
    bank,
    ...commands(),
    values,
    root,
    drives,
    network,
    gains,
    time: clock,
    reduced: reduced.matches,
    inspect: Inspector.inspect,
  });
  requestAnimationFrame(frame);
}
async function sync(manual) {
  if (syncing || run) return;
  syncing = true;
  $('#sync').disabled = true;
  let result;
  try {
    const next = await SharedBrain.sync();
    if (run) return;
    for (const name of main.keys()) {
      if (
        !local.has(name) &&
        goals.has(name) &&
        goals.get(name).every((v, i) => v === Math.tanh(main.get(name)[i]))
      )
        goals.delete(name);
    }
    main = next.bank;
    revision = next.sha.slice(0, 7);
    sharedUpdates = next.updates;
    // A sync never discards a local trained version or an edited teaching target.
    if (!main.has(skill) && !local.has(skill)) skill = main.keys().next().value;
    refreshBank();
    source();
    joints();
    $('#title').textContent = skill;
    result =
      'Main brain ' +
      revision +
      ' · ' +
      main.size +
      ' skills · ' +
      sharedUpdates.length +
      ' merged contributions.';
    if (next.skipped) result += ' Skipped ' + next.skipped + ' invalid files.';
    if (local.has(skill)) result += ' Your local copy of ' + skill + ' is active.';
  } catch {
    result = 'GitHub could not be reached. Using ' + revision + ' weights. Retry Sync later.';
    if (!manual && !run) message(result);
  } finally {
    syncing = false;
    $('#sync').disabled = !!run;
  }
  if (manual) {
    $('#syncResult').textContent = result;
    $('#useMain').hidden = !local.has(skill) || !main.has(skill);
    showDialog('syncInfo', 'Sync brain');
  }
}
async function share() {
  if (!local.has(skill)) {
    $('#syncResult').textContent =
      'This skill uses the shared weights. Change the poses and train, or run Reward or Explore, to create a local version for review.';
    $('#useMain').hidden = true;
    showDialog('syncInfo', 'Train a local version first');
    return;
  }
  const name = skill;
  const data = await SharedBrain.contribution(name, local.get(name));
  if (
    sharedUpdates.some(
      (row) =>
        row.skill === name && row.weights.every((x, i) => x === Number(local.get(name)[i].toFixed(6))),
    )
  ) {
    $('#syncResult').textContent = 'This version of ' + name + ' is already included in the main brain.';
    $('#useMain').hidden = false;
    showDialog('syncInfo', 'Already shared');
    return;
  }
  $('#summary').textContent =
    name + ' · ' + Motor.size + ' motors · Two poses. Only the saved weights and skill name are shared.';
  $('#filename').value = data.filename;
  $('#payload').value = data.text;
  $('#github').href = data.url;
  $('#download').href = 'data:application/json;charset=utf-8,' + encodeURIComponent(data.text);
  $('#download').download = data.filename.split('/').pop();
  $('#copy').textContent = 'Copy weights';
  showDialog('publish', 'Contribute to main');
}
function adoptWinner(title, weights) {
  let name = title,
    index = 1;
  const names = new Set([...bank.keys()].map((k) => k.toLowerCase()));
  while (names.has(name.toLowerCase())) name = title + ' ' + ++index;
  local.set(name, weights);
  undo = { name, previous: undefined };
  $('#undo').disabled = false;
  save();
  refreshBank();
  setView(0);
  changeSkill(name);
  chooseMode('teach');
  $('#worldView').focus();
  message(
    saving
      ? 'Winner saved locally. Open Brain to inspect it.'
      : 'Session only. Export the winner before leaving.',
  );
}
function wire() {
  PoseEditor.init();
  WorldMode.init();
  evolution = watchEvolution(scene, body, adoptWinner);
  $('#studyAgent').onclick = () => {
    const pop = evolution.population;
    const i = scene.crowd.selected;
    if (!pop || i < 0) return;
    adoptWinner('Agent ' + (i + 1), pop.lanes[i].weights.slice());
    setView(1);
  };
  $('#evolveView').disabled = false;
  $('#evolveView').onclick = () => setView(2);
  window.addEventListener('hashchange', () => setView(location.hash === '#evolve' ? 2 : 0));
  $('#returnBody').onclick = $('#worldView').onclick = () => setView(0);
  $('#brainView').onclick = () => setView(1);
  $('#play').onclick = () => playback(!playing || editing);
  $('#motors').onclick = () => {
    motors(!body.enabled);
    playback(true);
  };
  $('#push').onclick = () => {
    body.push();
    playback(true);
  };
  $('#wake').onclick =
    $('#stand').onclick =
    $('#restart').onclick =
      () => {
        resetBody();
        scrub(0);
        playback(true);
      };
  $('#phase').oninput = (e) => scrub(e.target.value / 100);
  for (const button of all('[data-zoom]'))
    button.onclick = () => scene.zoom(Number(button.dataset.zoom));
  $('#skill').onchange = (e) => changeSkill(e.target.value);
  $('#part').replaceChildren(...Motor.groups.map((name, i) => new Option(name, i)));
  $('#part').onchange = (e) => select(Number(e.target.value));
  all('#poses button').forEach((b, i) => (b.onclick = () => setPose(i)));
  all('[data-mode]').forEach((b) => (b.onclick = () => chooseMode(b.dataset.mode)));
  $('#neutral').onclick = () => {
    goal().fill(0, pose * Motor.size, (pose + 1) * Motor.size);
    setPose(pose);
    resetMetrics();
  };
  $('#train').onclick = start;
  $('#stopPreview').onclick = () => {
    if (run) finish(true);
  };
  $('#undo').onclick = () => {
    if (undo.previous) local.set(undo.name, undo.previous);
    else local.delete(undo.name);
    goals.delete(undo.name);
    refreshBank();
    changeSkill(bank.has(undo.name) ? undo.name : bank.keys().next().value);
    undo = null;
    $('#undo').disabled = true;
    save();
  };
  GoalEditor.init();
  $('#add').onclick = () => {
    $('#name').value = '';
    showDialog('newSkill', 'Create a skill');
    $('#name').focus();
  };
  $('#name').oninput = (e) => e.target.setCustomValidity('');
  $('#newSkill').onsubmit = (e) => {
    e.preventDefault();
    const name = $('#name').value.trim();
    if (!Motor.validName(name) || [...bank.keys()].some((k) => k.toLowerCase() === name.toLowerCase())) {
      $('#name').setCustomValidity('Choose a unique skill name starting with a letter.');
      $('#name').reportValidity();
      return;
    }
    local.set(name, Motor.blank());
    save();
    refreshBank();
    changeSkill(name);
    setView(0);
    chooseMode('teach');
    setPose(0);
    $('#modal').close();
  };
  $('#help').onclick = () => showDialog('guide', 'Training guide');
  $('#close').onclick = () => $('#modal').close();
  $('#share').onclick = share;
  $('#copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText($('#payload').value);
      $('#copy').textContent = 'Copied';
    } catch {
      $('#payload').select();
      $('#copy').textContent = 'Select & copy';
    }
  };
  $('#sync').onclick = () => sync(true);
  $('#useMain').onclick = () => {
    undo = { name: skill, previous: local.get(skill) };
    $('#undo').disabled = false;
    local.delete(skill);
    goals.delete(skill);
    save();
    refreshBank();
    changeSkill(skill);
    $('#modal').close();
  };
  document.addEventListener('keydown', (e) => {
    if (
      e.defaultPrevented ||
      e.repeat ||
      $('#modal').open ||
      e.target.matches('select,button,input,textarea,a')
    )
      return;
    if (e.code === 'Space') {
      e.preventDefault();
      if (!WorldMode.space()) $(evolution.active ? '#pauseGroup' : '#play').click();
    }
  });
  reduced.onchange = () => {
    playback(!reduced.matches);
    if (reduced.matches) evolution.pause(true);
  };
}
async function init() {
  try {
    const [simulation, rig, seed] = await Promise.all([
      loadPhysics(),
      createWorld($('#world'), $('#overlay'), select),
      fetch('brain/seed.json').then((r) => r.json()),
    ]);
    body = simulation;
    scene = rig;
    main = SharedBrain.average(seed);
    wire();
    await Characters.init();
    $('#train').disabled = false;
    $('#loading').hidden = true;
    if (location.hash === '#evolve') setView(2, true);
    requestAnimationFrame(frame);
    sync(false);
  } catch (error) {
    console.error(error);
    $('#loading').textContent =
      'Unable to load the 3D world. Enable WebGL 2 and reload, or open Anatomy for the 2D simulator.';
    $('#state').textContent = 'Unavailable';
  }
}
init();
