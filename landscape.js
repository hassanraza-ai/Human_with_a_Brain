// All geometry is in metres. The level part of the valley covers even a
// fully expanded park. The panorama supplies only distant sky radiance.
async function createLandscape(world, floor, renderer) {
  const T = THREE;
  let seed = 47231;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const repeat = 1000;
  const { scene: model } = await new T.GLTFLoader().loadAsync('scenery/greenway.glb');
  const [lawn, trail, stone, bark, oak, needles] = await Promise.all(
    ['lawn', 'trail', 'stone', 'bark', 'oak', 'needles'].map(async (name) => {
      const photo = new Image();
      photo.src = 'scenery/' + name + '.webp';
      await photo.decode();
      const map = new T.CanvasTexture(photo);
      map.colorSpace = 'srgb';
      map.wrapT = map.wrapS = repeat;
      map.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
      return map;
    }),
  );
  const landscape = new T.Group();
  landscape.position.y = floor;
  world.add(landscape);
  world.fog = new T.FogExp2(0xc2d6e4, 0.0067);

  // A winding walking trail, tree shade and contact shadows are stored in
  // world space. They stay in place as the sun's dynamic shadow map moves.
  const mask = document.createElement('canvas');
  mask.width = mask.height = 2048;
  const ctx = mask.getContext('2d');
  ctx.fillStyle = '#00ffff';
  ctx.fillRect(0, 0, 2048, 2048);
  ctx.setTransform(10, 0, 0, 10, 1024, 1024);
  const pathZ = (x) => -8.4 + 3.8 * Math.sin(x * 0.24 + 1.2) + 1.7 * Math.sin(0.09 * x);
  const pathX = (z) => -12 + 4.8 * Math.cos(z * 0.11);
  const pathDistance = (x, z) => Math.min(Math.abs(z - pathZ(x)), Math.abs(x - pathX(z)));
  function route(vertical) {
    ctx.beginPath();
    for (let i = -104; i <= 104; i += 0.25) {
      if (vertical) ctx.lineTo(pathX(i), i);
      else ctx.lineTo(i, pathZ(i));
    }
    for (let i = 0; i <= 10; i++) {
      ctx.strokeStyle = 'rgb(' + Math.round((255 * i) / 10) + ',255,255)';
      ctx.lineWidth = 3.2 - 0.14 * i;
      ctx.stroke();
    }
  }
  route(true);
  route(false);
  function contact(x, z, rx, rz, angle, alpha) {
    ctx.save();
    ctx.translate(x, z);
    ctx.rotate(angle);
    ctx.scale(rx, rz);
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    grad.addColorStop(0, 'rgba(0,0,0,' + alpha + ')');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  const obstacles = [],
    trees = new T.Group();
  landscape.add(trees);

  const templates = new Map();
  for (const name of ['Oak', 'Elm', 'Fir', 'Spruce', 'Shrub']) {
    const pine = name === 'Spruce' || name === 'Fir';
    const trunk = model.getObjectByName(name + 'Trunk'),
      crown = model.getObjectByName(name + 'Crown');
    trunk.material = new T.MeshPhongMaterial({
      map: bark,
      vertexColors: true,
      shininess: 2,
      side: T.DoubleSide,
    });
    crown.material = new T.MeshBasicMaterial({
      map: pine ? needles : oak,
      side: T.DoubleSide,
      alphaTest: 0.28,
      color: pine ? 0xcce1d5 : 0xffffda,
      vertexColors: true,
    });
    // Cutouts write depth like solid leaves, avoiding order-dependent blending.
    crown.material.alphaToCoverage = renderer.getContext().getContextAttributes().antialias;
    templates.set(name, [trunk, crown]);
  }
  function tree(name, x, z, scale) {
    const [base, leaves] = templates.get(name),
      trunk = base.clone(),
      crown = leaves.clone();
    const bush = name === 'Shrub',
      pine = name === 'Fir' || name === 'Spruce';
    const angle = random() * 6.283;
    const width = scale * (0.84 + 0.32 * random());
    for (const part of [trunk, crown]) {
      part.scale.set(width, scale, width);
      part.rotation.y = angle;
      part.position.set(x, 0, z);
      if (part === trunk) part.castShadow = true;
      trees.add(part);
    }
    const radius = (bush ? 0.87 : pine ? 2.1 : 3.25) * width;
    const length = (bush ? 0.6 : pine ? 3.1 : 5) * scale;
    contact(x, z, radius * 1.14, radius, 0, 0.52);
    contact(x, z, radius * 0.24, radius * 0.25, 0, 0.83);
    contact(x + length, z - length, radius * 1.55, radius * 1.2, -0.78, 0.61);
    for (let i = 0; i < 18; i++) {
      const a = random() * 6.28,
        k = random() * radius;
      contact(
        x + length + Math.sin(a) * k,
        z - length + Math.cos(a) * k,
        0.38 * radius,
        0.47 * radius,
        a,
        0.28,
      );
    }
    if (Math.hypot(x, z) < 29) {
      // Bake the sunward projection of actual branch tips into the shade map.
      const sprouts = leaves.geometry.attributes.position,
        tip = new T.Vector3();
      const size = pine ? 0.35 : 0.45;
      ctx.fillStyle = 'rgba(0,0,0,.075)';
      crown.updateMatrix();
      for (let i = 0; i < sprouts.count; i += 12) {
        tip.fromBufferAttribute(sprouts, i).applyMatrix4(crown.matrix);
        const r = size * (0.65 + 0.65 * Math.sin(i * 0.733) ** 2) * width;
        ctx.beginPath();
        ctx.ellipse(tip.x + tip.y * 0.78, tip.z - tip.y * 0.76, r, r * 0.6, i * 1.47, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (!bush) {
      obstacles.push({
        x,
        z,
        radius: (pine ? 0.22 : 0.32) * width,
        height: 9 * scale,
        canopy: radius * 1.1,
      });
      contact(x + length * 0.44, z - length * 0.44, length * 0.91, 0.25 * scale, -0.785, 0.74);
    }
  }
  // Keep a clear centre for the twelve Evolve lanes and character previews.
  const groves = [
    ['Oak', -3.3, -10.5, 0.97],
    ['Elm', 10.9, -8.8, 0.96],
    ['Spruce', 11.8, -15.4, 1.14],
    ['Spruce', -13.5, -6.1, 1.25],
    ['Oak', -13, 4.3, 0.82],
    ['Elm', -17.4, 14, 0.91],
    ['Oak', 7.4, 10.4, 1.1],
    ['Elm', 14, 4.5, 0.89],
    ['Spruce', -15.4, 1.2, 0.8],
    ['Oak', 14, -24, 1.07],
    ['Spruce', -9, -22, 1.06],
    ['Elm', -16, -17, 1.21],
    ['Spruce', 19, 6, 1.05],
    ['Oak', 18, -13, 0.82],
    ['Oak', -21, 14, 1.15],
  ];
  for (const [kind, x, z, s] of groves) {
    tree(kind, x, z, s);
    for (let i = 0; i < 3; i++) {
      const a = random() * 6.28,
        bx = x + Math.cos(a) * 2,
        bz = z + Math.sin(a) * 2;
      if (pathDistance(bx, bz) > 1.8) tree('Shrub', bx, bz, 0.53 + random() * 0.73);
    }
  }
  for (let i = 0; i < 76; i++) {
    const a = i * 2.4,
      r = 21 + random() * 67;
    const x = r * Math.sin(a),
      z = r * Math.cos(a);
    if (
      (z < 0 && z > -47 && Math.abs(x + 0.33 * z) < 6) ||
      pathDistance(x, z) < 2 ||
      obstacles.some((o) => Math.hypot(x - o.x, z - o.z) < 3)
    )
      continue;
    tree(i % 8 ? 'Fir' : 'Elm', x, z, 0.65 + random() * 1.18);
  }

  // Furnish the trail edges, keeping the open field clear for movement.
  const bench = createParkAssets().get('bench');
  for (const [x, z, angle] of [
    [-0.24, pathZ(-0.24) - 1.87, -0.38],
    [-9.2, 2.2, 1.32],
    [22, pathZ(22) + 1.95, 2.56],
  ]) {
    const seat = bench.create();
    seat.position.set(x, 0, z);
    seat.rotation.y = angle;
    seat.material = seat.material.clone();
    seat.material.color.set(0xcab7a0);
    seat.material.onBeforeCompile = (shader) => {
      shader.vertexShader =
        'varying vec3 slat;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nslat=position;',
        );
      shader.fragmentShader =
        'varying vec3 slat;\n' +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          `
       #include <color_fragment>
       float wood=sin((slat.y+slat.z)*260.+3.*sin(5.*slat.x+slat.z*22.));
       diffuseColor.rgb*=.93+.075*wood;
     `,
        );
    };
    trees.add(seat);
    obstacles.push({
      x,
      z,
      radius: 0.95,
      height: 0.95,
      width: 0.93,
      depth: 0.34,
      c: Math.cos(angle),
      s: Math.sin(angle),
    });
    contact(x, z, 1.58, 0.77, -angle, 0.76);
  }
  const boulder = new T.MeshPhongMaterial({ map: stone, color: 0xbfcad3, shininess: 1 });
  for (const [x, z] of [
    [7.8, -6],
    [-2.25, -8.3],
    [-3.9, 9],
    [10, 4],
    [-11, -4.6],
  ]) {
    for (let i = 0; i < 5; i++) {
      const geo = new T.SphereGeometry(1, 13, 9);
      const pts = geo.attributes.position;
      for (let j = 0; j < pts.count; j++) {
        const a = pts.getX(j),
          b = pts.getY(j),
          c = pts.getZ(j);
        const k = 1 + 0.09 * Math.sin(6 * a + 2 * b + i) + 0.07 * Math.cos(5 * b + 7 * c);
        pts.setXYZ(j, a * k, b * k + 0.12 * a, c * k);
      }
      geo.computeVertexNormals();
      const rock = new T.Mesh(geo, boulder),
        r = i === 0 ? 0.64 : 0.15 + random() * 0.28;
      const px = x + (i ? Math.cos(i * 2.4) : 0),
        pz = z + (i ? Math.sin(i * 2.4) : 0);
      rock.scale.set(r, r * (0.56 + random() * 0.46), r * 0.81);
      rock.position.set(px, 0.09 * r, pz);
      rock.rotation.y = random() * 6;
      rock.castShadow = rock.receiveShadow = true;
      trees.add(rock);
      obstacles.push({ x: px, z: pz, radius: r, height: 1.15 * r });
      contact(px, pz, 1.8 * r, 1.62 * r, 0, 0.74);
    }
  }

  // Use one continuous opaque floor with a depth buffer. Terrain shading,
  // gravel edges and rock faces use world coordinates, never camera rays.
  const maskMap = new T.CanvasTexture(mask);
  maskMap.flipY = false;
  const ground = model.getObjectByName('Valley');
  const hills = ground.geometry.attributes.position;
  for (let i = 0; i < hills.count; i++) hills.setY(i, hills.getY(i) * 0.55);
  ground.geometry.computeVertexNormals();
  ground.material = new T.MeshPhongMaterial({ shininess: 1, specular: 0x090907 });
  ground.material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      lawn: { value: lawn },
      trail: { value: trail },
      stone: { value: stone },
      parkMap: { value: maskMap },
    });
    shader.vertexShader =
      'varying vec3 valley;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvalley=position;',
      );
    shader.fragmentShader =
      'varying vec3 valley; uniform sampler2D lawn, trail, stone, parkMap;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
    vec2 p=valley.xz;
    vec3 closeGrass=texture2D(lawn,p/3.94).rgb;
    vec3 detail=texture2D(lawn,(p*mat2(.8,-.6,.6,.8))/1.31).rgb;
    vec3 largeGrass=texture2D(lawn,p/33.7).rgb;
    vec3 grass=(closeGrass*.86+detail*.14)*vec3(1.07,1.17,1.35);
    grass*=clamp(.51+3.1*largeGrass.g,.69,1.4);
    vec3 gravel=texture2D(trail,p/2.88).rgb*vec3(1.31,1.19,1.04);
    vec2 path=texture2D(parkMap,(p+(closeGrass.rg-.12)*1.37)/204.8+.5).rg;
    float inside=1.-smoothstep(88.,101.,max(abs(p.x),abs(p.y)));
    vec3 rock=texture2D(stone,vec2((valley.x+.53*valley.z)*.038,valley.y*.038+.019*valley.z)).rgb;
    float elevation=smoothstep(5.,26.,valley.y+23.*(largeGrass.r-.18));
    vec3 cliff=mix(vec3(.035,.072,.038),rock*vec3(.83,.93,1.04),elevation);
    cliff=mix(cliff,vec3(.94,.95,1.),smoothstep(29.,43.,valley.y+47.*(rock.r-.26)));
    vec3 turf=mix(grass,gravel,smoothstep(.08,.87,path.x/max(.01,path.y))*inside);
    turf*=mix(1.,.42+.58*path.y,inside);
    diffuseColor.rgb*=mix(turf,cliff,smoothstep(0.,8.,valley.y));
   `,
      );
  };
  ground.receiveShadow = true;
  landscape.add(ground);

  // Batch meadow blades, flowers and distant evergreens by terrain sector.
  const batches = new Map(),
    v = new T.Vector3();
  function triangle(a, b, c, shade, light = 1) {
    const key = Math.floor(a[0] / 30) + '/' + Math.floor(a[2] / 30);
    if (!batches.has(key)) batches.set(key, { positions: [], colors: [] });
    const { positions, colors } = batches.get(key);
    positions.push(...a, ...b, ...c);
    const [r, g, bv] = shade;
    colors.push(r, g, bv, r, g, bv, r * light, g * light, bv * light);
  }
  // Inaccessible, distant slopes use intersecting cutout planes. Each
  // silhouette is built from the same needle clusters as the nearby firs.
  const atlas = document.createElement('canvas');
  atlas.width = 512;
  atlas.height = 768;
  const pen = atlas.getContext('2d');
  pen.fillStyle = '#53412a';
  pen.fillRect(252, 45, 8, 723);
  for (let j = 0; j < 880; j++) {
    const h = random(),
      angle = j * 2.4,
      width = 2 + Math.pow(h, 1.2) * 205;
    pen.save();
    pen.translate(256 + width * Math.cos(angle) * random(), 49 + h * 647);
    pen.rotate(Math.cos(angle) * (0.13 + random() * 1.72));
    const k = 27 + h * 58 + random() * 31;
    pen.drawImage(needles.image, -k * 0.62, -k * 0.75, k * 1.24, k * 1.48);
    pen.restore();
  }
  const treetop = new T.CanvasTexture(atlas);
  treetop.colorSpace = 'srgb';
  const conifers = new T.MeshBasicMaterial({
    map: treetop,
    side: T.DoubleSide,
    vertexColors: true,
    alphaTest: 0.29,
  });
  const forest = new Map();
  function pine(x, y, z, h) {
    const key = Math.floor(x / 65) + '/' + Math.floor(z / 65);
    if (!forest.has(key)) forest.set(key, { positions: [], uv: [], colors: [] });
    const { positions, uv, colors } = forest.get(key);
    const a = random() * Math.PI,
      w = h * (0.26 + random() * 0.19),
      tone = 0.43 + 0.42 * random();
    for (const alpha of [a, a + Math.PI / 2]) {
      const dx = w * Math.cos(alpha),
        dz = w * Math.sin(alpha);
      for (const k of [0, 1, 2, 2, 1, 3]) {
        const top = k >> 1,
          d = k % 2 ? 1 : -1;
        positions.push(x + dx * d, y + top * h, z + dz * d);
        uv.push(k % 2, top);
        const c = tone * (top ? 1 : 0.44);
        colors.push(0.63 * c, 0.92 * c, c);
      }
    }
  }
  const vertices = ground.geometry.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    v.fromBufferAttribute(vertices, i);
    if (v.y > 0 && v.y < 15 && v.length() < 184 && random() < 0.76)
      pine(v.x, v.y - 1.0, v.z, 2.8 + random() * 5.6);
  }
  for (let i = 0; i < 820; i++) {
    const u = random() * 2 * Math.PI,
      d = (84 + random() * 8) / Math.max(Math.abs(Math.sin(u)), Math.abs(Math.cos(u)));
    pine(d * Math.sin(u), -0.58, d * Math.cos(u), 3 + random() * 5);
  }
  for (const { positions, uv, colors } of forest.values()) {
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    landscape.add(new T.Mesh(geo, conifers));
  }
  for (let i = 0; i < 7100; i++) {
    const angle = i * 2.4,
      d = 1.12 + random() * 28;
    const x = Math.sin(angle) * d,
      z = Math.cos(angle) * d,
      edge = pathDistance(x, z);
    if (edge < 1.18) continue;
    const flowers = (edge < 1.85 || d > 6) && random() < (edge < 1.85 ? 0.38 : 0.11);
    const h = (0.031 + 0.059 * random()) * (flowers ? 2.42 : d > 6 ? 1.4 : 0.69);
    for (let j = 0; j < 5; j++) {
      const a = 6.28 * random(),
        dx = Math.cos(a),
        dz = Math.sin(a),
        len = h * (0.5 + random());
      const px = x + random() * 0.14,
        pz = z + random() * 0.14;
      const green = 0.077 + 0.091 * random(),
        w = 0.051 * len;
      const tip = [px + dx * len * 0.44, len, pz + dz * len * 0.44];
      triangle(
        [px - dz * w, 0, pz + dx * w],
        [px + dz * w, 0, pz - dx * w],
        tip,
        [0.74 * green, green, 0.2 * green],
        2.1,
      );
      if (flowers && j < 3) {
        const [tx, ty, tz] = tip,
          r = 0.019;
        const petals = j === 0 ? [0.98, 0.64, 0.056] : [0.98, 0.96, 0.79];
        for (let k = 0; k < 5; k++) {
          const a = k * 1.2566;
          triangle(
            tip,
            [tx + r * Math.cos(a), ty + 0.009, tz + r * Math.sin(a)],
            [tx + r * Math.cos(a + 0.94), ty + 0.011, tz + r * Math.sin(a + 0.94)],
            petals,
            0.64,
          );
        }
      }
    }
  }
  const foliage = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide });
  for (const { positions, colors } of batches.values()) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    landscape.add(new T.Mesh(geometry, foliage));
  }
  return { obstacles, trees };
}
