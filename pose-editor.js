// Pose authoring is kinematic. A separate MuJoCo state keeps the feet on
// the floor without overwriting the live character or a saved movement.
const PoseEditor = (() => {
  let active = false,
    frames,
    part = 0,
    t = 1,
    playing = false,
    direction = -1,
    done,
    drag,
    handles = [],
    history = [];
  const radians = Math.PI / 180;
  const markers = [
    ['wristR', [0, 1, 2]],
    ['wristL', [4, 5, 6]],
    ['lowerarm01R', [0, 1]],
    ['lowerarm01L', [4, 5]],
    ['footR', [8, 9, 10]],
    ['footL', [11, 12, 13]],
    ['lowerleg01R', [8]],
    ['lowerleg01L', [11]],
    ['head', [15, 16]],
    ['spine03', [14]],
  ];
  const side = () => (t < 0.5 ? 0 : 1);
  const angles = () => frames[0].map((v, i) => v + (frames[1][i] - v) * t * t * (3 - 2 * t));
  const limit = (v, i) => Motor.clamp(v, ...body.ranges[i]);
  function remember() {
    history.push({ frames: frames.map((a) => a.slice()), t });
    if (history.length > 40) history.shift();
    $('#poseUndo').disabled = false;
  }
  function play(on) {
    playing = on;
    $('#animatePose').innerHTML = icon(on ? 'pause' : 'play');
    $('#animatePose').setAttribute('aria-label', on ? 'Pause preview' : 'Preview animation');
  }
  function controls() {
    const current = angles();
    for (const el of all('#poseSliders input')) {
      const i = Number(el.dataset.index);
      el.value = Math.round(current[i] / radians);
      fill(el);
      el.previousElementSibling.querySelector('output').textContent = el.value + '°';
    }
    for (const el of all('[data-frame]'))
      el.setAttribute('aria-pressed', Number(el.dataset.frame) === t);
    $('#clonePose').textContent = 'Copy to ' + (side() ? 'A' : 'B');
    $('#poseTime').value = Math.round(t * 100);
    fill($('#poseTime'));
  }
  function sliders(group) {
    part = group;
    $('#posePart').value = group;
    $('#poseSliders').replaceChildren();
    Motor.names.forEach((name, i) => {
      if (Motor.groupOf(i) !== group) return;
      const label = document.createElement('label'),
        input = document.createElement('input');
      input.id = 'poseJoint' + i;
      label.className = 'row';
      label.htmlFor = input.id;
      label.append(name, document.createElement('output'));
      input.type = 'range';
      input.dataset.index = i;
      input.min = Math.ceil(body.ranges[i][0] / radians);
      input.max = Math.floor(body.ranges[i][1] / radians);
      input.onpointerdown = () => {
        play(false);
        remember();
      };
      input.onkeydown = (e) => {
        if (!e.repeat && e.key !== 'Tab') remember();
      };
      input.oninput = () => {
        keyframe();
        frames[side()][i] = limit(Number(input.value) * radians, i);
        controls();
      };
      $('#poseSliders').append(label, input);
    });
    controls();
  }
  function keyframe() {
    play(false);
    if (t !== 0 && t !== 1) {
      frames[side()] = angles();
      t = side();
    }
  }
  function seek(value) {
    play(false);
    t = value;
    direction = t === 1 ? -1 : 1;
    controls();
  }
  function open(reference, callback) {
    if (run) return;
    active = true;
    done = callback;
    frames = [Motor.names.map(() => 0), (reference || RewardModel.snapshot(body)).map(limit)];
    history = [];
    drag = null;
    handles = [];
    $('#poseUndo').disabled = true;
    $('#poseOptions').hidden = !!callback;
    $('#usePose').hidden = !callback;
    $('#bothFrames').checked = false;
    scoreLabels();
    $('#poseNote').textContent = 'Preview only. Your trained move stays unchanged.';
    $('#posePart').replaceChildren(...Motor.groups.map((name, i) => new Option(name, i)));
    seek(1);
    sliders(0);
    WorldMode.layout();
    scene.park.focus();
    $('#studio').scrollTop = 0;
    if (innerWidth <= 800) window.scrollTo(0, 0);
  }
  function close(commit = false, quiet = false) {
    const cb = done,
      chosen = angles();
    done = null;
    drag = null;
    active = false;
    play(false);
    WorldMode.layout();
    scene.park.focus();
    if (cb && !quiet) cb(commit ? chosen : null);
  }
  function use(points) {
    const pair = $('#bothFrames').checked;
    const rules = (pair ? frames : [angles()]).map((reference, i) => ({
      metric: 'pose',
      when: (pair ? i : side()) ? 'b' : 'a',
      op: 'near',
      target: 0,
      reference: reference.slice(),
      points,
    }));
    close();
    GoalEditor.fromPreview(rules);
  }
  function init() {
    $('#designPose').onclick = () => open();
    $('#exitPose').onclick = () => close();
    $('#usePose').onclick = () => close(true);
    $('#scorePositive').onclick = () => use(10);
    $('#scoreNegative').onclick = () => use(-10);
    $('#animatePose').onclick = () => play(!playing);
    $('#posePart').onchange = (e) => sliders(Number(e.target.value));
    $('#poseTime').oninput = (e) => seek(e.target.value / 100);
    all('[data-frame]').forEach((b) => (b.onclick = () => seek(Number(b.dataset.frame))));
    $('#neutralPose').onclick = () => {
      remember();
      keyframe();
      frames[side()].fill(0);
      controls();
    };
    $('#clonePose').onclick = () => {
      remember();
      keyframe();
      frames[1 - side()] = angles();
      controls();
    };
    $('#poseUndo').onclick = () => {
      const prior = history.pop();
      if (!prior) return;
      frames = prior.frames;
      seek(prior.t);
      $('#poseUndo').disabled = !history.length;
    };
    $('#bothFrames').onchange = scoreLabels;
  }
  function scoreLabels() {
    const both = $('#bothFrames').checked;
    $('#scorePositive').textContent = both ? 'Reward both' : 'Reward pose';
    $('#scoreNegative').textContent = both ? 'Penalize both' : 'Penalize pose';
  }
  function tick(dt) {
    if (playing) {
      t = Motor.clamp(t + (direction * dt * Number($('#poseSpeed').value)) / 1.28, 0, 1);
      if (t === 0 || t === 1) direction *= -1;
      controls();
    }
    return body.poseFrame(angles());
  }
  function paint(ctx, locate, width) {
    handles = [];
    ctx.save();
    for (const [name, indices] of markers) {
      const pt = locate(name);
      if (!pt) continue;
      const selected = Motor.groupOf(indices[0]) === part;
      handles.push({ name, indices, ...pt });
      ctx.fillStyle = selected ? '#68edf9' : '#12243cd9';
      ctx.strokeStyle = selected ? '#143e50' : '#dcffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, width < 520 ? 7 : 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = selected ? '#083b4c' : '#6ceafa';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  function down(x, y) {
    const hit = handles
      .map((h) => ({ ...h, d: Math.hypot(x - h.x, y - h.y) }))
      .sort((a, b) => a.d - b.d)[0];
    if (!hit || hit.d > 21) return false;
    remember();
    keyframe();
    drag = hit;
    sliders(Motor.groupOf(hit.indices[0]));
    return true;
  }
  // Solve a damped screen-space inverse-kinematics step on the actual
  // displayed skeleton. The projection also works after a camera orbit.
  function move(x, y, locate) {
    if (!drag) return;
    const a = frames[side()];
    const point = () => locate(drag.name, body.poseFrame(a));
    for (let it = 0; it < 4; it++) {
      const p = point(),
        dx = x - p.x,
        dy = y - p.y;
      if (Math.hypot(dx, dy) < 1) break;
      const columns = drag.indices.map((i) => {
        const old = a[i];
        a[i] += 0.015;
        const q = point();
        a[i] = old;
        return [(q.x - p.x) / 0.015, (q.y - p.y) / 0.015];
      });
      let xx = 64,
        yy = 64,
        xy = 0;
      for (const [u, v] of columns) {
        xx += u * u;
        yy += v * v;
        xy += u * v;
      }
      const det = xx * yy - xy * xy;
      drag.indices.forEach((i, j) => {
        const [u, v] = columns[j];
        const delta = (u * (yy * dx - xy * dy) + v * (xx * dy - xy * dx)) / det;
        a[i] = limit(a[i] + Motor.clamp(delta, -0.19, 0.19), i);
      });
    }
    controls();
  }
  return {
    init,
    open,
    close,
    paint,
    tick,
    down,
    move,
    up() {
      drag = null;
    },
    get active() {
      return active;
    },
  };
})();
