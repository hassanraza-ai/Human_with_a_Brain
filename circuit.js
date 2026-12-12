// Coordinates use the same 520-unit plate as the atlas. Each button covers
// the cell body and dendrites, with an accessible label independent of canvas.
function createCircuit() {
  const positive = '#52e7ff';
  const negative = '#ff76a6';
  const cells = [
    [70, 61, 'Excitatory A', positive],
    [70, 173, 'Inhibitory', negative],
    [70, 285, 'Excitatory B', positive],
    [213, 173, 'Integrator', '#ffc66b'],
    [338, 80, 'Relay A', '#84abff'],
    [338, 266, 'Relay B', '#84abff'],
    [458, 173, 'Output', '#61efbc'],
  ].map(([x, y, name, color], id) => ({ x, y, name, color, id, last: -Infinity }));

  const links = [
    [0, 3, 'C151 53 116 138 213 173'],
    [1, 3, 'C131 193 157 155 213 173'],
    [2, 3, 'C139 286 140 203 213 173'],
    [3, 4, 'C273 176 249 68 338 80'],
    [3, 5, 'C273 170 249 278 338 266'],
    [4, 6, 'C404 69 386 159 458 173'],
    [5, 6, 'C403 264 398 189 458 173'],
  ].map(([from, to, curve]) => {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M' + cells[from].x + ' ' + cells[from].y + ' ' + curve);
    const length = path.getTotalLength();
    const points = Array.from({ length: 101 }, (_, i) => path.getPointAtLength((length * i) / 100));
    return { from, to, points, shape: new Path2D(path.getAttribute('d')) };
  });

  const network = $('#network');
  const auto = $('#auto');
  const packets = [];
  const travel = 0.38;
  const integrateTime = 1.15;
  let clock = 0,
    phase = 1,
    total = 0;
  let potential = 0,
    lastInput = -Infinity;
  let held = null,
    repeatAt = 0;
  let spikeTime = -Infinity;
  let response = 0;
  let lastStatus = '';

  // A deterministic dendritic tree keeps every neuron recognizable on resize.
  function arbor(ctx, cell) {
    let seed = (cell.id + 1) * 811;
    function random() {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    }
    const { x, y, color, id } = cell;
    function grow(x, y, angle, reach, depth) {
      const distance = reach * (0.74 + random() * 0.5);
      const dx = Math.cos(angle) * distance,
        dy = Math.sin(angle) * distance;
      const branch = new Path2D();
      branch.moveTo(x, y);
      branch.quadraticCurveTo(
        x + dx * 0.46 + random() * 6 - 3,
        y + dy * 0.46 + random() * 6 - 3,
        x + dx,
        y + dy,
      );
      fiber(ctx, branch, color, 0.12 * depth * depth);
      if (depth > 1) {
        grow(x + dx, y + dy, angle + random() * 0.83, reach * 0.81, depth - 1);
        grow(x + dx, y + dy, angle - 0.2 - random() * 0.74, reach * 0.74, depth - 1);
      } else glow(ctx, x + dx, y + dy, 1.6, color);
    }
    ctx.save();
    ctx.globalAlpha = 0.66;
    const radius = id === 3 ? 22 : 16;
    for (let i = 0; i < 11; i++) grow(x, y, i * 0.571 + random() * 0.38, radius, 4);
    ctx.restore();
    glow(ctx, x, y, 2.1 * radius, color);
    const body = ctx.createRadialGradient(x - 3, y - 3, 1, x, y, radius * 0.65);
    body.addColorStop(0, '#ffffff');
    body.addColorStop(0.38, color);
    body.addColorStop(0.63, '#183558');
    body.addColorStop(1, color);
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(x, y, radius * 0.62, 0, Math.PI * 2);
    ctx.fill();
  }

  function layout() {
    const ctx = $('#cells').getContext('2d');
    for (const { from, shape, points } of links) {
      const color = cells[from].color;
      fiber(ctx, shape, color, 1);
      for (let i = 23; i < 75; i += 17) {
        const sheath = new Path2D();
        for (const { x, y } of points.slice(i, i + 11)) sheath.lineTo(x, y);
        ctx.globalAlpha = 0.6;
        fiber(ctx, sheath, color, 2.7);
        ctx.globalAlpha = 1;
      }
    }
    cells.forEach((cell) => arbor(ctx, cell));
  }

  function status(message) {
    if (message === lastStatus) return;
    lastStatus = message;
    $('#sum').textContent = message;
  }

  function spike(id, manual = false) {
    const cell = cells[id];
    if (id >= 3 && clock - cell.last < 0.12 && !manual) return;
    cell.last = clock;
    if (id === 3) potential = 0;
    if (id === 6) {
      spikeTime = clock;
      $('#count').textContent = ++total;
      status('Output fired');
      tone();
    }
    for (const link of links) {
      if (link.from !== id) continue;
      // The two input neurons each provide half the configured excitation.
      let weight = threshold;
      if (id === 0 || id === 2) weight = Number($('#excite').value) / 2;
      if (id === 1) weight = -Number($('#inhibit').value);
      packets.push({ link, start: clock, weight, manual });
    }
  }

  function volley() {
    [0, 1, 2].forEach((id) => spike(id));
    phase = 0;
  }

  function receive(arrivals) {
    let input = 0;
    let received = false;
    for (const { link, weight } of arrivals) {
      if (link.to !== 3) {
        spike(link.to);
        continue;
      }
      received = true;
      input += weight;
    }
    if (!received) return;
    // A synchronized group is one experiment. Individual taps instead
    // integrate across a short time window so two weak inputs can add up.
    const grouped = arrivals.some((packet) => packet.link.to === 3 && !packet.manual);
    if (clock - lastInput > integrateTime) potential = 0;
    potential += input;
    lastInput = clock;
    $('#received').textContent = potential;
    if (potential >= threshold) {
      spike(3);
      potential = 0;
      status('Threshold reached');
    } else {
      if (grouped) potential = 0;
      status('Below threshold');
    }
  }

  function advance(dt, automatic = true) {
    clock += dt;
    const target = clock - spikeTime < 0.34 ? 1 : 0;
    response += (target - response) * (1 - Math.exp(-dt * (target ? 9 : 4)));
    if (held !== null && clock >= repeatAt) {
      spike(held, true);
      repeatAt = clock + 0.26;
    }
    if (automatic && auto.getAttribute('aria-checked') === 'true') {
      phase += (dt * Number(rate.value)) / 30;
      if (phase >= 1) volley();
    }
    let arrived = 0;
    while (arrived < packets.length && clock - packets[arrived].start >= travel) arrived++;
    if (arrived) receive(packets.splice(0, arrived));
    if (clock - lastInput > integrateTime) potential = 0;
    if (!packets.length && clock - spikeTime > 0.5 && clock - lastInput > integrateTime)
      status('Ready for input');
  }

  function draw(ctx) {
    for (const { start, link } of packets) {
      const i = Math.min(100, Math.round(((clock - start) * 100) / travel));
      const color = cells[link.from].color;
      if (reduced.matches) continue;
      for (let j = 6; j >= 0; j--) {
        const point = link.points[i - j * 2];
        if (point) glow(ctx, point.x, point.y, j === 0 ? 11 : 7 - j, color);
      }
    }
    for (const cell of cells) {
      const age = clock - cell.last;
      if (age < 0.34 && !reduced.matches) {
        const energy = 1 - age / 0.34;
        glow(ctx, cell.x, cell.y, 38 * energy + 5, cell.color);
        ctx.lineWidth = 1;
        ctx.strokeStyle = cell.color;
        ctx.globalAlpha = energy;
        ctx.beginPath();
        ctx.arc(cell.x, cell.y, 16 + (1 - energy) * 23, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
    if (potential) {
      ctx.strokeStyle = potential > 0 ? positive : negative;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(
        cells[3].x,
        cells[3].y,
        19,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * Math.min(1, Math.abs(potential) / threshold),
      );
      ctx.stroke();
    }
  }

  function stimulate(id) {
    setPlaying(true);
    spike(id, true);
    if (id !== 6) status(cells[id].name + ' stimulated');
    network.querySelectorAll('button').forEach((el, i) => el.classList.toggle('stimulated', i === id));
    repeatAt = clock + 0.34;
    render();
  }

  for (const cell of cells) {
    const button = document.createElement('button');
    button.className = 'neuron';
    button.style.left = (cell.x / 520) * 100 + '%';
    button.style.top = (cell.y / ((520 * 2) / 3)) * 100 + '%';
    button.style.setProperty('--cell', cell.color);
    button.dataset.id = cell.id;
    button.setAttribute('aria-label', 'Stimulate ' + cell.name);
    button.title = 'Stimulate ' + cell.name + ' (' + (cell.id + 1) + ')';
    const label = document.createElement('span');
    label.textContent = cell.name;
    button.append(label);
    button.onclick = (event) => {
      if (event.detail === 0) stimulate(cell.id);
    };
    network.append(button);
  }
  network.onpointerdown = (event) => {
    const button = event.target.closest('.neuron');
    if (!button || !event.isPrimary || event.button !== 0) return;
    network.setPointerCapture(event.pointerId);
    held = Number(button.dataset.id);
    stimulate(held);
  };
  network.onpointermove = (event) => {
    if (!network.hasPointerCapture(event.pointerId)) return;
    const button = document.elementFromPoint(event.clientX, event.clientY)?.closest('.neuron');
    const next = button ? Number(button.dataset.id) : null;
    if (next !== held && next !== null) stimulate(next);
    held = next;
  };
  network.onlostpointercapture = () => (held = null);
  window.addEventListener('blur', () => (held = null));

  function reset() {
    clock = phase = total = potential = 0;
    spikeTime = lastInput = -Infinity;
    response = 0;
    held = null;
    packets.length = 0;
    cells.forEach((cell) => (cell.last = -Infinity));
    $('#count').textContent = '0';
    $('#received').textContent = '—';
    network.querySelector('.stimulated')?.classList.remove('stimulated');
    status('Ready for input');
    if (auto.getAttribute('aria-checked') === 'true') volley();
  }
  auto.onclick = () => {
    auto.setAttribute('aria-checked', auto.getAttribute('aria-checked') !== 'true');
    reset();
    render();
  };
  function fire() {
    setPlaying(true);
    volley();
    render();
  }
  function traceValue() {
    const age = clock - spikeTime;
    return Math.exp(-(((age - 0.032) / 0.016) ** 2)) - 0.32 * Math.exp(-(((age - 0.078) / 0.021) ** 2));
  }
  function startResponse() {
    reset();
    if (!packets.length) volley();
  }
  return {
    layout,
    reset,
    advance,
    draw,
    stimulate,
    fire,
    traceValue,
    startResponse,
    outputFired: () => total > 0,
    responseStrength: () => response,
  };
}
