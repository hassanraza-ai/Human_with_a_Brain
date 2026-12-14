// Small, reusable park meshes. Each kind is a single draw call per instance,
// including its colored details. Dimensions and obstacle footprints are in metres.
function createParkAssets() {
  const T = THREE;
  const items = new Map(),
    material = new T.MeshPhongMaterial({ vertexColors: true, side: T.DoubleSide, shininess: 6 });
  let xyz = [],
    colors = [];
  const vector = (...a) => new T.Vector3(...a);
  function tri(a, b, c, color) {
    xyz.push(...a, ...b, ...c);
    const rgb = new T.Color(color).toArray();
    colors.push(...rgb, ...rgb, ...rgb);
  }
  function face(a, b, c, d, color) {
    tri(a, b, c, color);
    tri(c, d, a, color);
  }
  function box(x, y, z, w, h, d, color) {
    const p = Array.from({ length: 8 }, (_, i) => [
      x + (i & 1 ? w : -w) / 2,
      y + (i & 2 ? h : -h) / 2,
      z + (i & 4 ? d : -d) / 2,
    ]);
    for (const ids of [
      [0, 2, 3, 1],
      [4, 5, 7, 6],
      [0, 4, 6, 2],
      [1, 3, 7, 5],
      [2, 6, 7, 3],
      [0, 1, 5, 4],
    ])
      face(...ids.map((i) => p[i]), color);
  }
  function taper(a, b, r, s, color, n = 10) {
    const bottom = vector(...a),
      top = vector(...b),
      axis = top.clone().sub(bottom).normalize();
    const u = vector(1, 0, 0).cross(axis).normalize();
    if (!u.length()) u.set(0, 0, 1);
    const v = axis.clone().cross(u);
    const ring = Array.from({ length: n }, (_, i) => {
      const t = (i * 2 * Math.PI) / n;
      const off = u.clone().multiplyScalar(Math.cos(t)).addScaledVector(v, Math.sin(t));
      return [
        bottom.clone().addScaledVector(off, r).toArray(),
        top.clone().addScaledVector(off, s).toArray(),
      ];
    });
    ring.forEach(([p, q], i) => {
      const [x, y] = ring[(i + 1) % n];
      face(p, x, y, q, color);
      tri(a, x, p, color);
      tri(b, q, y, color);
    });
  }
  function add(id, label, width, depth, build) {
    xyz = [];
    colors = [];
    build();
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    items.set(id, {
      label,
      width,
      depth,
      create: () => {
        const obj = new T.Mesh(geo, material);
        obj.castShadow = obj.receiveShadow = true;
        return obj;
      },
    });
  }
  const oak = 0xb67c4e,
    iron = 0x344146;
  add('bench', 'Bench', 1.84, 0.65, () => {
    for (const x of [-0.69, 0.69]) {
      for (const z of [-0.21, 0.21]) box(x, 0.22, z, 0.065, 0.44, 0.07, iron);
      box(x, 0.397, 0, 0.075, 0.06, 0.6, iron);
      box(x, 0.65, -0.26, 0.065, 0.56, 0.058, iron);
    }
    for (let i = 0; i < 5; i++)
      box(0, 0.45, -0.21 + i * 0.112, 1.85, 0.05, 0.099, [oak, 0xbe8554, 0xc78e5e][i % 3]);
    for (let i = 0; i < 3; i++)
      box(0, 0.59 + i * 0.126, -0.215, 1.85, 0.11, 0.045, [oak, 0xca9163, 0xba7e51][i]);
  });
  add('pine', 'Pine tree', 0.48, 0.48, () => {
    taper([0, 0, 0], [0, 3.9, 0], 0.17, 0.035, 0x705138);
    const greens = [0x244d38, 0x326040, 0x406938, 0x507943, 0x61884e];
    for (let k = 0; k < 8; k++) {
      const h = 1 + k * 0.39,
        r = 1.12 - k * 0.111;
      for (let i = 0; i < 15; i++) {
        const theta = i * 2.4 + k * 0.47;
        const p = (t) => [
          Math.sin(theta + t) * r * (0.92 + 0.09 * Math.sin(i * 31)),
          h - 0.36 + 0.14 * Math.sin(i * 48),
          Math.cos(theta + t) * r,
        ];
        const start = [0, h + 0.79, 0],
          mid = p(0);
        mid[1] -= 0.18;
        tri(start, p(-0.38), mid, greens[Math.floor(k / 3) + (i % 2)]);
        tri(start, mid, p(0.38), greens[Math.floor(k / 3) + 1 + (i % 2)]);
        tri([0, h - 0.34, 0], p(0.38), p(-0.38), greens[0]);
      }
    }
  });
  add('flowers', 'Wildflowers', 0, 0, () => {
    for (let i = 0; i < 35; i++) {
      const t = i * 2.4,
        r = Math.sqrt(i / 35) * 0.59,
        x = r * Math.cos(t),
        z = r * Math.sin(t);
      const h = 0.17 + 0.07 * (1 + Math.sin(37 * i));
      taper([x, 0, z], [x, h, z], 0.009, 0.006, 0x527429, 4);
      for (let j = 0; j < 5; j++) {
        const a = t + j * 1.257;
        const pt = (b, d, y) => [x + d * Math.sin(b), y, z + d * Math.cos(b)];
        tri([x, 0.04, z], pt(a, 0.109, h * 0.63), pt(a + 0.55, 0.04, 0.11), 0x598a31);
        tri(
          [x, h - 0.012, z],
          pt(a - 0.44, 0.055, h + 0.013),
          pt(a + 0.44, 0.055, h + 0.01),
          [0xffebd2, 0xffc042, 0xfffdf3, 0xcb90e0][i % 4],
        );
      }
      taper([x, h - 0.01, z], [x, h + 0.01, z], 0.017, 0.015, 0xdc770e, 5);
    }
  });
  add('stone', 'Boulder', 1.16, 0.94, () => {
    const ring = (r, y) =>
      Array.from({ length: 9 }, (_, i) => {
        const t = (i * Math.PI * 2) / 9;
        return [
          r * Math.cos(t) + 0.08 * Math.cos(i * 13 + y * 8),
          y + 0.075 * Math.sin(i * 5 + y * 4),
          r * 0.8 * Math.sin(t),
        ];
      });
    const base = ring(0.55, -0.06),
      mid = ring(0.59, 0.32),
      top = ring(0.34, 0.58);
    for (let i = 0; i < 9; i++) {
      const j = (i + 1) % 9;
      face(base[i], base[j], mid[j], mid[i], 0x756e61);
      face(mid[i], mid[j], top[j], top[i], 0x999182);
      tri(top[i], top[j], [0, 0.69, 0], 0xaaa392);
    }
  });
  add('path', 'Stone path', 0, 0, () => {
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 3; j++)
        box(
          (j - 1) * 0.405,
          0.008,
          (i - 1.5) * 0.393,
          0.396,
          0.03,
          0.382,
          [0xada698, 0xb4b0a1, 0xbfb4a3, 0xb3aa99][(i * 3 + j) % 4],
        );
  });
  add('fence', 'Fence', 2.16, 0.16, () => {
    for (const x of [-1, 1]) {
      box(x, 0.6, 0, 0.136, 1.2, 0.136, oak);
      box(x, 1.205, 0, 0.155, 0.04, 0.155, 0x895834);
    }
    for (const y of [0.38, 0.93]) box(0, y, 0, 2, 0.14, 0.077, 0xc29462);
  });
  add('cone', 'Cone', 0.4, 0.4, () => {
    box(0, 0.028, 0, 0.43, 0.056, 0.43, 0x363438);
    const r = (y) => 0.17 - y * 0.215;
    for (const [a, b, c] of [
      [0.056, 0.26, 0xe75314],
      [0.26, 0.39, 0xfff6e1],
      [0.39, 0.61, 0xfb6318],
    ])
      taper([0, a, 0], [0, b, 0], r(a), r(b), c, 18);
  });
  add('lamp', 'Lamp post', 0.3, 0.3, () => {
    taper([0, 0, 0], [0, 0.32, 0], 0.18, 0.1, iron);
    taper([0, 0.3, 0], [0, 2.36, 0], 0.068, 0.045, iron);
    taper([0, 2.35, 0], [0, 2.44, 0], 0.075, 0.2, iron);
    taper([0, 2.44, 0], [0, 2.87, 0], 0.17, 0.21, 0xffecc0, 6);
    taper([0, 2.87, 0], [0, 3.05, 0], 0.28, 0.028, iron, 6);
  });
  return items;
}
