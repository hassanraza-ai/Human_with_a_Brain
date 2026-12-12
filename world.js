async function createWorld(canvas, overlay, select) {
  const T = THREE;
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  const { human, cortex, bones, transforms, rotate } = await loadRig('human.glb', true);
  const world = new T.Scene(),
    brain = new T.Scene();
  const camera = new T.PerspectiveCamera(33, 1, 0.02, 80);
  const ctx = overlay.getContext('2d');
  const center = new T.Vector3(0, 0.843, 0.045);
  const floor = -0.822;
  const shell = [];
  for (const part of cortex) {
    const copy = part.clone();
    copy.material = new T.MeshPhongMaterial({
      color: 0x246bba,
      specular: 0x60b9fe,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    brain.add(copy);
    const positions = copy.geometry.attributes.position;
    for (let i = 0; i < positions.count; i += 13)
      shell.push(new T.Vector3().fromBufferAttribute(positions, i));
    part.material = new T.MeshPhongMaterial({ color: 0x228adc, emissive: 0x0848ae });
    bones.head.attach(part);
  }
  world.add(human);
  for (const scene of [world, brain]) {
    scene.add(new T.HemisphereLight(0xc3dcff, 0x354572, 1.12));
    for (const [x, y, z, color, power] of [
      [3, 5, 4, 0xd1ecff, 1.92],
      [-4, 2, 0, 0x419dff, 1.54],
      [1, 2, -3, 0x35dfff, 3.5],
    ]) {
      const light = new T.DirectionalLight(color, power);
      light.position.set(x, y, z);
      scene.add(light);
    }
  }
  const plane = new T.Mesh(
    new T.PlaneGeometry(80, 80),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `varying vec2 p;
      void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 p;
      void main(){
        float d=length(p);
        vec2 grid=abs(fract(p*2.+.5)-.5)/fwidth(p*2.);
        float line=1.-min(1.,min(grid.x,grid.y));
        float arc=1.-smoothstep(.002,.007,abs(d-.73));
        vec3 c=mix(vec3(.035,.069,.122),vec3(.09,.18,.26),exp(-d*.58));
        c+=vec3(.052,.125,.18)*line+vec3(.065,.45,.51)*arc;
        gl_FragColor=vec4(c,1.-smoothstep(2.,9.,d));
      }`,
    }),
  );
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = floor;
  plane.renderOrder = -5;
  world.add(plane);
  const stamp = document.createElement('canvas');
  stamp.width = stamp.height = 128;
  const brush = stamp.getContext('2d');
  const fade = brush.createRadialGradient(64, 64, 0, 64, 64, 64);
  fade.addColorStop(0, '#01091df0');
  fade.addColorStop(1, '#01061800');
  brush.fillStyle = fade;
  brush.fillRect(0, 0, 128, 128);
  const texture = new T.CanvasTexture(stamp);
  function shadow(w, h) {
    const patch = new T.Mesh(
      new T.PlaneGeometry(w, h),
      new T.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }),
    );
    patch.rotation.x = -Math.PI / 2;
    patch.position.y = floor + 0.001;
    patch.renderOrder = -4;
    world.add(patch);
    return patch;
  }
  shadow(1.46, 0.74);
  const feet = ['R', 'L'].map((side) => {
    const bone = bones['foot' + side];
    const probes = [-0.03, 0.07, 0.177].map((z) =>
      bone.worldToLocal(new T.Vector3(side === 'R' ? -0.19 : 0.19, floor, z)),
    );
    return { bone, probes, patch: shadow(0.23, 0.49) };
  });
  function pose(values) {
    transforms.forEach(({ object, rest }) => object.quaternion.copy(rest));
    for (const [side, sign, a, b] of [
      ['R', -1, 0, 8],
      ['L', 1, 4, 11],
    ]) {
      const lift = values[a],
        reach = values[a + 1],
        bend = values[a + 2],
        grip = values[a + 3];
      rotate('upperarm01' + side, 'x', -reach * 1.55);
      rotate('upperarm01' + side, 'z', sign * (-0.57 + 2.3 * lift));
      rotate('lowerarm01' + side, 'z', sign * 0.59 * bend);
      rotate('lowerarm01' + side, 'x', 0.47 - bend * 2.12);
      rotate('wrist' + side, 'y', -sign * 0.3 * bend);
      for (let digit = 1; digit <= 5; digit++) {
        for (let joint = 1; joint <= 3; joint++) {
          const name = 'finger' + digit + '-' + joint + side;
          rotate(name, 'z', -sign * grip * (digit === 1 ? 0.24 : 0.85));
          rotate(name, 'y', -sign * grip * (digit === 1 ? 0.37 : 0.56));
        }
      }
      rotate('upperleg01' + side, 'x', -values[b] * 1.35);
      rotate('lowerleg01' + side, 'x', values[b + 1] * 2.06);
      rotate('foot' + side, 'x', -values[b + 2] * 0.76);
    }
    rotate('spine04', 'x', values[14] * 0.62);
    rotate('spine02', 'x', values[14] * 0.56);
    rotate('neck01', 'y', values[15] * 0.46);
    rotate('head', 'y', values[15] * 0.73);
    rotate('head', 'x', values[16] * 0.64);
    rotate('jaw', 'x', values[17] * 0.19);
    human.position.y = 0;
    human.updateMatrixWorld(true);
    let lowest = Infinity;
    for (const { bone, probes, patch } of feet) {
      const points = probes.map((p) => p.clone().applyMatrix4(bone.matrixWorld));
      patch.position.x = points[1].x;
      patch.position.z = points[1].z;
      patch.userData.low = Math.min(...points.map((p) => p.y));
      lowest = Math.min(lowest, patch.userData.low);
    }
    human.position.y = floor - lowest;
    for (const { patch } of feet) patch.material.opacity = Math.exp(-9 * (patch.userData.low - lowest));
    human.updateMatrixWorld(true);
  }

  // Spread actual units across sampled vertices of the MRI surface.
  const locations = [];
  function location(i) {
    if (!locations[i]) {
      const p = shell[(i * 2381 + 211) % shell.length].clone();
      p.lerp(center, 0.09);
      locations.push(p);
    }
    return locations[i];
  }
  const views = [
    [-0.31, 0.13, 1],
    [1.14, 0.27, 1],
  ];
  const readout = document.querySelector('#readout');
  let width,
    height,
    mode = 0,
    focus = -1,
    drag,
    hover = -1;
  let nodes = [],
    links = [],
    dirty = true,
    selectedLink;
  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    const ratio = Math.min(1.6, devicePixelRatio);
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    overlay.width = width * ratio;
    overlay.height = height * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    dirty = true;
  }
  function frame() {
    const [yaw, pitch, zoom] = views[mode];
    const radius = mode ? Math.max(0.37, 0.397 / camera.aspect) : Math.max(4.12, 2.76 / camera.aspect);
    const target = mode ? center : new T.Vector3(0, 0.018, 0);
    camera.position
      .set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
      .multiplyScalar(radius / zoom)
      .add(target);
    camera.lookAt(target);
    camera.updateMatrixWorld();
  }
  function project(point) {
    point.project(camera);
    return { x: ((point.x + 1) * width) / 2, y: ((1 - point.y) * height) / 2 };
  }
  function graph(state) {
    nodes = [];
    links = [];
    const { skill, bank, phase, values, signals } = state;
    function node(label, level, color) {
      const p = location(nodes.length).clone();
      if (!mode) p.applyMatrix4(cortex[0].matrixWorld);
      const n = { ...project(p), index: nodes.length, label, level, color };
      nodes.push(n);
      return n;
    }
    const motors = signals.target.map((x, i) => node(Motor.jointName(i), x, '#ffc071'));
    values.forEach((x, i) => {
      const sense = node('Feedback · ' + Motor.jointName(i), x, '#b598ff');
      links.push([sense, motors[i], -1]);
    });
    const timing = [node('Pose A', 1 - phase, '#55deff'), node('Pose B', phase, '#55deff')];
    let index = 0;
    for (const [name, weights] of bank) {
      const input = node(name, Number(name === skill), '#55deff');
      for (let k = 0; k < 2; k++) {
        const gate = node(name + ' · ' + (k ? 'B' : 'A'), signals.gates[index++], '#6ff2ca');
        links.push([input, gate, 1], [timing[k], gate, 1]);
        motors.forEach((m, j) => {
          const weight = weights[k * Motor.size + j];
          if (weight !== 0) links.push([gate, m, weight]);
        });
      }
    }
    const chosen = nodes[hover] || nodes[focus];
    const edge =
      selectedLink && !chosen
        ? links.find(([a, b]) => a.index === selectedLink[0] && b.index === selectedLink[1])
        : null;
    const scale = mode ? Math.min(1, width / 550) : 0.165;
    ctx.lineCap = 'round';
    for (const [source, dest, w] of links) {
      const relevant = edge
        ? edge[0] === source && edge[1] === dest
        : !chosen || source === chosen || dest === chosen;
      const magnitude = Math.abs(w);
      const power = Math.abs(source.level * w);
      ctx.strokeStyle = w > 0 ? '#46e7ff' : '#ff82ad';
      ctx.lineWidth = scale * (0.48 + magnitude * 1.95);
      ctx.globalAlpha = relevant
        ? Math.min(0.97, 0.15 + 0.12 * magnitude + 0.47 * power + (chosen ? 0.44 : 0))
        : 0.04;
      ctx.beginPath();
      ctx.moveTo(source.x, source.y);
      ctx.lineTo(dest.x, dest.y);
      ctx.stroke();
      if (mode && relevant && power > 0.05) {
        const t = (state.time * 0.85 + source.index * 0.16) % 1;
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(source.x + (dest.x - source.x) * t, source.y + (dest.y - source.y) * t, 2 * scale, 0, 7);
        ctx.fill();
      }
    }
    for (const n of nodes) {
      ctx.globalAlpha = chosen && n !== chosen ? 0.52 : 1;
      ctx.fillStyle = n.color;
      ctx.shadowColor = n.color;
      ctx.shadowBlur = mode ? 11 : 2;
      ctx.beginPath();
      ctx.arc(n.x, n.y, scale * (n === chosen ? 9 : 4.3 + Math.abs(n.level) * 3), 0, 7);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(n.x, n.y, scale * 1.9, 0, 7);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (mode) {
      if (edge) {
        readout.textContent = edge[0].label + ' → ' + edge[1].label + ' · Weight ' + edge[2].toFixed(3);
        return;
      }
      const peak = links
        .filter(([a, b]) => !chosen || chosen === a || chosen === b)
        .sort((a, b) => Math.abs(b[2]) - Math.abs(a[2]))[0];
      readout.textContent = chosen
        ? chosen.label +
          '  ·  ' +
          chosen.level.toFixed(2) +
          (peak ? '  ·  Strongest weight ' + peak[2].toFixed(2) : '')
        : nodes.length + ' neurons  ·  ' + links.length + ' connections  ·  Tap to inspect';
    }
  }
  let lastPose = [];
  function draw(state) {
    if (dirty) frame();
    if (!mode && state.values.some((v, i) => v !== lastPose[i])) {
      pose(state.values);
      lastPose = state.values.slice();
      dirty = true;
    }
    if (dirty) renderer.render(mode ? brain : world, camera);
    ctx.clearRect(0, 0, width, height);
    graph(state);
    dirty = false;
  }
  function pick(x, y) {
    let closest = -1,
      distance = 18;
    for (const n of nodes) {
      const d = Math.hypot(n.x - x, n.y - y);
      if (d < distance) {
        distance = d;
        closest = n.index;
      }
    }
    return closest;
  }
  function pickLink(x, y) {
    let distance = 8,
      pair;
    for (const [a, b] of links) {
      const dx = b.x - a.x,
        dy = b.y - a.y;
      const t = Motor.clamp(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy), 0, 1);
      const d = Math.hypot(x - a.x - dx * t, y - a.y - dy * t);
      if (d < distance) {
        distance = d;
        pair = [a.index, b.index];
      }
    }
    return pair;
  }
  function click(x, y) {
    if (mode) {
      focus = pick(x, y);
      selectedLink = focus < 0 ? pickLink(x, y) : null;
      if (focus >= 0 && focus < Motor.size) select(Motor.groupOf(focus));
      return;
    }
    const head = project(center.clone().applyMatrix4(cortex[0].matrixWorld));
    if (Math.hypot(head.x - x, head.y - y) < Math.max(22, height * 0.065)) return select('brain');
    const targets = [
      ['upperarm01R', 'lowerarm01R', 'wristR'],
      ['upperarm01L', 'lowerarm01L', 'wristL'],
      ['upperleg01R', 'lowerleg01R', 'footR'],
      ['upperleg01L', 'lowerleg01L', 'footL'],
      ['spine01', 'spine03', 'jaw'],
    ];
    let distance = Math.max(32, height * 0.11),
      group;
    targets.forEach((list, i) =>
      list.forEach((key) => {
        const p = project(bones[key].getWorldPosition(new T.Vector3()));
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < distance) {
          distance = d;
          group = i;
        }
      }),
    );
    if (group !== undefined) select(group);
  }
  canvas.onpointerdown = (e) => {
    if (!e.isPrimary) return;
    drag = { x: e.clientX, y: e.clientY, moved: false };
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (!drag) {
      if (mode) hover = pick(e.offsetX, e.offsetY);
      return;
    }
    if (!canvas.hasPointerCapture(e.pointerId)) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    views[mode][0] -= dx * 0.009;
    views[mode][1] = Motor.clamp(views[mode][1] + dy * 0.009, mode ? -1.48 : 0.015, 1.48);
    drag = { x: e.clientX, y: e.clientY, moved: true };
    hover = -1;
    dirty = true;
  };
  canvas.onpointerup = (e) => {
    if (drag && !drag.moved) click(e.offsetX, e.offsetY);
  };
  canvas.onlostpointercapture = () => (drag = null);
  canvas.onpointerleave = () => (hover = -1);
  new ResizeObserver(resize).observe(canvas);
  resize();
  return {
    draw,
    view(id) {
      mode = id;
      focus = hover = -1;
      selectedLink = null;
      dirty = true;
    },
    zoom(amount) {
      if (amount) views[mode][2] = Motor.clamp(views[mode][2] + amount, 0.65, 2.6);
      else views[mode] = mode ? [1.14, 0.27, 1] : [-0.31, 0.13, 1];
      dirty = true;
    },
  };
}
