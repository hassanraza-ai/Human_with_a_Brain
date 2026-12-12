// Blender exported Y-up. Attach neural paths to the same joints as the skinned mesh.
async function loadModel() {
  const T = THREE;
  const canvas = $('#anatomy');
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  const { scene: human } = await new T.GLTFLoader().loadAsync('synapse.glb');
  const scenes = [new T.Scene(), new T.Scene()];
  const cameras = scenes.map(() => new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 8));
  const brain = new T.Group();
  const center = new T.Vector3(0, 0.843, 0.045);
  const regionCenters = [
    [0.038, 0.889, 0.059],
    [0.027, 0.842, -0.024],
    [0.059, 0.83, 0.064],
    [0.047, 0.885, 0.026],
    [0.051, 0.85, 0.096],
  ].map((p) => new T.Vector3(...p));
  const transforms = [];
  const bones = {};
  const cortex = [];
  const actors = [human, brain];
  human.updateMatrixWorld(true);
  human.traverse((object) => {
    if (object.isBone) {
      bones[object.name] = object;
      transforms.push({
        object,
        rest: object.quaternion.clone(),
        inverse: object.getWorldQuaternion(new T.Quaternion()).invert(),
      });
    }
    if (!object.isMesh) return;
    object.frustumCulled = false;
    const type = object.material.name;
    if (type === 'Cortex') {
      const geometry = object.geometry;
      const position = geometry.attributes.position;
      const colors = [];
      for (let i = 0; i < position.count; i++) {
        const point = new T.Vector3().fromBufferAttribute(position, i);
        point.x = Math.abs(point.x);
        const color = new T.Color('#2955af');
        const region = nearest(point);
        const distance = point.distanceTo(regionCenters[region]);
        color.lerp(
          new T.Color(['#ffa12f', '#ac6bff', '#14db9e', '#ff4681', '#19cfff'][region]),
          Math.min(1, Math.max(0, (0.031 - distance) * 85)),
        );
        colors.push(color.r, color.g, color.b);
      }
      geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
      object.material = new T.MeshPhongMaterial({
        vertexColors: true,
        specular: 0x5578ab,
        shininess: 22,
        emissive: 0x07112a,
      });
      cortex.push(object);
      brain.add(object.clone());
      return;
    }
    if (type === 'Suit' || type === 'Ceramic') {
      const mat = new T.MeshPhongMaterial({
        color: 0x5687b7,
        specular: 0x457ca6,
        shininess: 30,
        transparent: true,
      });
      mat.onBeforeCompile = (shader) => {
        shader.vertexShader =
          'varying vec3 rest;\n' +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\nrest=position;',
          );
        shader.fragmentShader =
          'varying vec3 rest;\n' +
          shader.fragmentShader.replace(
            '#include <opaque_fragment>',
            `
        float edge=pow(1.0-max(0.0,dot(normalize(vViewPosition),normal)),2.3);
        float fabric=1.0-smoothstep(.632,.635,rest.y);
        fabric*=1.0-smoothstep(.205,.225,rest.z)*smoothstep(.435,.475,abs(rest.x));
        outgoingLight=mix(outgoingLight,outgoingLight*vec3(.115,.24,.46),fabric);
        outgoingLight+=vec3(.04,.48,1.)*edge;
        float collar=1.-smoothstep(.001,.002,abs(rest.y-.626));
        outgoingLight+=vec3(.04,.6,.78)*collar;

        float skull=smoothstep(.799,.84,rest.y);
        diffuseColor.a=mix(1.,.13+.62*edge,skull);
        if(fabric>.55){
          float stripe=fract(155.*rest.y);
          outgoingLight*=.88+.12*smoothstep(.0,.27,stripe);
          float seam=abs(rest.y-.472-.37*abs(rest.x));
          if(rest.z>.036 && abs(rest.x)<.19) outgoingLight+=vec3(.02,.45,.67)*(1.-smoothstep(.0004,.002,seam));
          diffuseColor.a*=smoothstep(.16,.245,rest.y);
        }
        #include <opaque_fragment>`,
          );
      };
      object.material = mat;
    } else if (type === 'Iris') object.material = new T.MeshBasicMaterial({ color: 0x39eaff });
  });
  function nearest(point) {
    let region = 0;
    regionCenters.forEach((p, i) => {
      if (point.distanceToSquared(p) < point.distanceToSquared(regionCenters[region])) region = i;
    });
    return region;
  }
  // Snap each light to the closest actual surface sample on its hemisphere.
  const anchors = cortex.map((part) => {
    const pos = part.geometry.attributes.position;
    const sign = part.name === 'CortexL' ? 1 : -1;
    return regionCenters.map((target) => {
      const goal = target.clone();
      goal.x *= sign;
      const closest = new T.Vector3();
      const test = new T.Vector3();
      for (let i = 0; i < pos.count; i++) {
        test.fromBufferAttribute(pos, i);
        if (test.distanceToSquared(goal) < closest.distanceToSquared(goal)) closest.copy(test);
      }
      return closest;
    });
  });
  for (const part of cortex) bones.head.attach(part);
  scenes.forEach((scene, i) => {
    scene.add(actors[i]);
    scene.add(new T.HemisphereLight(0xb3daff, 0x263968, 1.28));
    for (const [x, y, z, color, strength] of [
      [3, 5, 4, 0xd1ecff, 2.3],
      [-4, 2, 0, 0x419dff, 2],
      [2, 3, -4, 0x35dfff, 3.3],
    ]) {
      const light = new T.DirectionalLight(color, strength);
      light.position.set(x, y, z);
      scene.add(light);
    }
  });
  const mouth = new T.Mesh(
    new T.SphereGeometry(1, 24, 12),
    new T.MeshBasicMaterial({ color: 0x061326 }),
  );
  mouth.position.set(0, 0.728, 0.128);
  mouth.scale.set(0.024, 0.019, 0.015);
  bones.head.attach(mouth);
  const axes = { x: new T.Vector3(1, 0, 0), y: new T.Vector3(0, 1, 0), z: new T.Vector3(0, 0, 1) };
  const byName = Object.fromEntries(transforms.map((t) => [t.object.name, t]));
  function rotate(name, axis, angle) {
    const { object, inverse } = byName[name];
    const direction = axes[axis].clone().applyQuaternion(inverse);
    object.quaternion.multiply(new T.Quaternion().setFromAxisAngle(direction, angle));
  }

  const glowMap = document.createElement('canvas');
  glowMap.width = glowMap.height = 64;
  glow(glowMap.getContext('2d'), 32, 32, 32, '#ffffff');
  const texture = new T.CanvasTexture(glowMap);
  function spark(scene, size) {
    const sprite = new T.Sprite(
      new T.SpriteMaterial({
        map: texture,
        depthTest: false,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    );
    sprite.scale.setScalar(size);
    sprite.renderOrder = 6;
    scene.add(sprite);
    return sprite;
  }
  const beams = ['R', 'L'].map((side) => {
    const line = new T.Line(
      new T.BufferGeometry(),
      new T.LineBasicMaterial({ depthTest: false, depthWrite: false, transparent: true, opacity: 0.82 }),
    );
    line.frustumCulled = false;
    line.renderOrder = 5;
    scenes[0].add(line);
    const pulses = Array.from({ length: 12 }, () => spark(scenes[0], 0.04));
    return { side, line, pulses };
  });
  const corticalLights = [spark(scenes[1], 0.029), spark(scenes[1], 0.029)];
  function point(name) {
    return bones[name].getWorldPosition(new T.Vector3());
  }
  function path(side) {
    const sign = side === 'R' ? -1 : 1;
    const source = anchors.find((points) => Math.sign(points[0].x) === -sign)[selected].clone();
    source.applyMatrix4(cortex[0].matrixWorld);
    const stem = point('head');
    const neck = point('neck01');
    if (selected === 1) return [point('eye' + side), stem, source];
    if (selected === 2) return [stem.clone().add(new T.Vector3(sign * 0.08, 0.023, 0)), stem, source];
    if (selected === 4) return [source, stem, point('jaw'), point('oris05')];
    const nodes = [
      source,
      stem,
      neck,
      point('upperarm01' + side),
      point('lowerarm01' + side),
      point('wrist' + side),
      point('finger3-3' + side),
    ];
    return selected === 3 ? nodes.reverse() : nodes;
  }
  function signals(time, drive) {
    const color = current().color;
    for (const { side, line, pulses } of beams) {
      line.visible = canFire() && (selected === 1 || (selected === 4 ? side === 'R' : activeSide(side)));
      if (!line.visible) {
        pulses.forEach((s) => (s.visible = false));
        continue;
      }
      const curve = new T.CatmullRomCurve3(path(side));
      line.material.color.set(color);
      line.geometry.setFromPoints(curve.getPoints(64));
      const count = Math.max(1, Math.ceil(Number(rate.value) / 10));
      pulses.forEach((s, i) => {
        s.visible = line.visible && i < count;
        if (!s.visible) return;
        s.position.copy(curve.getPoint((time * 0.8 + i / count) % 1));
        s.material.color.set(color);
        s.material.opacity = 0.67 + drive * 0.33;
      });
    }
    corticalLights.forEach((s, i) => {
      s.position.copy(anchors[i][selected]);
      s.material.depthTest = true;
      s.material.color.set(color);
      s.material.opacity = 0.62 + 0.24 * Math.sin(time * 6) + drive * 0.25;
    });
  }
  const activeSide = (side) => $('#side').value === 'both' || $('#side').value === side;
  const value = (name) => Number($('#' + name).value) / 100;
  function pose(time, drive) {
    transforms.forEach(({ object, rest }) => object.quaternion.copy(rest));
    const move = selected === 0 ? drive : 0;
    const reflex = selected === 3 ? drive : 0;
    const direction = $('#side').value === 'L' ? 1 : -1;
    const look = selected === 1 ? drive * Math.sin(time * 4) : 0;
    const turn = Math.max(
      -1,
      Math.min(1, value('turn') * 0.93 + (selected === 2 ? direction * drive * 0.94 : 0)),
    );
    rotate('spine02', 'x', 0.014 * Math.sin(time * 2.3));
    rotate('neck01', 'y', turn * 0.4);
    rotate('head', 'y', turn * 0.6 + look * 0.36);
    rotate('head', 'x', -0.33 * value('vertical') + 0.07 * reflex);
    rotate(
      'jaw',
      'x',
      0.19 *
        Math.max(
          value('jaw'),
          selected === 4 ? drive * (0.12 + 0.88 * Math.abs(Math.sin(time * 10))) : 0,
        ),
    );
    for (const [side, sign] of [
      ['R', -1],
      ['L', 1],
    ]) {
      const target = activeSide(side);
      const lift = target ? Math.max(value('lift'), move) : 0;
      const bend = target ? Math.max(value('bend'), reflex, move * 0.75) : 0;
      const grip = target ? Math.max(value('grip'), reflex, move * (0.5 + 0.5 * Math.cos(time * 6))) : 0;
      rotate('eye' + side, 'y', 0.53 * value('horizontal') + look * 0.43);
      rotate('eye' + side, 'x', -0.35 * value('vertical'));
      rotate('upperarm01' + side, 'z', sign * (-0.55 + 0.73 * lift));
      rotate('upperarm01' + side, 'x', -0.23 - lift * 0.57);
      rotate('lowerarm01' + side, 'z', sign * 0.74 * bend);
      rotate('lowerarm01' + side, 'x', -0.46 - bend * 1.44);
      rotate('wrist' + side, 'y', -sign * 0.25 * bend);
      for (let digit = 1; digit <= 5; digit++) {
        for (let joint = 1; joint <= 3; joint++) {
          const finger = 'finger' + digit + '-' + joint + side;
          rotate(finger, 'z', -sign * grip * (digit === 1 ? 0.24 : 0.85));
          rotate(finger, 'y', -sign * grip * (digit === 1 ? 0.37 : 0.56));
        }
      }
    }
    human.updateMatrixWorld(true);
  }
  const rotations = [
    [-0.18, 0.08],
    [1.15, 0.29],
  ];
  const ray = new T.Raycaster();
  const pointer = new T.Vector2();
  let drag;
  let inset;
  function reset() {
    rotations[0] = [-0.18, 0.08];
    rotations[1] = [1.15, 0.29];
  }
  let previewAtRest = false;
  function resize() {
    previewAtRest = false;
    const { clientWidth: w, clientHeight: h } = canvas;
    renderer.setPixelRatio(Math.min(1.6, devicePixelRatio));
    renderer.setSize(w, h, false);
    inset = Math.min(w * 0.27, h * 0.32);
  }
  renderer.autoClear = false;
  function draw(time, drive) {
    if (canvas.hidden) return;
    // Keep the last frame while waiting for the next output spike. This leaves
    // the main thread free for rapid, time-sensitive taps on the input cells.
    const resting = view === 2 && drive < 0.01;
    if (resting && previewAtRest) return;
    previewAtRest = resting;
    pose(time, drive);
    if (view === 2) {
      for (const beam of beams) {
        beam.line.visible = false;
        beam.pulses.forEach((s) => (s.visible = false));
      }
    } else signals(time, drive);
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    renderer.clear();
    for (const id of view === 2 ? [0] : [view, 1 - view]) {
      const main = id === view || view === 2;
      const camera = cameras[id];
      const width = main ? w : inset;
      const height = main ? h : inset;
      const size =
        id === 0 ? Math.max(0.87, (1.21 * height) / width) : Math.max(0.18, (0.21 * height) / width);
      const focus = id === 0 ? new T.Vector3(0, 0.546, 0.04) : center.clone();
      if (id === 0 && main && zoom > 1 && ![1, 2, 4].includes(selected))
        focus.y += 0.22 * Math.min(1, (zoom - 1) / 1.2);
      if (id === 0 && main && (selected === 1 || selected === 4 || selected === 2)) focus.y += 0.242;
      let magnification = main && view !== 2 ? zoom : 1;
      if (id === 0 && main && [1, 2, 4].includes(selected)) magnification *= 2.25;
      const half = size / (2 * magnification);
      camera.top = half;
      camera.bottom = -half;
      camera.right = (half * width) / height;
      camera.left = -camera.right;
      if (main && view !== 2) {
        const shift = Math.min(0.12 * half, 0.13 * camera.right);
        camera.left -= shift;
        camera.right -= shift;
      }
      const [yaw, pitch] = view === 2 ? [-0.18, 0.08] : rotations[id];
      camera.position
        .set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
        .multiplyScalar(2)
        .add(focus);
      camera.lookAt(focus);
      camera.updateProjectionMatrix();
      renderer.setViewport(main ? 0 : 12, main ? 0 : h - inset - 48, width, height);
      renderer.clearDepth();
      renderer.render(scenes[id], camera);
    }
  }
  function coords(event) {
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left,
      y = event.clientY - rect.top;
    const small = x >= 12 && x < inset + 12 && y >= 48 && y < inset + 48;
    pointer.x = 2 * (small ? (x - 12) / inset : x / rect.width) - 1;
    pointer.y = 1 - 2 * (small ? (y - 48) / inset : y / rect.height);
    return small ? 1 - view : view;
  }
  canvas.onpointerdown = (e) => {
    if (view === 2) return;
    if (!e.isPrimary) return;
    canvas.setPointerCapture(e.pointerId);
    drag = { id: coords(e), x: e.clientX, y: e.clientY, moved: false };
  };
  canvas.onpointermove = (e) => {
    if (!drag || !canvas.hasPointerCapture(e.pointerId)) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    const rotation = rotations[drag.id];
    rotation[0] -= dx * 0.009;
    rotation[1] = Math.max(-1.48, Math.min(1.48, rotation[1] + dy * 0.009));
    drag = { ...drag, x: e.clientX, y: e.clientY, moved: true };
    render();
  };
  canvas.onpointerup = (e) => {
    if (view === 2) return;
    if (!drag || drag.moved) return;
    const id = coords(e);
    ray.setFromCamera(pointer, cameras[id]);
    const hit = ray.intersectObjects(id ? brain.children : cortex, false)[0];
    if (hit) {
      const p = hit.object.worldToLocal(hit.point);
      p.x = Math.abs(p.x);
      activate(nearest(p));
    } else if (id === 0) {
      const body = ray.intersectObject(human, true).find((hit) => hit.object.isSkinnedMesh);
      if (!body) return;
      if (body.point.y < 0.66) {
        $('#side').value = body.point.x > 0 ? 'L' : 'R';
        activate(3);
      } else activate(body.point.y > 0.774 ? 1 : 4);
    }
  };
  canvas.onlostpointercapture = () => (drag = null);
  $('#side').onchange = render;
  resize();
  return { draw, resize, reset };
}
