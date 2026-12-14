// JSON is deliberately limited to known prop types and finite transforms.
// A park is shared by all local characters, independently of their weights.
function createBuilder({ field, camera, canvas, floor, dirty, overview }) {
  const T = THREE,
    assets = createParkAssets(),
    storage = 'synapse-park-v1',
    maximum = 160,
    capacity = 200;
  const clamp = Motor.clamp;
  const ray = new T.Raycaster(),
    point = new T.Vector2(),
    cache = [],
    history = [];
  const border = new T.Line(
    new T.BufferGeometry().setFromPoints(
      [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
        [-1, -1],
      ].map(([x, z]) => new T.Vector3(x, 0, z)),
    ),
    new T.LineBasicMaterial({ color: 0xffefb6 }),
  );
  border.position.y = floor + 0.04;
  border.visible = false;
  field.add(border);
  let data = { version: 1, size: 32, items: [] },
    active = false,
    tool = null,
    index = -1;
  const current = () => data.items[index];
  const note = (text) => ($('#buildNote').textContent = text);
  function valid(d) {
    return (
      d?.version === 1 &&
      Number.isInteger(d.size) &&
      d.size >= 32 &&
      d.size <= maximum &&
      d.size % 32 === 0 &&
      Array.isArray(d.items) &&
      d.items.length <= capacity &&
      d.items.every(
        (o) =>
          o &&
          assets.has(o.type) &&
          [o.x, o.z, o.scale, o.angle].every(Number.isFinite) &&
          Math.max(Math.abs(o.x), Math.abs(o.z)) <= d.size / 2 &&
          o.scale >= 0.5 &&
          o.scale <= 3 &&
          o.angle >= 0 &&
          o.angle <= 360,
      )
    );
  }
  function save(message) {
    try {
      localStorage.setItem(storage, JSON.stringify(data));
      note(message || 'Saved in this browser.');
    } catch {
      note('Storage unavailable. Export your park to keep it.');
    }
  }
  function remember() {
    history.push(JSON.stringify({ data, index }));
    if (history.length > 40) history.shift();
    $('#undoBuild').disabled = false;
  }
  function transform(i) {
    const obj = cache[i],
      o = data.items[i];
    obj.position.set(o.x, floor, o.z);
    obj.rotation.y = (o.angle * Math.PI) / 180;
    obj.scale.setScalar(o.scale);
    obj.updateMatrixWorld();
    dirty();
  }
  function sync() {
    const o = current();
    $('#placed').value = index;
    $('#propEdit').hidden = $('#centerObject').disabled = !o;
    if (o) {
      $('#turnProp').value = o.angle;
      $('#scaleProp').value = o.scale;
      fill($('#turnProp'));
      fill($('#scaleProp'));
      $('#angleText').textContent = o.angle + '°';
      $('#scaleText').textContent = o.scale.toFixed(1) + '×';
    }
    for (const b of all('#objects button'))
      b.setAttribute('aria-pressed', b.dataset.object === (tool || ''));
    for (const b of all('#propActions button')) b.setAttribute('aria-pressed', tool + 'Prop' === b.id);
    cache.forEach(
      (obj, i) => (obj.material = active && index === i ? obj.userData.lit : obj.userData.normal),
    );
    dirty();
  }
  function render() {
    cache.forEach((obj) => field.remove(obj));
    cache.length = 0;
    const options = [new Option(data.items.length ? 'Choose an object' : 'Your park is empty', -1)];
    data.items.forEach((o, i) => {
      const asset = assets.get(o.type),
        obj = asset.create();
      if (!asset.lit) {
        asset.lit = obj.material.clone();
        asset.lit.emissive.set(0x174c68);
      }
      obj.userData = { id: i, normal: obj.material, lit: asset.lit };
      cache.push(obj);
      field.add(obj);
      transform(i);
      options.push(
        new Option(
          i + 1 + ' · ' + asset.label + '  (' + o.x.toFixed(1) + ', ' + o.z.toFixed(1) + ')',
          i,
        ),
      );
    });
    $('#placed').replaceChildren(...options);
    $('#sizeText').textContent = data.size + ' × ' + data.size + ' m';
    $('#expand').disabled = data.size >= maximum;
    $('#undoBuild').disabled = !history.length;
    border.scale.setScalar(data.size / 2);
    sync();
  }
  // Resolve the player's ground footprint against rotated rectangles.
  // Training episodes continue to use the unmodified flat MuJoCo floor.
  function confine(x, z, items = data.items) {
    const edge = data.size / 2 - 0.38;
    for (const o of items) {
      const { width, depth } = assets.get(o.type);
      if (!width) continue;
      const angle = (o.angle * Math.PI) / 180,
        c = Math.cos(angle),
        s = Math.sin(angle);
      let u = c * (x - o.x) - s * (z - o.z),
        v = s * (x - o.x) + c * (z - o.z);
      const a = (width * o.scale) / 2 + 0.27,
        b = (depth * o.scale) / 2 + 0.27;
      if (Math.abs(u) >= a || Math.abs(v) >= b) continue;
      if (a - Math.abs(u) < b - Math.abs(v)) u = u < 0 ? -a : a;
      else v = v < 0 ? -b : b;
      x = o.x + c * u + s * v;
      z = o.z - s * u + c * v;
    }
    return [clamp(x, -edge, edge), clamp(z, -edge, edge)];
  }
  function obstructs(o) {
    return [
      [0, 0],
      [body.root[0], body.root[2]],
    ].some(([x, z]) => {
      const [a, b] = confine(x, z, [o]);
      return Math.hypot(a - x, b - z) > 0.001;
    });
  }
  function choose(i) {
    index = i;
    tool = null;
    sync();
    note(i < 0 ? 'Select an object in the park.' : 'Use Move or Copy, then tap the ground.');
  }
  function place(x, y) {
    point.set((2 * x) / canvas.clientWidth - 1, 1 - (2 * y) / canvas.clientHeight);
    ray.setFromCamera(point, camera);
    if (!tool) {
      const hit = ray.intersectObjects(cache, false)[0];
      choose(hit ? hit.object.userData.id : -1);
      return;
    }
    const { origin, direction } = ray.ray;
    if (direction.y >= 0) return note('Aim down at the ground.');
    const p = origin.clone().addScaledVector(direction, (floor - origin.y) / direction.y);
    if (Math.max(Math.abs(p.x), Math.abs(p.z)) > data.size / 2)
      return note('Outside your park. Extend the world or place closer.');
    if (data.items.length >= capacity && tool !== 'move')
      return note('Park is full. Remove an object before adding more.');
    const mode = tool;
    const o = assets.has(mode) ? { type: mode, scale: 1, angle: 0 } : { ...current() };
    o.x = Math.round(p.x * 100) / 100;
    o.z = Math.round(p.z * 100) / 100;
    if (obstructs(o)) return note('Leave room around the character and starting point.');
    remember();
    if (mode === 'move') data.items[index] = o;
    else index = data.items.push(o) - 1;
    tool = null;
    render();
    save(assets.get(o.type).label + ' placed. Tap any object to edit.');
  }
  function init() {
    try {
      const stored = JSON.parse(localStorage.getItem(storage));
      if (valid(stored)) data = stored;
    } catch {
      note('Unable to read the saved world.');
    }
    for (const [type, a] of assets) {
      const b = document.createElement('button');
      b.dataset.object = type;
      b.textContent = a.label;
      b.setAttribute('aria-pressed', 'false');
      b.onclick = () => {
        tool = tool === type ? null : type;
        index = -1;
        sync();
        note(
          tool ? 'Tap the ground to place ' + a.label.toLowerCase() + '.' : 'Tap any object to edit.',
        );
      };
      $('#objects').append(b);
    }
    $('#placed').onchange = (e) => choose(Number(e.target.value));
    $('#expand').onclick = () => {
      if (data.size >= maximum) return;
      remember();
      data.size += 32;
      render();
      save('Extended by 16 m on every side.');
    };
    for (const id of ['move', 'copy'])
      $('#' + id + 'Prop').onclick = () => {
        tool = tool === id ? null : id;
        sync();
        note(tool ? 'Tap the new location.' : 'Placement canceled.');
      };
    $('#centerObject').onclick = () => {
      const o = current();
      if (o) overview(o.x, o.z, 1 / o.scale);
    };
    $('#deleteProp').onclick = () => {
      if (!current()) return;
      remember();
      data.items.splice(index, 1);
      index = -1;
      tool = null;
      render();
      save();
    };
    for (const [id, key] of [
      ['#scaleProp', 'scale'],
      ['#turnProp', 'angle'],
    ]) {
      const input = $(id);
      let started = false;
      input.onchange =
        input.onblur =
        input.onpointerup =
          () => {
            started = false;
          };
      input.oninput = () => {
        const o = current(),
          v = Number(input.value);
        if (!o) return;
        if (obstructs({ ...o, [key]: v })) {
          sync();
          note('Move the object farther from the character first.');
          return;
        }
        if (!started) {
          remember();
          started = true;
        }
        o[key] = v;
        transform(index);
        sync();
        save();
      };
    }
    $('#undoBuild').onclick = () => {
      if (!history.length) return;
      ({ data, index } = JSON.parse(history.pop()));
      tool = null;
      render();
      save('Last change undone.');
    };
    $('#worldExport').onclick = () => {
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
      );
      const a = document.createElement('a');
      a.href = url;
      a.download = 'synapse-park.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    };
    $('#worldImport').onclick = () => $('#worldFile').click();
    $('#worldFile').onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      e.target.value = '';
      try {
        if (file.size > 160000) throw Error();
        const next = JSON.parse(await file.text());
        if (!valid(next)) throw Error();
        remember();
        data = next;
        index = -1;
        tool = null;
        render();
        overview(0, 0, 0.35);
        save('World imported. Undo to restore the previous park.');
      } catch {
        note('Choose a valid Synapse park file. Your park is unchanged.');
      }
    };
    render();
  }
  function build(on) {
    active = border.visible = on;
    tool = null;
    index = -1;
    render();
    if (on) overview(body.root[0], body.root[2], 0.38);
  }
  return {
    init,
    build,
    confine,
    get objects() {
      return cache;
    },
    place,
    get size() {
      return data.size;
    },
    get active() {
      return active;
    },
  };
}
