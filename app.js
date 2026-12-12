'use strict';

const $ = (selector) => document.querySelector(selector);
const all = (selector) => [...document.querySelectorAll(selector)];
const icons = {
  human: 'M9 5a3 3 0 1 0 6 0 3 3 0 1 0-6 0M4 21v-3c0-10 16-10 16 0v3z',
  brain:
    'M12 5c-1-5-7-3-6 1-3 0-4 4-2 6-4 3 0 7 2 6 0 5 6 5 6 1V5c1-5 7-3 6 1 3 0 4 4 2 6 4 3 0 7-2 6 0 5-6 5-6 1M6 6q0 3 2 3m10-3q0 3-2 3M6 18q0-3 2-3m10 3q0-3-2-3',
  neuron:
    'M8 12a4 4 0 1 0 8 0 4 4 0 1 0-8 0M9 9 5 5 2 6m3-1V2m10 7 4-4 3 1m-3-1V2M9 15l-4 4v3m0-3H2m13-4 4 4h3m-3 0v3M2 12h6m8 0h6',
  guide: 'M12 6Q8 3 2 5v15q6-2 10 1 4-3 10-1V5q-6-2-10 1v15',
  mute: 'M3 9h4l5-5v16l-5-5H3zM17 10l5 5m0-5-5 5',
  sound: 'M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8m3-11q6 7 0 14',
  full: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  fit: 'M3 8V4h5m8 0h5v4m0 8v4h-5m-8 0H3v-4M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  close: 'M6 6l12 12M6 18 18 6',
  info: 'M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0M12 11v5m0-9v.4',
  zap: 'M14 2 4 14h7l-1 8 10-12h-7z',
  wave: 'M1 12h5l3-9 5 18 3-9h6',
  pause: 'M8 6v12m8-12v12',
  play: 'M7 4v16l13-8z',
  reset: 'M3 11a9 9 0 1 1 2 7M3 5v6h6',
  down: 'M6 9l6 6 6-6',
  move: 'M13 4a2 2 0 1 0 4 0 2 2 0 1 0-4 0M4 12l3-4 5 1 4 4h5M12 9l-3 6 5 2 1 5M9 15l-3 5H2',
  eye: 'M2 12Q12-3 22 12 12 27 2 12ZM9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  ear: 'M5 9a7 7 0 1 1 12 5c-4 4-2 8-7 8-3 0-4-2-4-4M9 10c-1-6 8-6 6 0M9 10c5 0 4 6 0 5',
  touch:
    'M7 13V6a1.6 1.6 0 0 1 3.2 0v5-7a1.6 1.6 0 0 1 3.2 0v7-5a1.6 1.6 0 0 1 3.2 0v6-3a1.6 1.6 0 0 1 3.2 0v6c0 8-10 9-13 4l-4-6c-1-2 1-3 2.4-2z',
  speech: 'M2 12v1m4-5v9m4-14v18m4-15v12m4-10v8m4-5v2',
};

function icon(name) {
  return (
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' +
    (name === 'pause' ? 3.6 : 1.8) +
    '" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    icons[name] +
    '"/></svg>'
  );
}
all('[data-icon]').forEach((el) => (el.innerHTML = icon(el.dataset.icon)));

// The two illustrations share a 520-unit horizontal reference frame.
// Curves follow the direction of the signal, from receptor or cortex to target.
const pathways = [
  {
    name: 'Movement',
    region: 'Motor cortex',
    icon: 'move',
    color: '#ffbc57',
    points: [
      [219, 73],
      [186, 72],
    ],
    paths: [
      'M219 73 C199 132 302 125 321 221 S306 337 344 423 Q350 465 433 484',
      'M186 72 C187 154 274 162 283 255 L294 329',
    ],
    response: 'Hand moves',
    detail: 'A motor command travels down the spinal cord to muscles in the hand.',
  },
  {
    name: 'Vision',
    region: 'Visual cortex',
    icon: 'eye',
    color: '#bb96ff',
    points: [
      [417, 164],
      [413, 168],
    ],
    paths: [
      'M104 203 C190 207 202 147 270 146 S345 177 417 164',
      'M66 179 C153 200 191 146 255 157 S342 187 413 168',
    ],
    response: 'Light detected',
    detail: 'Signals from the retina relay through the thalamus to the visual cortex.',
  },
  {
    name: 'Hearing',
    region: 'Auditory cortex',
    icon: 'ear',
    color: '#45ebcf',
    points: [
      [264, 164],
      [215, 182],
    ],
    paths: ['M256 251 Q333 217 302 178 T264 164', 'M272 279 Q314 165 215 182'],
    response: 'Tone heard',
    detail: 'The inner ear converts vibration into nerve signals that reach the auditory cortex.',
  },
  {
    name: 'Touch',
    region: 'Somatosensory cortex',
    icon: 'touch',
    color: '#ff80ae',
    points: [
      [300, 66],
      [265, 60],
    ],
    paths: [
      'M432 486 Q351 467 341 420 C305 320 334 286 320 212 S247 102 300 66',
      'M294 329 C294 225 219 164 265 60',
    ],
    response: 'Touch sensed',
    detail: 'A signal from skin receptors travels up the spinal cord and reaches the sensory cortex.',
  },
  {
    name: 'Speech',
    region: 'Broca’s area',
    icon: 'speech',
    color: '#6bc6ff',
    points: [
      [159, 131],
      [111, 142],
    ],
    paths: [
      'M159 131 Q166 79 208 109 C264 168 331 163 302 225 S156 257 76 316',
      'M111 142 Q139 74 186 110 T280 256',
    ],
    response: 'Word spoken',
    detail: 'Speech planning areas work with the motor cortex to coordinate the tongue and lips.',
  },
];

const root = document.documentElement;
const plate = $('#plate');
const stage = $('.stage');
const trace = $('#wave');
const response = $('.response');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const rate = $('#rate');
const route = document.createElementNS('http://www.w3.org/2000/svg', 'path');
const axon = 'M174 172 C219 170 222 197 278 179 S337 145 384 166 Q419 184 442 172';
const inputs = ['M48 59 Q97 75 108 116 T174 172', 'M45 271 Q93 259 119 217 T174 172'];
const threshold = 60;
let view = 0;
let selected = 0;
let zoom = 1;
let elapsed = 0;
let pulse = 0;
let playing = true;
let firing = false;
let audio;
let width, height, routeLength;
const duration = 4;
const current = () => pathways[selected];
const net = () => Number($('#excite').value) - Number($('#inhibit').value);
const canFire = () => view !== 2 || net() >= threshold;
const accent = () => (view === 2 ? (canFire() ? '#54eaff' : '#ff88a7') : current().color);

pathways.forEach((path, index) => {
  const button = document.createElement('button');
  button.className = 'pathway';
  button.style.setProperty('--tone', path.color);
  button.innerHTML =
    '<i>' + icon(path.icon) + '</i><span>' + path.name + '<small>' + path.region + '</small></span>';
  button.onclick = () => activate(index);
  $('#pathways').append(button);

  const spot = document.createElement('button');
  spot.className = 'spot';
  spot.style.setProperty('--tone', path.color);
  spot.title = path.name + ' · ' + path.region;
  spot.setAttribute('aria-label', spot.title);
  spot.onclick = () => activate(index);
  $('#spots').append(spot);
});

function drawLayout() {
  const cells = view === 2;
  const aspect = view ? 2 / 3 : 1;
  width = stage.clientWidth;
  height = stage.clientHeight;
  const margin = width < 560 ? 54 : 48;
  const size = Math.min(width * 0.975, (height - margin) / aspect) * zoom;
  const scale = size / 520;
  plate.style.width = size + 'px';
  plate.style.height = size * aspect + 'px';
  // Keep the selected cortex visible as the plate magnifies.
  let offsetX = (width - size) / 2;
  let offsetY = (height - size * aspect) / 2;
  if (zoom > 1 && !cells) {
    const [x, y] = current().points[view];
    offsetX = Math.min(width - 30 - x * scale, Math.max(30 - x * scale, (width - size) / 2));
    offsetY = Math.max(65 - y * scale, offsetY);
  }
  plate.style.left = offsetX + size / 2 + 'px';
  plate.style.top = offsetY + (size * aspect) / 2 + 'px';
  for (const canvas of [$('#signals'), $('#cells'), trace]) {
    if (canvas.hidden) continue;
    const ratio = Math.min(devicePixelRatio, 2);
    canvas.width = Math.round(canvas.clientWidth * ratio);
    canvas.height = Math.round(canvas.clientHeight * ratio);
    const factor = canvas === trace ? ratio : ratio * scale;
    canvas.getContext('2d').setTransform(factor, 0, 0, factor, 0, 0);
  }
  $('#leader').toggleAttribute('hidden', cells);
  $('#tag').hidden = $('#spots').hidden = cells;
  $('#plus').disabled = zoom >= 1.6;
  $('#minus').disabled = zoom <= 0.8;
  if (cells) {
    drawNeuron();
  } else {
    all('.spot').forEach((spot, i) => {
      const [x, y] = pathways[i].points[view];
      spot.style.left = offsetX + x * scale + 'px';
      spot.style.top = offsetY + y * scale + 'px';
    });
    const [x, y] = current().points[view];
    moveLabel(offsetX + x * scale, offsetY + y * scale);
  }
  route.setAttribute('d', cells ? axon : current().paths[view]);
  routeLength = route.getTotalLength();
  render();
}

function moveLabel(x, y) {
  const tag = $('#tag');
  tag.textContent = current().region;
  const left = x < width / 2;
  const end = left ? 14 + tag.offsetWidth : width - 14 - tag.offsetWidth;
  const center = width < 560 ? height - 82 : Math.max(82, y - 46);
  tag.style.left = (left ? 14 : end) + 'px';
  tag.style.top = center - tag.offsetHeight / 2 + 'px';
  $('#leader polyline').setAttribute('points', [x, y, (end + x) / 2, center, end, center].join(' '));
  $('#leader circle').setAttribute('cx', end);
  $('#leader circle').setAttribute('cy', center);
}

function updateInputs() {
  all('input').forEach((input) => {
    const percent = ((input.value - input.min) / (input.max - input.min)) * 100;
    input.style.setProperty('--value', percent + '%');
    $('output[for="' + input.id + '"]').textContent = input.value + (input === rate ? ' Hz' : '');
  });
  root.style.setProperty('--accent', accent());
  $('#sum').textContent = canFire() ? 'Threshold reached' : 'Below threshold';
  $('#meterValue').textContent = net() + ' / ' + threshold;
  $('.meter span').style.width = Math.max(0, net()) + '%';
  if (firing) updateResponse();
  render();
}

function showView(id) {
  view = id;
  zoom = 1;
  const cells = id === 2;
  all('[data-view]').forEach((el, i) => el.setAttribute('aria-pressed', i === id));
  ['#human', '#brain', '#cells'].forEach((selector, i) => ($(selector).hidden = i !== id));
  $('#orientation').textContent = cells ? 'Single neuron' : 'Left hemisphere';
  $('h1').textContent = cells ? 'Synaptic inputs' : 'Neural pathways';
  $('.hint').textContent = cells
    ? 'Balance the inputs to reach threshold.'
    : 'Select a pathway to activate.';
  $('#pathways').hidden = cells;
  $('#inputs').hidden = $('#sum').hidden = !cells;
  stopSignal();
  markSelection();
}

function markSelection() {
  for (const selector of ['.spot', '.pathway']) {
    all(selector).forEach((el, i) => el.setAttribute('aria-pressed', i === selected));
  }
  root.style.setProperty('--accent', accent());
  drawLayout();
}

function updateResponse() {
  const path = current();
  const cells = view === 2;
  const blocked = !canFire();
  const arrived = pulse >= 1.25 || reduced.matches;
  $('#phase').textContent = cells ? 'Net input ' + net() : path.region;
  $('#outcome').textContent = blocked
    ? 'No spike'
    : !arrived
      ? 'Signal traveling…'
      : cells
        ? 'Action potential'
        : path.response;
  $('#detail').textContent = blocked
    ? 'Increase excitation or reduce inhibition to reach 60.'
    : cells
      ? 'The neuron sends a spike down its axon toward the next cell.'
      : path.detail;
  $('#state').textContent = blocked ? 'Below threshold' : cells ? 'Firing' : path.name;
  $('#effect').hidden = cells;
}

function activate(index) {
  selected = index;
  firing = true;
  pulse = 0;
  response.hidden = false;
  setPlaying(true);
  updateResponse();
  markSelection();
  if (stage.getBoundingClientRect().top < -100) {
    stage.scrollIntoView({ block: 'start' });
  }
  tone();
}

function stopSignal() {
  firing = false;
  response.hidden = true;
  $('#state').textContent = 'Resting';
}

function setPlaying(value) {
  playing = value;
  $('#play').innerHTML = icon(playing ? 'pause' : 'play');
  $('#play').setAttribute('aria-label', playing ? 'Pause' : 'Play');
  $('#live').textContent = playing ? 'Live' : 'Paused';
  $('.status').classList.toggle('paused', !playing);
}

function tone() {
  if (!audio || audio.state !== 'running' || !canFire()) return;
  const osc = audio.createOscillator();
  const volume = audio.createGain();
  osc.frequency.value = [330, 523, 440, 392, 494][selected];
  const now = audio.currentTime;
  volume.gain.setValueAtTime(0, now);
  volume.gain.linearRampToValueAtTime(0.05, now + 0.015);
  volume.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
  osc.connect(volume).connect(audio.destination);
  osc.start();
  osc.stop(now + 0.31);
}

// Layer narrow bright cores over broader translucent electric fields.
function glow(ctx, x, y, radius, color) {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, '#ffffff');
  gradient.addColorStop(0.12, color);
  gradient.addColorStop(0.4, color + '66');
  gradient.addColorStop(1, color + '00');
  ctx.fillStyle = gradient;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function fiber(ctx, path, color, size) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const [weight, tint] of [
    [6, color + '15'],
    [2, color + '55'],
    [1, color],
    [0.3, '#eaffff'],
  ]) {
    ctx.lineWidth = size * weight;
    ctx.strokeStyle = tint;
    ctx.stroke(path);
  }
}

function drawNeuron() {
  const ctx = $('#cells').getContext('2d');
  // Fixed seed keeps the branching pattern stable through zoom and resize.
  let seed = 811;
  function random() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  function branch(x, y, angle, size, depth) {
    const reach = size * (0.65 + random() * 0.55);
    const endX = x + Math.cos(angle) * reach;
    const endY = y + Math.sin(angle) * reach;
    const curve = new Path2D();
    curve.moveTo(x, y);
    curve.quadraticCurveTo(
      (x + endX) / 2 + random() * 13 - 6,
      (y + endY) / 2 + random() * 13 - 6,
      endX,
      endY,
    );
    fiber(ctx, curve, '#388dee', depth * depth * 0.18);
    if (depth > 1) {
      branch(endX, endY, angle + random() * 0.9, size * 0.8, depth - 1);
      branch(endX, endY, angle - random() * 0.9, size * 0.76, depth - 1);
    } else {
      glow(ctx, endX, endY, 2 + random() * 3, '#4dbaff');
    }
  }
  for (const [x, size] of [
    [174, 47],
    [442, 29],
  ]) {
    for (let i = 0; i < 13; i++) {
      const angle = 0.48 + i * 0.42;
      if (x > 400 && Math.abs(angle - Math.PI) < 0.55) continue;
      branch(x, 172, angle, size, 5);
    }
    glow(ctx, x, 172, size * 1.4, '#186bf6');
    glow(ctx, x, 172, size * 0.65, '#48dfff');
    ctx.beginPath();
    ctx.arc(x, 172, size * 0.22, 0, Math.PI * 2);
    ctx.fillStyle = '#0d387c';
    ctx.fill();
    glow(ctx, x - 3, 168, 6, '#7ccfff');
  }
  fiber(ctx, new Path2D(axon), '#3285ef', 3);
  const curve = route.cloneNode();
  curve.setAttribute('d', axon);
  for (let i = 45; i < 220; i += 29) {
    const segment = new Path2D();
    for (let j = i; j < i + 20; j++) {
      const { x, y } = curve.getPointAtLength(j);
      segment.lineTo(x, y);
    }
    fiber(ctx, segment, '#438ce5', 7);
  }
  inputs.forEach((input, i) => {
    const color = i ? '#ff88a7' : '#54eaff';
    const y = i ? 271 : 59;
    fiber(ctx, new Path2D(input), color, 1.8);
    glow(ctx, 47, y, 20, color);
    ctx.fillStyle = color;
    ctx.font = 'bold 13px Inter, sans-serif';
    ctx.fillText(i ? '− Inhibitory' : '+ Excitatory', 22, y + (i ? 26 : -20));
  });
  ctx.fillStyle = '#bad8fa';
  ctx.fillText('Axon', 290, 140);
}

function drawSignals() {
  const ctx = $('#signals').getContext('2d');
  ctx.clearRect(0, 0, 520, 520);
  const active = firing && canFire();
  const color = accent();
  const path = new Path2D(route.getAttribute('d'));
  if (view === 2 && firing) {
    inputs.forEach((input, index) => {
      const curve = route.cloneNode();
      curve.setAttribute('d', input);
      const strength = Number($(index ? '#inhibit' : '#excite').value);
      const progress = reduced.matches ? 0.5 : (pulse * 2) % 1;
      const point = curve.getPointAtLength(progress * curve.getTotalLength());
      if (strength) glow(ctx, point.x, point.y, 6 + strength * 0.18, index ? '#ff88a7' : '#54eaff');
    });
    glow(ctx, 174, 172, 32, color);
  }
  if (!active) return;
  fiber(ctx, path, color, 1.6);
  const end = route.getPointAtLength(routeLength);
  if (reduced.matches) {
    glow(ctx, end.x, end.y, 28, color);
    return;
  }
  const interval = 10 / Number(rate.value);
  const time = pulse - (view === 2 ? 0.5 : 0);
  const transit = view === 2 ? 0.75 : 1.25;
  for (let start = 0; start < duration - transit; start += interval) {
    const progress = (time - start) / transit;
    if (progress < 0 || progress > 1.2) continue;
    if (progress >= 1) {
      glow(ctx, end.x, end.y, 28 * (1.21 - progress) * 5, color);
      continue;
    }
    for (let j = 8; j >= 0; j--) {
      const position = routeLength * progress - j * 3;
      if (position < 0) break;
      const { x, y } = route.getPointAtLength(position);
      glow(ctx, x, y, j === 0 ? 17 : 9 - j, color);
    }
  }
}

function drawEffect() {
  const ctx = $('#effect').getContext('2d');
  ctx.clearRect(0, 0, 220, 180);
  ctx.save();
  ctx.translate(110, 90);
  const phase = reduced.matches ? 1 : Math.max(0, pulse - 1.25) * 5;
  const amount = (1 - Math.cos(phase)) * 0.5;
  ctx.strokeStyle = accent();
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  if (selected === 0 || selected === 3) {
    if (selected === 0) ctx.rotate(-0.5 * amount);
    ctx.scale(6, 6);
    ctx.translate(-12, -12);
    ctx.lineWidth = 1.2;
    ctx.stroke(new Path2D(icons.touch));
    if (selected === 3) {
      ctx.beginPath();
      ctx.arc(12, 3, 1 + amount * 4, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (selected === 1) {
    ctx.stroke(new Path2D('M-86 0 Q0 -94 86 0 Q0 94 -86 0Z'));
    glow(ctx, 0, 0, 25 + 22 * amount, accent());
  } else if (selected === 2) {
    ctx.translate(-40, 0);
    ctx.scale(6, 6);
    ctx.translate(-12, -12);
    ctx.lineWidth = 1.3;
    ctx.stroke(new Path2D(icons.ear));
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(19, 12, 4 + i * 3 + amount * 2, -0.65, 0.65);
      ctx.stroke();
    }
  } else {
    for (let i = -4; i <= 4; i++) {
      const h = 6 + Math.abs(Math.sin(i * 1.8 + phase)) * (68 - 11 * Math.abs(i));
      ctx.beginPath();
      ctx.moveTo(i * 19, -h);
      ctx.lineTo(i * 19, h);
      ctx.stroke();
    }
  }
  ctx.restore();
}

// Sample the same slowed-down train as the anatomy display, retaining its tail.
const samples = [];
function drawTrace() {
  const ctx = trace.getContext('2d');
  const w = trace.clientWidth;
  const h = trace.clientHeight;
  ctx.clearRect(0, 0, w, h);
  const firstTick = samples[0]?.tick ?? 0;
  const active = firing && canFire();
  const color = active ? accent() : '#50dcff';
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = ctx.shadowColor = color;
  ctx.shadowBlur = 5;
  ctx.beginPath();
  for (let x = 0; x < w; x++) {
    const t = elapsed - 4 * (1 - x / w);
    const sample = reduced.matches
      ? active
        ? rate.value
        : 0
      : samples[Math.round(t * 120) - firstTick]?.rate;
    const baseline =
      0.07 * Math.sin(26 * t) +
      0.035 * Math.sin(69 * t) +
      0.034 * Math.cos(44 * t) +
      0.023 * Math.sin(127 * t);
    const phase = ((t + 4) * ((sample || 0) / 10)) % 1;
    const spike = sample
      ? Math.exp(-(((phase - 0.34) / 0.065) ** 2)) - 0.32 * Math.exp(-(((phase - 0.47) / 0.1) ** 2))
      : 0;
    ctx.lineTo(x, h * (0.56 - 0.48 * (baseline + spike)));
  }
  ctx.stroke();
}

function render() {
  drawSignals();
  drawTrace();
  if (!response.hidden) {
    $('#progress').style.width = (reduced.matches ? 100 : (pulse / duration) * 100) + '%';
    if (view !== 2) drawEffect();
  }
}

let previous;
function frame(now) {
  const delta = Math.min(0.08, (now - (previous ?? now)) / 1000) * Number($('#speed').value);
  previous = now;
  if (playing && !$('#manual').open && (!reduced.matches || firing)) {
    const tick = Math.round(elapsed * 120);
    elapsed += delta;
    for (let i = tick + 1; i <= Math.round(elapsed * 120); i++) {
      samples.push({ tick: i, rate: firing && canFire() ? Number(rate.value) : 0 });
    }
    if (samples.length > 490) samples.splice(0, samples.length - 490);
    if (firing) {
      const traveling = pulse < 1.25;
      pulse += delta;
      if (traveling && pulse >= 1.25) {
        updateResponse();
        tone();
      }
      if (pulse >= duration) {
        stopSignal();
        drawSignals();
      }
    }
    if (!firing) {
      drawTrace();
    } else if (!reduced.matches) {
      render();
    }
  }
  requestAnimationFrame(frame);
}

function guide(about) {
  const item = current();
  const experiment =
    '<p><strong>Neurons</strong> adds up inputs in teaching units. Excitation raises the total and inhibition lowers it. At 60 or more, press Fire neurons to send spikes along the axon.</p>';
  $('#manual h2').textContent = about ? (view === 2 ? 'Firing threshold' : item.region) : 'Quick guide';
  $('article').innerHTML =
    (about
      ? view === 2
        ? experiment
        : '<p>' + item.detail + '</p>'
      : '<p>Select a colored point or pathway in <strong>Human</strong> or <strong>Brain</strong>. Follow the bright pulses to see the response.</p>' +
        experiment +
        '<p>Adjust the firing rate to change spike frequency. Playback speed changes how quickly time passes. Pause to inspect a signal.</p>' +
        '<p>Use <strong>1–5</strong> for pathways, <strong>F</strong> to fire, <strong>P</strong> to pause or resume, and <strong>R</strong> to reset.</p>') +
    '<p>Anatomy and timing are simplified for teaching. Each visible pulse represents a group of spikes. The activity trace is illustrative.</p>';
  $('#manual').showModal();
}

all('[data-view]').forEach((button) => (button.onclick = () => showView(Number(button.dataset.view))));
all('input').forEach((input) => (input.oninput = updateInputs));
$('#fire').onclick = () => activate(selected);
$('#close').onclick = () => (response.hidden = true);
$('#play').onclick = () => setPlaying(!playing);
$('#help').onclick = () => guide(false);
$('#info').onclick = () => guide(true);
$('#dismiss').onclick = () => $('#manual').close();
$('#reset').onclick = () => {
  elapsed = pulse = selected = 0;
  samples.length = 0;
  all('input').forEach((input) => (input.value = input.defaultValue));
  $('#speed').value = '1';
  setPlaying(true);
  showView(view);
  updateInputs();
};
for (const [selector, step] of [
  ['#plus', 0.2],
  ['#minus', -0.2],
  ['#fit', 0],
]) {
  $(selector).onclick = () => {
    zoom = step ? Math.round((zoom + step) * 10) / 10 : 1;
    drawLayout();
  };
}
$('#audio').hidden = !window.AudioContext;
$('#audio').onclick = async () => {
  audio ??= new AudioContext();
  const enable = $('#audio').getAttribute('aria-pressed') === 'false';
  if (enable) await audio.resume();
  else await audio.suspend();
  $('#audio').setAttribute('aria-pressed', enable);
  $('#audio').innerHTML = icon(enable ? 'sound' : 'mute');
  if (enable) tone();
};
$('#full').hidden = !document.fullscreenEnabled;
$('#full').onclick = () =>
  document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen();
document.onfullscreenchange = () =>
  $('#full').setAttribute('aria-pressed', Boolean(document.fullscreenElement));
document.addEventListener('keydown', (event) => {
  if (
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    event.repeat ||
    $('#manual').open ||
    event.target.matches('select')
  )
    return;
  if (event.key.toLowerCase() === 'p' || (event.key === ' ' && !event.target.matches('button'))) {
    event.preventDefault();
    $('#play').click();
  }
  if (event.key.toLowerCase() === 'f') $('#fire').click();
  if (event.key.toLowerCase() === 'r') $('#reset').click();
  if (view !== 2 && /^[1-5]$/.test(event.key)) activate(Number(event.key) - 1);
});
reduced.onchange = () => {
  if (firing) updateResponse();
  render();
};
showView(0);
updateInputs();
new ResizeObserver(drawLayout).observe(stage);
document.fonts.ready.then(drawLayout);
requestAnimationFrame(frame);
