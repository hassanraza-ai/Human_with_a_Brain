// Personal avatars are local GLB files. Only the skin is replaced. The
// MuJoCo body and the graph still use the studio's 18 physical actuators.
async function parseAvatar(buffer) {
  const T = THREE;
  const bytes = new DataView(buffer);
  if (
    buffer.byteLength < 24 ||
    buffer.byteLength > 24 * 1024 * 1024 ||
    bytes.getUint32(0, true) !== 0x46546c67 ||
    bytes.getUint32(4, true) !== 2
  )
    throw Error('Choose a binary glTF 2.0 (.glb) file up to 24 MB.');
  const doc = JSON.parse(
    new TextDecoder().decode(new Uint8Array(buffer, 20, bytes.getUint32(12, true))),
  );
  if ([...(doc.buffers || []), ...(doc.images || [])].some((item) => item.uri))
    throw Error('Embed all textures and meshes in the GLB file.');
  if (!doc.skins?.length)
    throw Error('A skinned humanoid with a skeleton is required. Try a rigged GLB.');
  if (
    doc.nodes.length > 3000 ||
    doc.meshes.reduce(
      (n, m) => n + m.primitives.reduce((s, p) => s + doc.accessors[p.attributes.POSITION].count, 0),
      0,
    ) > 600000
  )
    throw Error('Use a lighter model with fewer than 600,000 vertices and 3,000 nodes.');
  // The small Three bundle exposes the manager through GLTFLoader.
  // Give imports a private manager so its URL policy never affects the park.
  const LoadingManager = new T.GLTFLoader().manager.constructor;
  const manager = new LoadingManager();
  manager.setURLModifier((url) => {
    if (!url.startsWith('blob:')) throw Error('External resources are disabled.');
    return url;
  });
  const { scene } = await new T.GLTFLoader(manager).parseAsync(buffer, '');
  try {
    return fitAvatar(scene);
  } catch (e) {
    disposeAvatar(scene);
    throw e;
  }
}

function disposeAvatar(root) {
  const resources = new Set();
  root.traverse((p) => {
    if (!p.isMesh) return;
    resources.add(p.geometry);
    if (p.skeleton) resources.add(p.skeleton);
    for (const material of [p.material].flat()) {
      resources.add(material);
      for (const t of Object.values(material)) if (t?.isTexture) resources.add(t);
    }
  });
  resources.forEach((item) => item.dispose());
}

function fitAvatar(model) {
  const T = THREE;
  const human = new T.Group(),
    frame = new T.Group();
  human.add(frame);
  frame.add(model);
  const lookup = new Map(),
    bones = {};
  const norm = (name) =>
    name
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .replace(/^(mixamorig[0-9]*|jbip|def)/, '');
  let skin = false;
  model.traverse((p) => {
    if (p.isBone) lookup.set(norm(p.name), p);
    if (p.isLight) p.visible = false;
    if (p.isMesh) {
      if (p.isSkinnedMesh) skin = true;
      if (p.material.name === 'Cortex') p.visible = false;
      // Keep authored transparent accessories. Skinned opaque garments
      // often have open cuffs or hems that need an interior face.
      for (const material of [p.material].flat()) {
        if (!material.transparent) {
          material.side = T.DoubleSide;
          material.depthWrite = true;
        }
      }
      p.frustumCulled = false;
      p.castShadow = p.receiveShadow = true;
    }
  });
  const map = (name, ...aliases) => {
    const bone = [name, ...aliases].map((k) => lookup.get(norm(k))).find(Boolean);
    if (bone) bones[name] = bone;
  };
  map('head');
  map('neck01', 'neck');
  map('jaw');
  map('spine04', 'spine', 'spine001', 'cspine', 'chest', 'upperchest');
  for (const side of ['R', 'L']) {
    const s = side === 'R' ? 'right' : 'left';
    map('upperarm01' + side, s + 'arm', s + 'upperarm', 'upperarm' + side, side + 'upperarm');
    map('lowerarm01' + side, s + 'forearm', s + 'lowerarm', 'forearm' + side, side + 'lowerarm');
    map('wrist' + side, s + 'hand', 'hand' + side, side + 'hand');
    map('upperleg01' + side, s + 'upleg', s + 'upperleg', 'thigh' + side, side + 'upperleg');
    map('lowerleg01' + side, s + 'leg', s + 'lowerleg', 'shin' + side, side + 'lowerleg');
    map('foot' + side, s + 'foot', side + 'foot');
    for (const [i, finger] of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'].entries()) {
      for (let j = 1; j <= 3; j++)
        map('finger' + (i + 1) + '-' + j + side, s + 'hand' + finger + j, s + finger + j);
    }
  }
  const required = [
    'head',
    'spine04',
    ...['R', 'L'].flatMap((s) =>
      ['upperarm01', 'lowerarm01', 'wrist', 'upperleg01', 'lowerleg01', 'foot'].map((k) => k + s),
    ),
  ];
  if (!skin || required.some((k) => !bones[k]))
    throw Error(
      'Skeleton not recognized. Use a MakeHuman or Mixamo-style humanoid with a spine, head, arms, hands, legs and feet.',
    );
  const pos = (k) => bones[k].getWorldPosition(new T.Vector3());
  const mid = (k) => pos(k + 'L').lerp(pos(k + 'R'), 0.5);
  const across = pos('upperarm01L').sub(pos('upperarm01R'));
  frame.rotation.y = Math.atan2(across.z, across.x);
  const height = mid('upperleg01').y - mid('foot').y;
  if (!(height > 0)) throw Error('Use an upright model in a standing A or T pose.');
  frame.scale.setScalar(0.84 / height);
  const hips = mid('upperleg01');
  frame.position.set(-hips.x, 0.1 - hips.y, -hips.z);
  human.updateMatrixWorld(true);
  // Convert A/T poses and differing local bone axes to the same rest
  // directions as the physics rig, parent first, in world coordinates.
  function align(start, end, to) {
    const bone = bones[start];
    const rotation = new T.Quaternion().setFromUnitVectors(
      pos(end).sub(pos(start)).normalize(),
      to.normalize(),
    );
    const world = bone.getWorldQuaternion(new T.Quaternion());
    bone.quaternion
      .copy(bone.parent.getWorldQuaternion(new T.Quaternion()).invert())
      .multiply(rotation)
      .multiply(world);
    bone.updateMatrixWorld(true);
  }
  for (const side of ['L', 'R']) {
    const d = side === 'L' ? 1 : -1;
    align('upperarm01' + side, 'lowerarm01' + side, new T.Vector3(d * 0.1657, -0.1899, -0.0022));
    align('lowerarm01' + side, 'wrist' + side, new T.Vector3(d * 0.1828, -0.1821, 0.2785));
  }
  const transforms = Object.values(bones).map((object) => ({
    object,
    rest: object.quaternion.clone(),
    inverse: object.getWorldQuaternion(new T.Quaternion()).invert(),
  }));
  const byName = new Map(transforms.map((t) => [t.object, t]));
  const axes = { x: new T.Vector3(1, 0, 0), y: new T.Vector3(0, 1, 0), z: new T.Vector3(0, 0, 1) };
  function rotate(name, axis, angle) {
    const target = byName.get(bones[name] || (name === 'neck01' ? bones.head : null));
    if (!target) return;
    const direction = axes[axis].clone().applyQuaternion(target.inverse);
    target.object.quaternion.multiply(new T.Quaternion().setFromAxisAngle(direction, angle));
  }
  return { human, bones, transforms, rotate };
}

// Store the binary separately from the small portable profile.
async function avatarFile(id, buffer) {
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open('synapse-avatars', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('models');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return new Promise((resolve, reject) => {
    const tx = db.transaction('models', buffer === undefined ? 'readonly' : 'readwrite');
    const store = tx.objectStore('models');
    const req =
      buffer === undefined ? store.get(id) : buffer === null ? store.delete(id) : store.put(buffer, id);
    tx.oncomplete = () => {
      db.close();
      resolve(req.result);
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error);
    };
  });
}
