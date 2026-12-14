// The population is drawn side by side. Lane offsets are visual only.
// Controllers see identical targets in independent MuJoCo worlds.
function createCrowd({ world, camera, renderer, ctx, human, shadow, pose, project, floor, views }) {
  const T = THREE;
  const colors = [
    '#2d89a0',
    '#cb5437',
    '#9c62c6',
    '#dea12a',
    '#589458',
    '#b64e73',
    '#416dcb',
    '#478b83',
    '#d56b28',
    '#845099',
    '#bd5355',
    '#557c3a',
  ];
  const actors = [];
  let selected = -1,
    loading;
  const materials = new Map();
  human.traverse((part) => {
    if (part.isMesh && part.material.name) materials.set(part.material.name, part.material);
  });
  function actor(source, id) {
    const model = source.clone(true);
    const bones = new Map();
    model.traverse((node) => {
      if (node.isBone) bones.set(node.name, node);
    });
    // Keep shared geometry, textures and bind matrices but give every body
    // its own bone palette. Simple clone() would animate the source skeleton.
    let skeleton;
    model.traverse((part) => {
      if (!part.isSkinnedMesh) return;
      if (!skeleton) {
        skeleton = part.skeleton.clone();
        skeleton.bones = part.skeleton.bones.map((b) => bones.get(b.name));
      }
      part.skeleton = skeleton;
      const type = part.material.name;
      const material = materials.get(type);
      if (!material) return;
      part.material = material.clone();
      part.material.normalMap = null;
    });
    const rig = prepareRig(model, true);
    model.traverse((part) => {
      if (!part.isMesh) return;
      if (part.material.name === 'Weave') part.material.color.set(colors[id]);
      part.receiveShadow = false;
    });
    const shade = shadow(1.15, 0.66);
    world.add(model);
    return { rig, shade, id, x: 0, z: 0 };
  }
  async function build() {
    const { scene } = await new T.GLTFLoader().loadAsync('group.glb');
    for (let i = 0; i < Evolution.size; i++) actors.push(actor(scene, i));
    setVisible(false);
  }
  function setVisible(show) {
    actors.forEach(({ rig, shade }) => {
      rig.human.visible = shade.visible = show;
    });
  }
  function focus(i) {
    selected = i;
  }
  function pick(x, y) {
    if (selected >= 0) {
      focus(-1);
      return;
    }
    let dist = Infinity;
    for (const a of actors) {
      if (!a.label) continue;
      const d = Math.hypot(x - a.label.x, Math.max(0, a.label.y - y, y - a.foot.y));
      if (d < dist && d < Math.max(22, (a.foot.y - a.label.y) * 0.35)) {
        dist = d;
        focus(a.id);
      }
    }
  }
  function badge(a, lane, scale, target) {
    const { x, y } = a.label;
    const label = String(a.id + 1).padStart(2, '0');
    const size = Math.round(scale * 11);
    ctx.font = 'bold ' + size + 'px Inter,sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = lane.fallen ? '#772839ef' : lane.hit ? '#126348f5' : '#09182ce0';
    ctx.beginPath();
    ctx.roundRect(x - 15 * scale, y - 10 * scale, 30 * scale, 20 * scale, 7 * scale);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(label, x, y + 0.7);
    if (!target) return;
    // Project the same 3D location that is sampled by the fitness function.
    const t = project(new T.Vector3(a.x + target[0], target[1], a.z + target[2]));
    const r = Math.max(5.5 * scale, (a.foot.y - a.label.y) * 0.047);
    ctx.fillStyle = lane.hit ? '#4cffa7' : '#ffbd33';
    ctx.strokeStyle = '#142233bf';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(t.x, t.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = '#fff';
    ctx.beginPath();
    ctx.arc(t.x, t.y, r * 0.62, 0, Math.PI * 2);
    ctx.stroke();
  }
  function draw(pop, width, height) {
    const [yaw, pitch, zoom] = views[2];
    const columns = camera.aspect < 1.08 ? 3 : 4;
    const rows = Evolution.size / columns;
    const gap = columns === 4 ? 3.18 : 2.78;
    for (const a of actors) {
      a.x = ((a.id % columns) - (columns - 1) / 2) * 2.25;
      a.z = ((rows - 1) / 2 - Math.floor(a.id / columns)) * gap;
    }
    const detail = actors[selected];
    const radius = detail
      ? 4.65
      : Math.max(columns === 4 ? 16.6 : 19.4, (columns === 4 ? 18.3 : 14.1) / camera.aspect);
    const look = new T.Vector3(detail?.x || 0, detail ? 0.05 : -0.35, detail?.z || 0);
    const angle = detail ? Math.max(0.04, pitch - 0.5) : pitch;
    camera.position
      .set(Math.sin(yaw) * Math.cos(angle), Math.sin(angle), Math.cos(yaw) * Math.cos(angle))
      .multiplyScalar(radius / zoom)
      .add(look);
    camera.lookAt(look);
    camera.updateMatrixWorld();
    ctx.clearRect(0, 0, width, height);
    for (const a of actors) {
      const lane = pop.lanes[a.id];
      a.rig.human.visible = a.shade.visible = !detail || detail === a;
      if (!a.rig.human.visible) continue;
      const { root, values } = lane.body;
      pose(a.rig, values, root, a.x, a.z);
      a.shade.position.set(a.x + root[0], floor + 0.002, a.z + root[2]);
      a.label = project(new T.Vector3(a.x, 1.18, a.z));
      a.foot = project(new T.Vector3(a.x, floor, a.z));
      badge(a, lane, width < 520 ? 0.81 : 1, pop.target);
    }
    renderer.render(world, camera);
  }
  return {
    draw,
    pick,
    focus,
    setVisible,
    colors,
    get selected() {
      return selected;
    },
    load() {
      return (loading ??= build().catch((error) => {
        loading = null;
        throw error;
      }));
    },
  };
}
