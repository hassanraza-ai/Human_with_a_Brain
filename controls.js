// World tools share the live body and trained weight bank. Preview and
// construction pause playback without advancing the training clock.
const WorldMode = (() => {
  let tab = 'studio',
    viewId = 0,
    action = '',
    elapsed = 0,
    carry = 0,
    walking = false,
    support = 0,
    wasFallen = false;
  const restPose = Motor.names.map(() => 0);
  const status = (text) => ($('#controlMessage').textContent = text);
  function layout() {
    const world = viewId === 0,
      pose = PoseEditor.active,
      train = tab === 'studio' && !pose,
      build = tab === 'build',
      control = tab === 'control',
      fly = scene.park.free;
    $('#worldTabs').hidden = !world || pose;
    for (const b of all('[data-tool]')) b.setAttribute('aria-pressed', b.dataset.tool === tab);
    $('#cameraTools').hidden = !world;
    $('#flight').hidden = !world || !fly;
    $('#freeCam').setAttribute('aria-pressed', fly);
    $('#pad').hidden = !world || (!control && !fly);
    for (const b of all('[data-move=e],[data-move=q]')) b.hidden = !fly;
    $('#regularTools').hidden = !train;
    $('#characters').hidden = build || pose;
    $('#perform').hidden = !control;
    $('#builder').hidden = !build;
    $('#posePanel').hidden = $('#poseBar').hidden = !pose;
    $('#physical').hidden = !world || !train || fly;
    $('#soloBar').hidden = !train || viewId === 2;
    $('.sceneTitle').hidden = !train || viewId === 2 || (world && fly);
    $('#scene').classList.toggle('no-bar', build || control);
    $('#scene').classList.toggle('flying', fly && world);
    $('#driveHint').textContent = fly
      ? 'The pad now moves the camera. Choose Focus to walk again.'
      : 'Walk with WASD, the arrow keys or the pad. Move to interrupt a skill.';
  }
  function highlight() {
    for (const b of all('#actionsList button'))
      b.setAttribute('aria-pressed', b.dataset.name === action);
  }
  function stop() {
    action = '';
    elapsed = 0;
    walking = false;
    scene.park.release();
    highlight();
    status('Ready to move');
  }
  function perform(name) {
    if (!bank.has(name)) return;
    stop();
    if (body.status().height < 0.48) return status('Stand up first to perform a skill.');
    action = name;
    highlight();
    status('Performing ' + name);
  }
  function skills() {
    $('#actionsList').replaceChildren(
      ...[...bank.keys()].map((name, i) => {
        const b = document.createElement('button');
        b.dataset.name = name;
        if (local.has(name)) b.className = 'learned';
        b.title = (local.has(name) ? 'Local skill' : 'Main brain') + (i < 9 ? ' · ' + (i + 1) : '');
        if (i < 9) {
          const key = document.createElement('kbd');
          key.textContent = i + 1;
          b.append(key);
        }
        const label = document.createElement('span');
        label.append(name);
        if (local.has(name)) {
          const badge = document.createElement('small');
          badge.textContent = 'Local';
          label.append(badge);
        }
        b.append(label);
        b.onclick = () => perform(name);
        return b;
      }),
    );
    if (!bank.has(action)) action = '';
    highlight();
  }
  function switchTo(next) {
    if (run || PoseEditor.active || next === tab) return;
    stop();
    carry = 0;
    support = 0;
    if (tab === 'build') scene.park.build(false);
    tab = next;
    if (next === 'build') scene.park.build(true);
    else {
      if (next === 'control') {
        if (body.status().height < 0.55) resetBody();
        motors(true);
        skills();
      }
      scene.park.focus();
    }
    layout();
    $('#studio').scrollTop = 0;
  }
  function view(id) {
    if (PoseEditor.active && id === 0) return layout();
    // Carry a performing character into Brain without resetting the body.
    if (id === 1 && action) changeSkill(action, (elapsed % 2.56) / 2.56);
    if (PoseEditor.active) PoseEditor.close(false, true);
    if (id !== 0 || tab !== 'studio') switchTo('studio');
    viewId = id;
    scene.park.release();
    layout();
  }
  // Heading from the free joint's forward vector. This remains correct
  // after a physical perturbation or a change of direction mid-step.
  function steer(x, z, speed, dt) {
    const q = body.root;
    let turn = 0;
    if (speed) {
      const forward = Math.atan2(2 * (q[4] * q[6] + q[3] * q[5]), 1 - 2 * (q[4] * q[4] + q[5] * q[5]));
      const delta = Math.atan2(x, z) - forward;
      turn = Motor.clamp(Math.atan2(Math.sin(delta), Math.cos(delta)), -6 * dt, 6 * dt);
    }
    const [nx, nz] = scene.park.confine(q[0] + speed * x * dt, q[2] + speed * z * dt);
    body.steer(nx - q[0], nz - q[2], turn);
  }
  function control(dt) {
    const { x, z } = scene.park.motion(),
      moving = !!(x || z) && body.status().height >= 0.48;
    const speed = moving ? Number($('#stride').value) : 0;
    if (moving !== walking) {
      walking = moving;
      action = '';
      elapsed = 0;
      highlight();
      status(walking ? 'Walking · assisted travel' : 'Ready to move');
    }
    carry += dt;
    while (carry >= body.stepSize) {
      const h = body.stepSize;
      carry -= h;
      let target = restPose;
      if (walking || action) {
        elapsed += h;
        const duration = walking ? 1.24 / speed : 2.56;
        const t = 1 - Math.abs((2 * (elapsed % duration)) / duration - 1);
        target = Motor.forward(bank, walking ? 'March' : action, t * t * (3 - 2 * t)).target;
        if (elapsed >= duration && !walking && !$('#repeatSkill').checked) {
          status(action + ' complete');
          action = '';
          highlight();
        }
      }
      support = walking ? 1.5 : Math.max(0, support - h);
      body.advance(target, Math.min(1, support * 2));
      steer(x, z, speed, h);
    }
    $('#position').textContent =
      'X ' + body.root[0].toFixed(1) + ' · Z ' + body.root[2].toFixed(1) + ' m';
    const fallen = body.status().height < 0.48;
    $('#standHere').hidden = !fallen;
    if (fallen && (walking || action || !wasFallen)) {
      stop();
      status('Off balance. Stand here or return to start.');
    }
    wasFallen = fallen;
  }
  function draw(dt) {
    if (viewId !== 0) return false;
    if ($('#modal').open) dt = 0;
    scene.park.tick(dt);
    if (PoseEditor.active) scene.draw(PoseEditor.tick(dt));
    else if (tab === 'studio') return false;
    else {
      if (tab === 'control') control(dt);
      scene.draw(body);
    }
    return true;
  }
  function init() {
    scene.park.init();
    all('[data-tool]').forEach((b) => (b.onclick = () => switchTo(b.dataset.tool)));
    $('#stride').oninput = () => {
      fill($('#stride'));
      $('#speedLabel').textContent = $('#stride').value + ' m/s';
    };
    $('#stride').oninput();
    $('#rest').onclick = stop;
    $('#respawn').onclick = () => {
      stop();
      support = 0;
      resetBody();
      scene.park.focus();
    };
    $('#standHere').onclick = () => {
      const [x, , z] = body.root;
      stop();
      support = 0;
      resetBody();
      body.steer(x, z, 0);
      scene.park.focus();
    };
    document.addEventListener('keydown', (e) => {
      if (
        viewId !== 0 ||
        $('#modal').open ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.repeat ||
        e.target.matches('input,select,textarea')
      )
        return;
      if (e.key === 'Escape' && PoseEditor.active) PoseEditor.close();
      if (tab === 'control' && e.code === 'Space') {
        e.preventDefault();
        stop();
      }
      if (tab === 'control' && /^[1-9]$/.test(e.key))
        all('#actionsList button')[Number(e.key) - 1]?.click();
    });
    layout();
  }
  return {
    init,
    skills,
    view,
    layout,
    draw,
    get controlling() {
      return tab === 'control';
    },
    space() {
      if (PoseEditor.active) $('#animatePose').click();
      else if (tab === 'control') stop();
      else if (tab !== 'build') return false;
      return true;
    },
  };
})();
