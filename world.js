// Project the park onto the physical ground beneath the avatar. Upward
// rays look out to infinity, so the horizon stays level when orbiting.
async function daylight(renderer, world, floor) {
  const T = THREE;
  const photo = new Image();
  photo.src = 'meadow.webp';
  await photo.decode();
  const park = new T.CanvasTexture(photo);
  park.wrapS = 1000; // RepeatWrapping at the equirectangular seam
  park.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const sky = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      depthWrite: false,
      depthTest: false,
      uniforms: {
        park: { value: park },
        ground: { value: floor },
        heading: { value: 0.065 },
      },
      vertexShader: `
      varying vec3 direction;
      void main() {
        vec3 view = vec3(position.x/projectionMatrix[0][0],position.y/projectionMatrix[1][1],-1.);
        direction = view * mat3(viewMatrix);
        gl_Position = vec4(position.xy, 1., 1.);
      }`,
      fragmentShader: `
      varying vec3 direction;
      uniform sampler2D park;
      uniform float ground;
      uniform float heading;
      vec3 samplePark(vec3 d, float blur) {
        vec2 uv = vec2(atan(d.x,-d.z) * 0.15915494 + heading, .5 + asin(clamp(d.y,-1.,1.)) * .31830989);
        vec2 gradientX=dFdx(uv),gradientY=dFdy(uv);
        gradientX.x -= round(gradientX.x);
        gradientY.x -= round(gradientY.x);
        return textureGrad(park,uv,gradientX*exp2(blur),gradientY*exp2(blur)).rgb;
      }
      void main(){
        vec3 d = normalize(direction);
        vec3 point = cameraPosition + d * ((ground-cameraPosition.y)/min(-.01,d.y));
        // Mirror a patch of meadow so the ground stays detailed away from spawn.
        vec2 turf = 3. - abs(mod(point.xz + vec2(3.45, 1.1),12.)-6.);
        vec3 surface = normalize(vec3(turf.x, -1.85, turf.y));
        // Blend the two colors at the horizon. Interpolating directions
        // instead would stretch the treeline whenever the camera moves.
        vec3 distant = samplePark(d, 1.95);
        vec3 grass = samplePark(surface, 1.45*smoothstep(-.42,-.06,d.y));
        gl_FragColor=vec4(mix(distant, grass, smoothstep(.055,.22,-d.y)),1.);
      }`,
    }),
  );
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  world.add(sky);
  world.add(new T.HemisphereLight(0xe3efff, 0xffebca, 1.47));
  const sun = new T.DirectionalLight(0xffefd6, 2.25);
  sun.position.set(-4.2, 5.4, 4.1);
  sun.castShadow = true;
  renderer.shadowMap.enabled = true;
  const shadow = sun.shadow;
  shadow.mapSize.set(1024, 1024);
  Object.assign(shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 0.1, far: 15 });
  shadow.camera.updateProjectionMatrix();
  shadow.normalBias = 0.006;
  shadow.bias = -0.00022;
  shadow.radius = 2.5;
  world.add(sun, sun.target);
  const bounce = new T.DirectionalLight(0xfffcf0, 0.82);
  bounce.position.set(2.8, 3, -3);
  world.add(bounce);

  const catcher = new T.MeshPhongMaterial({ transparent: true, depthWrite: false });
  catcher.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <shadowmap_pars_fragment>',
        '#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>',
      )
      .replace(
        '#include <opaque_fragment>',
        'gl_FragColor=vec4(.012,.022,.037,.54*(1.-getShadowMask()));',
      );
  };
  const plane = new T.Mesh(new T.PlaneGeometry(200, 200), catcher);
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = floor;
  plane.receiveShadow = true;
  plane.renderOrder = -5;
  world.add(plane);
  return sun;
}

async function createWorld(canvas, overlay, select) {
  const T = THREE;
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  const world = new T.Scene(),
    brain = new T.Scene();
  const camera = new T.PerspectiveCamera(33, 1, 0.02, 350);
  const ctx = overlay.getContext('2d');
  const center = new T.Vector3(0, 0.843, 0.045);
  const floor = -0.822;
  const [solo, sun] = await Promise.all([loadRig('human.glb', true), daylight(renderer, world, floor)]);
  const { human, cortex, bones } = solo;
  let avatar = solo;
  const preview = camera.clone();
  let panel = 0;
  const sleeves = [];
  human.traverse((part) => {
    if (part.morphTargetDictionary?.LiftR !== undefined) sleeves.push(part);
  });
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
    part.visible = false;
    bones.head.attach(part);
  }
  world.add(human);
  brain.add(new T.HemisphereLight(0xc3dcff, 0x354572, 1.12));
  for (const [x, y, z, color, power] of [
    [3, 5, 4, 0xd1ecff, 1.92],
    [-4, 2, 0, 0x419dff, 1.54],
    [1, 2, -3, 0x35dfff, 3.5],
  ]) {
    const light = new T.DirectionalLight(color, power);
    light.position.set(x, y, z);
    brain.add(light);
  }
  const stamp = document.createElement('canvas');
  stamp.width = stamp.height = 128;
  const brush = stamp.getContext('2d');
  const fade = brush.createRadialGradient(64, 64, 0, 64, 64, 64);
  fade.addColorStop(0, '#231c13ce');
  fade.addColorStop(1, '#17190f00');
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
  const shade = shadow(1.05, 0.67);
  const feet = ['R', 'L'].map((side) => {
    const bone = bones['foot' + side];
    const probes = [-0.03, 0.07, 0.177].map((z) =>
      bone.worldToLocal(new T.Vector3(side === 'R' ? -0.19 : 0.19, floor, z)),
    );
    return { bone, probes, patch: shadow(0.25, 0.52) };
  });
  function pose(rig, values, root, dx = 0, dz = 0) {
    const { human, transforms, rotate } = rig;
    transforms.forEach(({ object, rest }) => object.quaternion.copy(rest));
    for (const [side, sign, a, b] of [
      ['R', -1, 0, 8],
      ['L', 1, 4, 11],
    ]) {
      const lift = values[a],
        reach = values[a + 1],
        bend = values[a + 2],
        grip = values[a + 3];
      // Cloth-only corrective shapes compensate for shoulder pinching.
      if (rig === solo)
        for (const sleeve of sleeves) {
          const key = sleeve.morphTargetDictionary['Lift' + side];
          sleeve.morphTargetInfluences[key] = Motor.clamp((lift - 0.28) * 2.0, 0, 1.25);
        }
      rotate('upperarm01' + side, 'x', -reach * 1.55);
      rotate('upperarm01' + side, 'z', sign * (-0.57 + 2.3 * lift));
      rotate('lowerarm01' + side, 'x', 0.47 - bend * 2.12);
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
    rotate('spine04', 'x', values[14] * 1.18);
    rotate('neck01', 'y', values[15] * 1.19);
    rotate('neck01', 'x', values[16] * 0.64);
    rotate('jaw', 'x', values[17] * 0.19);
    human.quaternion.set(root[4], root[5], root[6], root[3]);
    human.position
      .set(root[0] + dx, root[1], root[2] + dz)
      .sub(new T.Vector3(0, 0.1, 0).applyQuaternion(human.quaternion));
    human.updateMatrixWorld(true);
    if (rig !== avatar) return;
    shade.position.set(root[0], floor + 0.001, root[2]);
    for (const { bone, probes, patch } of feet) {
      patch.visible = avatar === solo;
      if (!patch.visible) continue;
      const points = probes.map((p) => p.clone().applyMatrix4(bone.matrixWorld));
      patch.position.x = points[1].x;
      patch.position.z = points[1].z;
      const low = Math.min(...points.map((p) => p.y));
      patch.material.opacity = Math.exp(-9 * Math.max(0, low - floor));
    }
  }

  // Spread actual units across sampled vertices of the MRI surface.
  const locations = [];
  function location(i, anchor) {
    if (!locations[i]) {
      const p = shell[(i * 2381 + 211) % shell.length].clone();
      p.lerp(center, 0.09);
      if (anchor !== undefined) p.lerp(locations[anchor], 0.79);
      locations[i] = p;
    }
    return locations[i];
  }
  const views = [
    [-0.31, 0.13, 1],
    [1.14, 0.27, 1],
    [0, 0.66, 1],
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
    panel = mode === 1 ? Math.round(width * (width < 570 ? 0.34 : 0.37)) : 0;
    camera.aspect = (width - panel) / height;
    preview.aspect = (panel || width) / height;
    preview.updateProjectionMatrix();
    canvas.parentElement.style.setProperty('--panelWidth', panel + 'px');
    camera.updateProjectionMatrix();
    dirty = true;
  }
  function frame(root) {
    if (!mode) return park.frame(root);
    const [yaw, pitch, zoom] = views[mode];
    const radius = Math.max(0.37, 0.397 / camera.aspect);
    const target = center;
    camera.position
      .set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
      .multiplyScalar(radius / zoom)
      .add(target);
    camera.lookAt(target);
    camera.updateMatrixWorld();
  }
  function project(point) {
    point.project(camera);
    return { x: panel + ((point.x + 1) * (width - panel)) / 2, y: ((1 - point.y) * height) / 2 };
  }
  function locate(name, state) {
    const bone = avatar.bones[name] || (name === 'spine03' && avatar.bones.spine04);
    if (!bone) return null;
    if (state) pose(avatar, state.values, state.root);
    const p = bone.getWorldPosition(new T.Vector3());
    if (name === 'head')
      p.add(new T.Vector3(0, 0.12, 0.09).applyQuaternion(bone.getWorldQuaternion(new T.Quaternion())));
    return project(p);
  }
  function graph(state) {
    nodes = [];
    links = [];
    const { skill, bank, phase, values, signals } = state;
    function node(label, level, color, anchor) {
      const p = location(nodes.length, anchor).clone();
      const n = { ...project(p), index: nodes.length, label, level, color, anchor };
      nodes.push(n);
      return n;
    }
    const motors = signals.target.map((x, i) => node('Target · ' + Motor.jointName(i), x, '#ffc071'));
    state.drives.forEach((drive, i) => {
      const joint = Motor.jointName(i);
      const inputs = ['Error', 'Braking', 'Load', 'Balance'].map((name, j) =>
        j === 3 && i !== 10 && i !== 13
          ? null
          : node(name + ' · ' + joint, drive.inputs[j], '#b598ff', i),
      );
      const actual = node('Angle · ' + joint, values[i], '#b598ff', i);
      links.push([motors[i], inputs[0], state.gains[i]], [actual, inputs[0], -state.gains[i]]);
      const output = node('Motor · ' + joint, drive.output, '#ffab52', i);
      drive.units.forEach((h, k) => {
        const neuron = node(
          'Unit ' + (k + 1) + ' · ' + joint,
          h,
          drive.silenced[k] ? '#eb6385' : '#6ff2ca',
          i,
        );
        neuron.control = { drive, i, k };
        inputs.forEach((input, j) => {
          if (input) links.push([input, neuron, state.network.hidden[k][j]]);
        });
        links.push([neuron, output, drive.weights[k]]);
      });
    });
    const timing = [node('Pose A', 1 - phase, '#55deff'), node('Pose B', phase, '#55deff')];
    let index = 0;
    for (const [name, weights] of bank) {
      const input = node(name, Number(name === skill), '#55deff');
      for (let k = 0; k < 2; k++) {
        const gate = node(name + ' · ' + (k ? 'B' : 'A'), signals.gates[index++], '#51bfff');
        links.push([input, gate, 1], [timing[k], gate, 1]);
        motors.forEach((m, j) => {
          const weight = weights[k * Motor.size + j];
          if (weight !== 0) links.push([gate, m, weight]);
        });
      }
    }
    const chosen = nodes[focus] || (selectedLink ? null : nodes[hover]);
    const control = nodes[focus]?.control;
    state.inspect(control);
    const edge =
      selectedLink && !chosen
        ? links.find(([a, b]) => a.index === selectedLink[0] && b.index === selectedLink[1])
        : null;
    const scale = Math.max(0.65, Math.min(1, (width - panel) / 550));
    ctx.lineCap = 'round';
    for (const [source, dest, w] of links) {
      const relevant = edge
        ? edge[0] === source && edge[1] === dest
        : !chosen || source === chosen || dest === chosen;
      const magnitude = Math.abs(w);
      const power = Math.abs(source.level * w);
      ctx.strokeStyle = w > 0 ? '#46e7ff' : '#ff82ad';
      ctx.lineWidth = scale * (0.32 + Math.min(2.4, magnitude) * (chosen || edge ? 2 : 1.25));
      ctx.globalAlpha = relevant
        ? Math.min(0.97, 0.09 + 0.1 * magnitude + 0.45 * power + (chosen || edge ? 0.52 : 0))
        : 0.022;
      ctx.beginPath();
      ctx.moveTo(source.x, source.y);
      ctx.lineTo(dest.x, dest.y);
      ctx.stroke();
      if (relevant && power > 0.08 && !state.reduced) {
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
      ctx.shadowBlur = n === chosen ? 10 : 0;
      ctx.beginPath();
      ctx.arc(
        n.x,
        n.y,
        scale * (n === chosen ? 7 : (n.control ? 2.2 : 3.8) + Math.abs(n.level) * 2),
        0,
        7,
      );
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(n.x, n.y, scale * (n.control ? 0.82 : 1.65), 0, 7);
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
        : nodes.length + ' nodes  ·  ' + links.length + ' connections  ·  Tap to inspect';
    }
  }
  let lastPose = [],
    lastRoot = [];
  function draw(state) {
    const moved =
      state.values.some((v, i) => v !== lastPose[i]) || state.root.some((v, i) => v !== lastRoot[i]);
    if (moved || dirty) {
      pose(avatar, state.values, state.root);
      lastRoot = state.root.slice();
      lastPose = state.values.slice();
      frame(state.root);
      if (!mode) renderer.render(world, camera);
      else {
        const root = state.root;
        const target = new T.Vector3(root[0], 0.02 + Math.min(0, root[1] + 0.24) * 0.72, root[2]);
        const distance = Math.max(4.38, 2.78 / preview.aspect);
        preview.position.set(-0.23, 0.11, 0.97).normalize().multiplyScalar(distance).add(target);
        preview.lookAt(target);
        renderer.setScissorTest(true);
        for (const [left, w, stage, cam] of [
          [0, panel, world, preview],
          [panel, width - panel, brain, camera],
        ]) {
          renderer.setViewport(left, 0, w, height);
          renderer.setScissor(left, 0, w, height);
          renderer.render(stage, cam);
        }
        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, width, height);
      }
    }
    ctx.clearRect(0, 0, width, height);
    if (!mode && PoseEditor.active) PoseEditor.paint(ctx, locate, width);
    if (mode) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(panel, 0, width - panel, height);
      ctx.clip();
      graph(state);
      ctx.restore();
    }
    dirty = false;
  }
  function pick(x, y) {
    let closest = -1,
      distance = 7;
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
    let distance = 4,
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
    if (mode === 2) {
      crowd.pick(x, y);
      return;
    }
    if (mode) {
      if (x < panel) {
        select('world');
        return;
      }
      focus = pick(x, y);
      selectedLink = focus < 0 ? pickLink(x, y) : null;
      const motor = nodes[focus]?.anchor ?? focus;
      if (motor >= 0 && motor < Motor.size) select(Motor.groupOf(motor));
      return;
    }
    const head = project(
      avatar.bones.head.getWorldPosition(new T.Vector3()).add(new T.Vector3(0, 0.12, 0)),
    );
    if (Math.hypot(head.x - x, head.y - y) < Math.max(22, height * 0.065)) return select('brain');
    const targets = [
      ['upperarm01R', 'lowerarm01R', 'wristR'],
      ['upperarm01L', 'lowerarm01L', 'wristL'],
      ['upperleg01R', 'lowerleg01R', 'footR'],
      ['upperleg01L', 'lowerleg01L', 'footL'],
      ['spine04', 'spine01', 'spine03', 'jaw', 'head'],
    ];
    let distance = Math.max(32, height * 0.11),
      group;
    targets.forEach((list, i) =>
      list.forEach((key) => {
        if (!avatar.bones[key]) return;
        const p = project(avatar.bones[key].getWorldPosition(new T.Vector3()));
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < distance) {
          distance = d;
          group = i;
        }
      }),
    );
    const centerBody = project(avatar.human.position.clone());
    if (
      group !== undefined ||
      Math.hypot(x - centerBody.x, y - centerBody.y) < Math.max(34, height * 0.13)
    ) {
      if (group !== undefined) select(group);
      select('brain');
    }
  }
  canvas.onkeydown = (event) => {
    if (!mode || !['ArrowLeft', 'ArrowRight', 'Escape'].includes(event.key)) return;
    event.preventDefault();
    if (mode === 2) {
      const step = event.key === 'ArrowRight' ? 1 : -1;
      const index =
        crowd.selected < 0
          ? step > 0
            ? 0
            : Evolution.size - 1
          : (crowd.selected + step + Evolution.size) % Evolution.size;
      crowd.focus(event.key === 'Escape' ? -1 : index);
      return;
    }
    selectedLink = null;
    hover = -1;
    if (event.key === 'Escape') {
      focus = -1;
      return;
    }
    const units = nodes.filter((n) => n.control);
    if (!units.length) return;
    const current = units.findIndex((n) => n.index === focus);
    const next =
      current < 0 ? 0 : (current + (event.key === 'ArrowLeft' ? -1 : 1) + units.length) % units.length;
    focus = units[next].index;
  };
  canvas.onpointerdown = (e) => {
    if (!mode) return park.down(e);
    if (!e.isPrimary) return;
    drag = { x: e.clientX, y: e.clientY, moved: false };
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (!mode) return park.move(e);
    if (!drag) {
      if (mode === 1) hover = e.offsetX < panel ? -1 : pick(e.offsetX, e.offsetY);
      return;
    }
    if (!canvas.hasPointerCapture(e.pointerId)) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    views[mode][0] -= dx * 0.009;
    views[mode][1] = Motor.clamp(views[mode][1] + dy * 0.009, mode === 1 ? -1.48 : 0.015, 1.48);
    drag = { x: e.clientX, y: e.clientY, moved: true };
    hover = -1;
    dirty = true;
  };
  canvas.onpointerup = (e) => {
    if (!mode) return park.up(e);
    if (drag && !drag.moved) click(e.offsetX, e.offsetY);
  };
  canvas.onlostpointercapture = canvas.onpointercancel = (e) => {
    if (!mode) park.up(e);
    drag = null;
  };
  canvas.onpointerleave = () => (hover = -1);
  wheelZoom(canvas, (factor) => {
    if (!mode) return park.zoom(factor);
    views[mode][2] = Motor.clamp(views[mode][2] * factor, 0.65, 2.6);
    dirty = true;
  });
  const park = createPark({
    world,
    camera,
    canvas,
    views,
    sun,
    floor,
    locate,
    click,
    dirty: () => {
      dirty = true;
    },
  });
  const crowd = createCrowd({
    world,
    camera,
    renderer,
    ctx,
    human,
    shadow,
    pose,
    project,
    floor,
    views,
  });
  new ResizeObserver(resize).observe(canvas);
  resize();
  return {
    draw,
    park,
    crowd,
    drawGroup(population, changed) {
      if (changed || dirty) crowd.draw(population, width, height);
      dirty = false;
    },
    get magnification() {
      return views[mode][2];
    },
    focusUnit(i, k) {
      focus = nodes.findIndex((n) => n.control?.i === i && n.control.k === k);
      hover = -1;
      selectedLink = null;
    },
    character(custom, color) {
      if (avatar !== solo && avatar !== custom) {
        world.remove(avatar.human);
        disposeAvatar(avatar.human);
      }
      avatar = custom || solo;
      if (custom) world.add(avatar.human);
      human.visible = avatar === solo && mode !== 2;
      human.traverse((p) => {
        if (p.isMesh && p.material.name === 'Weave') p.material.color.set(color);
      });
      avatar.human.visible = mode !== 2;
      locations.length = 0;
      nodes = [];
      links = [];
      dirty = true;
    },
    view(id) {
      const wasBrain = mode === 1;
      mode = id;
      park.show(id === 0);
      if (wasBrain !== (mode === 1)) resize();
      const group = mode === 2;
      avatar.human.visible = shade.visible = !group;
      for (const foot of feet) foot.patch.visible = !group && avatar === solo;
      crowd.setVisible(group);
      const extent = group ? 8 : 3;
      Object.assign(sun.shadow.camera, {
        left: -extent,
        right: extent,
        bottom: -extent,
        top: extent,
        far: group ? 23 : 15,
      });
      sun.shadow.camera.updateProjectionMatrix();
      document.querySelector('#silence').hidden = true;
      focus = hover = -1;
      selectedLink = null;
      dirty = true;
    },
    zoom(amount) {
      if (!mode) return amount ? park.zoom(1 + amount) : park.focus();
      if (amount) views[mode][2] = Motor.clamp(views[mode][2] + amount, 0.65, 2.6);
      else if (mode === 2) {
        crowd.focus(-1);
        views[2] = [0, 0.66, 1];
      } else views[mode] = mode ? [1.14, 0.27, 1] : [-0.31, 0.13, 1];
      dirty = true;
    },
  };
}
