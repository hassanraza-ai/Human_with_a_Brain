const GoalEditor = (() => {
  const builtIn = {
    lift: 'Earn more for raising both arms together.',
    squat: 'Bend both knees and hips equally, then straighten.',
    step: 'Lift opposite knees in successive poses.',
    bow: 'Lean forward from a neutral starting pose.',
  };
  let profile, editing;
  const find = (id) => profile.rewardGoals.find((g) => g.id === id);
  const current = () => find($('#task').value);
  const signed = (n) => (n > 0 ? '+' : '') + n.toFixed(2);
  const ruleList = () => all('#rules .rule');
  function bind(p) {
    profile = p;
    if (!RewardModel.validList(p.rewardGoals)) p.rewardGoals = [];
    refresh();
  }
  function refresh() {
    const list = profile.rewardGoals;
    $('#customGoals').hidden = $('#evoGoal').hidden = !list.length;
    $('#customGoals').replaceChildren(...list.map((g) => new Option(g.name, g.id)));
    $('#evoGoal').replaceChildren(
      new Option('Reach challenges', ''),
      ...list.map((g) => new Option(g.name, g.id)),
    );
    $('#task').value =
      find(profile.task) || Object.hasOwn(builtIn, profile.task) ? profile.task : 'lift';
    $('#evoGoal').value = find(profile.groupTask) ? profile.groupTask : '';
    clear();
  }
  function clear() {
    if (!profile) return;
    const g = current();
    $('#goalPanel').hidden = !g;
    $('#objective').textContent = g ? '' : builtIn[$('#task').value];
    $('#objective').hidden = $('#ratePose').hidden = !!g;
    if (g) report();
  }
  function report(result, title = 'Best trial') {
    const goal = current();
    if (!goal) return;
    $('#reportTitle').textContent = result ? title : 'Scoring rules';
    const cards = goal.rules.map((rule, i) => {
      const measured = result?.rows[i];
      const sensor = RewardModel.sensors.get(rule.metric);
      const line = document.createElement('div');
      line.className = 'pointRow ' + (rule.points < 0 ? 'loss' : 'gain');
      const label = document.createElement('span'),
        value = document.createElement('b'),
        description = document.createElement('small');
      label.textContent = sensor.label;
      const condition =
        rule.metric === 'fall'
          ? ''
          : RewardModel.operators[rule.op] +
            ' ' +
            rule.target +
            (sensor.unit === 'cm' ? ' ' : '') +
            sensor.unit +
            ' · ';
      const observation = !measured
        ? ''
        : rule.metric === 'fall'
          ? measured.value
            ? ' · Fell'
            : ' · No fall'
          : ' · ' + measured.value.toFixed(1) + (sensor.unit === 'cm' ? ' ' : '') + sensor.unit;
      description.textContent = condition + RewardModel.phases[rule.when] + observation;
      value.textContent = measured
        ? signed(measured.points)
        : (rule.points > 0 ? '+' : '') + rule.points;
      line.append(label, value, description);
      return line;
    });
    $('#breakdown').replaceChildren(...cards);
    $('#totals').hidden = !result;
    if (result) {
      $('#positiveTotal').textContent = signed(result.reward);
      $('#negativeTotal').textContent = signed(result.penalty);
      $('#netTotal').textContent = signed(result.score);
    }
  }
  function buttons() {
    const rules = ruleList();
    $('#addReward').disabled = $('#addPenalty').disabled = rules.length >= 10;
    for (const [i, row] of rules.entries()) {
      row.setAttribute('aria-label', 'Rule ' + (i + 1));
      row.querySelector('.removeRule').disabled = rules.length === 1;
    }
  }
  function add(rule, focus = false) {
    const row = $('#ruleTemplate').content.firstElementChild.cloneNode(true);
    const field = (name) => row.querySelector('.' + name);
    for (const [id, s] of RewardModel.sensors) field('sensor').add(new Option(s.label, id));
    for (const [id, label] of Object.entries(RewardModel.phases))
      field('period').add(new Option(label, id));
    for (const [id, label] of Object.entries(RewardModel.operators))
      field('operator').add(new Option(label, id));
    field('kind').value = String(Math.sign(rule.points));
    field('points').value = Math.abs(rule.points);
    field('period').value = rule.when;
    field('operator').value = rule.op;
    field('sensor').value = rule.metric;
    const input = field('threshold');
    const metric = () => RewardModel.sensors.get(field('sensor').value);
    function syncSensor(target) {
      const s = metric();
      const event = s.key === 'fall';
      const pose = s.key === 'pose';
      field('designRule').hidden = field('poseHint').hidden = !pose;
      field('capture').textContent = pose ? 'Recapture' : 'Use current';
      if (pose && !row.reference) row.reference = RewardModel.snapshot(body);
      field('criteria').hidden = event;
      input.disabled = event;
      input.min = s.min;
      input.max = s.max;
      input.value = target;
      field('unit').textContent = s.unit;
      field('capture').title = 'Read this measurement from the current body';
    }
    field('designRule').onclick = () => {
      const title = $('#dialogTitle').textContent;
      $('#modal').close();
      PoseEditor.open(row.reference, (values) => {
        if (values) {
          row.reference = values;
          field('poseHint').textContent = 'Updated with the 18 joint angles from the animation.';
        }
        showDialog('goalEditor', title);
        field('designRule').focus();
      });
    };
    row.reference = rule.reference;
    syncSensor(rule.target);
    field('sensor').onchange = () => {
      field('operator').value = metric().key === 'pose' ? 'near' : 'above';
      syncSensor(metric().target);
    };
    field('kind').onchange = () => row.classList.toggle('loss', field('kind').value === '-1');
    field('kind').onchange();
    field('capture').onclick = () => {
      const s = metric();
      if (s.key === 'pose') {
        row.reference = RewardModel.snapshot(body);
        field('poseHint').textContent = 'Updated with the current 18 joint angles.';
        input.value = 0;
      } else input.value = Motor.clamp(s.read(body), s.min, s.max).toFixed(1);
      input.focus();
    };
    field('removeRule').onclick = () => {
      row.remove();
      buttons();
    };
    $('#rules').append(row);
    buttons();
    if (focus) field('sensor').focus();
  }
  function reward() {
    return { metric: 'height0', when: 'b', op: 'above', target: 155, points: 10 };
  }
  function penalty() {
    return { metric: 'fall', when: 'cycle', op: 'above', target: 1, points: -15 };
  }
  function edit(goal, example) {
    editing = goal;
    $('#goalName').value = goal?.name || '';
    $('#goalError').textContent = '';
    $('#deleteGoal').hidden = !goal;
    $('#rules').replaceChildren();
    for (const rule of goal?.rules || [
      ...(Array.isArray(example) ? example : [example || reward()]),
      penalty(),
    ])
      add(rule);
    showDialog('goalEditor', goal ? 'Edit reward goal' : 'New reward goal');
    $('#modal').scrollTop = 0;
    $('#goalName').focus();
  }
  function submit(event) {
    event.preventDefault();
    const name = $('#goalName').value.trim();
    const list = profile.rewardGoals;
    const fail = (text) => ($('#goalError').textContent = text);
    if (!name || list.some((g) => g !== editing && g.name.toLowerCase() === name.toLowerCase()))
      return fail('Choose a unique goal name.');
    if (!editing && list.length >= 100)
      return fail('This character has 100 goals. Remove one before adding another.');
    const rules = ruleList().map((row) => {
      const val = (key) => row.querySelector('.' + key).value;
      return {
        ...(val('sensor') === 'pose' ? { reference: row.reference } : {}),
        metric: val('sensor'),
        when: val('period'),
        op: val('operator'),
        target: Number(val('threshold')),
        points: Number(val('kind')) * Number(val('points')),
      };
    });
    const goal = { id: editing?.id || crypto.randomUUID(), name, rules };
    if (!RewardModel.valid(goal)) return fail('Check the target and points of each rule.');
    if (editing) list[list.indexOf(editing)] = goal;
    else list.push(goal);
    profile.task = goal.id;
    Characters.persist();
    refresh();
    resetMetrics();
    $('#modal').close();
    message('Score the current move or start training.');
  }
  function group() {
    profile.groupTask = $('#evoGoal').value;
    Characters.persist();
    setView(2);
  }
  function init() {
    $('#task').onchange = () => {
      profile.task = $('#task').value;
      Characters.persist();
      resetMetrics();
      message('Ready to train.');
    };
    $('#newGoal').onclick = () => edit();
    function capture(points) {
      edit(null, {
        metric: 'pose',
        when: phase < 0.5 ? 'a' : 'b',
        op: 'near',
        target: 0,
        reference: RewardModel.snapshot(body),
        points,
      });
      $('#goalName').value = points > 0 ? 'Match this pose' : 'Avoid this pose';
      $('#goalName').select();
    }
    $('#likePose').onclick = () => capture(10);
    $('#avoidPose').onclick = () => capture(-10);
    $('#editGoal').onclick = () => edit(current());
    $('#goalEditor').onsubmit = submit;
    $('#addReward').onclick = () => add(reward(), true);
    $('#addPenalty').onclick = () =>
      add({ metric: 'tilt', when: 'cycle', op: 'above', target: 20, points: -5 }, true);
    $('#deleteGoal').onclick = () => {
      $('#removeText').textContent =
        'Remove “' + editing.name + '” and its Evolve history? Trained skills will be kept.';
      showDialog('removeGoal', 'Delete goal');
    };
    $('#cancelRemove').onclick = () => showDialog('goalEditor', 'Edit reward goal');
    $('#confirmRemove').onclick = () => {
      profile.rewardGoals = profile.rewardGoals.filter((g) => g !== editing);
      try {
        localStorage.removeItem('synapse-evolution-v1' + Characters.suffix + ':goal:' + editing.id);
      } catch {}
      if (profile.groupTask === editing.id) profile.groupTask = '';
      profile.task = profile.rewardGoals[0]?.id || 'lift';
      Characters.persist();
      refresh();
      resetMetrics();
      $('#modal').close();
      message('Goal deleted. Your skills are unchanged.');
    };
    $('#testGoal').onclick = () => {
      const result = body.evaluateGoal(bank.get(skill), current());
      resetMetrics();
      report(result, 'Current move');
      $('#score').textContent = signed(result.score);
      message('One complete cycle from a standing start.');
    };
    $('#groupGoal').onclick = () => {
      $('#evoGoal').value = current().id;
      group();
    };
    $('#evoGoal').onchange = group;
  }
  function fromPreview(rules) {
    edit(null, rules);
    $('#goalName').value =
      (rules[0].points > 0 ? 'Match' : 'Avoid') + (rules.length === 2 ? ' both poses' : ' this pose');
    $('#goalName').select();
  }
  return { fromPreview, init, bind, clear, current, report, groupTask: () => find($('#evoGoal').value) };
})();
