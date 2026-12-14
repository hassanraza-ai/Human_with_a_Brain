// Evolve owns its own time, policies and controls. The studio stays paused
// at its existing pose while the population is on screen.
function watchEvolution(scene, source, copyWinner) {
  let storage = 'synapse-evolution-v1',
    signature,
    goal;
  const crowd = scene.crowd;
  let active = false,
    paused = false,
    pop,
    ready = false,
    previousKey = '',
    selected = -2,
    lastPaint = -Infinity;
  const cards = crowd.colors.map((color, i) => {
    const button = document.createElement('button');
    button.style.setProperty('--shirt', color);
    const name = document.createElement('b');
    name.textContent = String(i + 1).padStart(2, '0');
    const distance = document.createElement('span');
    button.append(name, distance);
    button.onclick = () => crowd.focus(crowd.selected === i ? -1 : i);
    $('#roster').append(button);
    return { button, distance };
  });
  function store(checkpoint) {
    try {
      localStorage.setItem(
        storage,
        JSON.stringify({ ...checkpoint, ...(signature !== '16:{}' ? { circuit: signature } : {}) }),
      );
    } catch {
      $('#savedState').textContent = 'Storage unavailable. Progress lasts for this visit.';
    }
  }
  function pause(value) {
    paused = value;
    $('#pauseGroup').innerHTML = icon(paused ? 'play' : 'pause');
    $('#pauseGroup').setAttribute('aria-label', paused ? 'Resume learning' : 'Pause learning');
    $('#watchState').textContent = paused ? 'Paused' : 'Learning';
  }
  function reset(checkpoint) {
    if (!pop) pop = new Evolution(source, checkpoint, goal);
    else pop.restart(checkpoint, goal);
    previousKey = '';
    selected = -2;
    crowd.focus(-1);
    pause(false);
    store(pop.checkpoint());
  }
  async function enter(automatic) {
    active = true;
    if (ready) return;
    $('#loading').hidden = false;
    $('#loading').textContent = 'Preparing 12 agents…';
    $('#pauseGroup').disabled = $('#newRun').disabled = true;
    try {
      await crowd.load();
      if (!active) return;
      if (!ready) {
        let checkpoint;
        try {
          checkpoint = JSON.parse(localStorage.getItem(storage));
          // A different motor circuit must earn its own scores. Keep the starting policies.
          if (
            (goal ? checkpoint?.goal === goal.id : Evolution.valid(checkpoint)) &&
            checkpoint?.records &&
            (checkpoint.circuit || '16:{}') !== signature
          ) {
            checkpoint = {
              ...checkpoint,
              generation: 1,
              round: 0,
              wins: 0,
              history: [],
              discoveries: [],
              records: checkpoint.records.map(() => null),
            };
          }
        } catch {}
        reset(checkpoint);
        if (reduced.matches && automatic) pause(true);
      }
      ready = true;
      $('#pauseGroup').disabled = $('#newRun').disabled = false;
      $('#loading').hidden = true;
    } catch (error) {
      console.error(error);
      if (active) $('#loading').textContent = 'Could not load the group. Select Evolve to retry.';
    }
  }
  function leave() {
    active = false;
    $('#loading').hidden = true;
  }
  function summary() {
    const key = pop.generation + '-' + pop.history.length;
    if (key === previousKey) return;
    previousKey = key;
    const last = pop.history.at(-1);
    $('#generation').textContent = 'Generation ' + pop.generation;
    $('#challenge').textContent = pop.course[0];
    $('#rosterLabel').textContent = goal ? 'Live points' : 'Distance to target';
    $('#firstAttempt').textContent = goal && pop.generation > 60 ? 'Last 60 trials' : 'First attempt';
    $('#objectiveText').textContent = goal
      ? '12 agents compete on your rules. Scores include penalties.'
      : pop.exploring
        ? 'The group chose two new targets from its own movements. Green means the hand is in range.'
        : '12 agents learn to reach two gold targets and stay upright. Green means the hand is in range.';
    $('#wins').textContent = goal ? goal.rules.length + ' rules' : pop.wins + ' solved';
    $('#trials').textContent = (
      (pop.generation - 1 + Number(!!pop.rest)) *
      Evolution.size
    ).toLocaleString();
    $('#bestScore').textContent = last ? last.best.toFixed(1) : '—';
    $('#meanScore').textContent = last ? last.mean.toFixed(1) : '—';
    const { min, max } = goal ? RewardModel.bounds(goal) : { min: 0, max: 100 };
    for (const field of ['best', 'mean']) {
      const points = pop.history.map((row, i) => [
        2 + (280 * i) / Math.max(1, pop.history.length - 1),
        74 - ((row[field] - min) / (max - min)) * 70,
      ]);
      if (points.length === 1) points.push([4, points[0][1]]);
      $('#' + field + 'Line').setAttribute('points', points.map((p) => p.join(',')).join(' '));
    }
    const record = pop.championRecord;
    $('#keep').disabled = !record;
    if (!last) {
      $('#roundResult').textContent = goal
        ? 'Testing your goal'
        : record
          ? 'Returning to a learned challenge'
          : 'Exploring new targets';
      $('#evoStatus').textContent = goal
        ? 'Each agent completes one full motion.'
        : record
          ? 'Agent 01 is using the previous record.'
          : 'The first scores appear after both reaches.';
    } else {
      const gain = last.best - pop.history[0].best;
      $('#roundResult').textContent = pop.rest
        ? 'Agent ' + String(pop.lanes.indexOf(pop.ranked[0]) + 1).padStart(2, '0') + ' won this trial'
        : 'Agent 01 repeats the winning moves';
      $('#evoStatus').textContent =
        'Attempt ' +
        (goal ? pop.generation - Number(!pop.rest) : pop.history.length) +
        ' · ' +
        (gain > 0.05
          ? 'Up ' +
            gain.toFixed(1) +
            (goal ? ' points in this chart.' : ' points since the first trial.')
          : 'The top three pass on their weights.');
    }
  }
  function draw(dt, now) {
    if (!ready) return;
    const running = !paused && !$('#modal').open && !document.hidden;
    if (running) pop.advance(dt * Number($('#groupSpeed').value), store);
    summary();
    if (running || selected === -2) $('#roundProgress').value = pop.progress;
    const label = pop.rest
      ? pop.solved
        ? 'Both reached'
        : 'Selecting'
      : goal
        ? pop.hand
          ? 'To pose A'
          : 'To pose B'
        : pop.hand
          ? 'Left hand'
          : 'Right hand';
    if ($('#hand').textContent !== label) $('#hand').textContent = label;
    const changed = selected !== crowd.selected;
    if (changed) {
      selected = crowd.selected;
      $('#showAll').disabled = $('#studyAgent').hidden = selected < 0;
      $('#hint').textContent =
        selected < 0
          ? 'Select an agent for a closer look.'
          : 'Following agent ' + String(selected + 1).padStart(2, '0') + '. Tap the field to show all.';
      cards.forEach(({ button }, i) => button.setAttribute('aria-pressed', i === selected));
    }
    if (changed || now - lastPaint >= 90) {
      lastPaint = now;
      cards.forEach(({ distance, button }, i) => {
        const lane = pop.lanes[i];
        const val = goal
          ? lane.meter.report().score.toFixed(1)
          : lane.fallen
            ? 'Fell'
            : lane.distance === null
              ? '—'
              : Math.round(lane.distance * 100) + ' cm';
        if (distance.textContent !== val) distance.textContent = val;
        button.classList.toggle('hit', lane.hit);
      });
    }
    scene.drawGroup(pop, running || changed);
  }
  $('#showAll').onclick = () => crowd.focus(-1);
  $('#pauseGroup').onclick = () => pause(!paused);
  $('#newRun').onclick = () => showDialog('confirmRun', 'New population');
  $('#restartGroup').onclick = () => {
    reset();
    $('#modal').close();
  };
  $('#keep').onclick = () => {
    if (pop?.championRecord) {
      const name =
        Motor.validName(pop.course[0]) && pop.course[0].length <= 23 ? pop.course[0] : 'Evolved move';
      copyWinner(name, pop.championRecord.weights.slice());
    }
  };
  return {
    configure(suffix, custom = null) {
      goal = custom;
      const next =
        source.network.hidden.length +
        ':' +
        JSON.stringify(source.network.edits || {}) +
        (goal ? JSON.stringify(goal.rules) : '');
      const key = 'synapse-evolution-v1' + suffix + (goal ? ':goal:' + goal.id : '');
      if (next === signature && storage === key) {
        if (pop) pop.goal = goal;
        previousKey = '';
        return;
      }
      storage = key;
      signature = next;
      ready = false;
      if (pop) for (const lane of pop.lanes) lane.body.configure(source.network);
    },
    enter,
    leave,
    draw,
    pause,
    get active() {
      return active;
    },
    get population() {
      return pop;
    },
  };
}
