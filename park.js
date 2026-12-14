// Perspective navigation in the same metre coordinates as the MuJoCo body.
function createPark({
  world,
  camera,
  canvas,
  views,
  sun,
  floor,
  bones,
  obstacles,
  dirty,
  locate,
  click,
}) {
  const T = THREE,
    orbit = views[0],
    clamp = Motor.clamp;
  const field = new T.Group();
  world.add(field);
  const keys = new Set(),
    pads = new Map(),
    pointers = new Map();
  const cameraPoint = new T.Vector3(),
    target = new T.Vector3(),
    axis = new T.Vector3();
  const builder = createBuilder({ field, camera, canvas, floor, dirty, overview });
  let free = false,
    tracking = true,
    drag = null,
    visible = true;
  const limit = (x) => clamp(x, -builder.size / 2, builder.size / 2);
  function bound(p) {
    p.set(limit(p.x), clamp(p.y, floor + 0.16, Math.max(24, builder.size)), limit(p.z));
  }
  const clearance = createClearance({ floor, bones, builder, obstacles, bound });
  function confine(x, z) {
    let [px, pz] = builder.confine(x, z);
    for (const tree of obstacles) {
      const dx = px - tree.x,
        dz = pz - tree.z;
      const radius = tree.radius + 0.27;
      if (dx * dx + dz * dz >= radius * radius) continue;
      const length = Math.hypot(dx, dz);
      px = tree.x + radius * (length ? dx / length : 1);
      pz = tree.z + radius * (length ? dz / length : 0);
    }
    return builder.confine(px, pz);
  }
  function release() {
    keys.clear();
    pads.clear();
    for (const b of all('[data-move]')) b.classList.remove('held');
  }
  function focus() {
    release();
    tracking = true;
    free = false;
    orbit.splice(0, 3, -0.31, 0.035, 1);
    WorldMode.layout();
    dirty();
  }
  function overview(x, z, scale) {
    release();
    tracking = false;
    free = false;
    target.set(x, floor + 0.15, z);
    orbit.splice(0, 3, -0.22, 0.83, scale);
    WorldMode.layout();
    dirty();
  }
  function toggle() {
    if (free) return focus();
    release();
    free = true;
    cameraPoint.copy(camera.position);
    camera.getWorldDirection(axis).negate();
    orbit[0] = Math.atan2(axis.x, axis.z);
    orbit[1] = Math.asin(clamp(axis.y, -0.998, 0.998));
    WorldMode.layout();
    dirty();
  }
  function frame(root) {
    clearance.update(root);
    const [yaw, pitch, zoom] = orbit;
    axis.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    if (free) {
      clearance.fly(camera.position, cameraPoint);
      const { x, y, z } = cameraPoint;
      const edge = Math.max(Math.abs(x), Math.abs(z)) >= builder.size / 2 - 0.001;
      $('#coordinates').textContent =
        (edge ? 'At boundary · ' : '') +
        'X ' +
        x.toFixed(1) +
        ' · Z ' +
        z.toFixed(1) +
        ' · ' +
        (y - floor).toFixed(1) +
        ' m up';
      camera.lookAt(cameraPoint.clone().sub(axis));
    } else {
      if (tracking)
        target.set(
          root[0],
          0.018 +
            Math.min(0, root[1] + 0.24) * 0.72 +
            Math.min(0.69, Math.max(0, zoom - 1) * 0.33) * clamp((root[1] + 0.48) * 2, 0, 1),
          root[2],
        );
      const distance = Math.max(4.12, 2.76 / camera.aspect) / zoom;
      const minPitch = Math.max(
        tracking ? -0.55 : -1.45,
        Math.asin(clamp((floor + 0.16 - target.y) / distance)),
      );
      const tilt = Math.max(minPitch, pitch);
      orbit[1] = tilt;
      axis.set(Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), Math.cos(yaw) * Math.cos(tilt));
      camera.position.copy(target).addScaledVector(axis, distance);
      clearance.orbit(target, camera.position, tracking);
      camera.lookAt(target);
    }
    camera.updateMatrixWorld();
    const anchor = free ? cameraPoint : target;
    sun.target.position.set(anchor.x, 0, anchor.z);
    sun.position.set(anchor.x - 8.4, 10.8, anchor.z + 8.2);
    const extent = builder.active ? 15 : 10;
    if (sun.shadow.camera.right !== extent || sun.shadow.camera.far !== 42) {
      Object.assign(sun.shadow.camera, {
        left: -extent,
        right: extent,
        top: extent,
        bottom: -extent,
        far: 42,
      });
      sun.shadow.camera.updateProjectionMatrix();
    }
  }
  function zoom(factor) {
    if (free)
      cameraPoint.addScaledVector(axis, -Math.log(factor) * Math.max(2.4, cameraPoint.y - floor));
    else orbit[2] = clamp(orbit[2] * factor, Math.max(0.025, 1.3 / builder.size), 7);
    dirty();
  }
  function pan(dx, dy) {
    const yaw = orbit[0],
      k = (Math.max(0.5, camera.position.distanceTo(target)) * 0.68) / canvas.clientHeight;
    const p = free ? cameraPoint : target;
    tracking = false;
    p.x -= k * (Math.cos(yaw) * dx + Math.sin(yaw) * dy);
    p.z += k * (Math.sin(yaw) * dx - Math.cos(yaw) * dy);
    bound(p);
    dirty();
  }
  function movement() {
    const held = (key) => Number(keys.has(key) || [...pads.values()].includes(key));
    const right = held('d') - held('a'),
      back = held('s') - held('w'),
      yaw = orbit[0];
    const n = Math.max(1, Math.hypot(right, back));
    return {
      x: (right * Math.cos(yaw) + back * Math.sin(yaw)) / n,
      z: (back * Math.cos(yaw) - right * Math.sin(yaw)) / n,
      y: held('e') - held('q'),
    };
  }
  function tick(dt) {
    if (!free) return;
    const { x, y, z } = movement();
    if (!(x || y || z)) return;
    const speed = dt * (keys.has('shift') ? 10 : 3.8);
    cameraPoint.addScaledVector(new T.Vector3(x, y, z), speed);
    bound(cameraPoint);
    dirty();
  }
  function init() {
    builder.init();
    $('#freeCam').onclick = toggle;
    $('#followCam').onclick = focus;
    canvas.oncontextmenu = (e) => {
      if (visible) e.preventDefault();
    };
    const code = (e) =>
      ({ ArrowUp: 'w', ArrowDown: 's', ArrowLeft: 'a', ArrowRight: 'd' })[e.key] || e.key.toLowerCase();
    document.addEventListener('keydown', (e) => {
      if (
        !visible ||
        $('#modal').open ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        e.target.matches('input:not([type=range]),select,textarea')
      )
        return;
      if (e.target.matches('input') && e.key.startsWith('Arrow')) return;
      const key = code(e);
      if (key === 'c' && !e.repeat) toggle();
      if (key === 'f') focus();
      if ((free || WorldMode.controlling) && ['w', 'a', 's', 'd', 'q', 'e', 'shift'].includes(key)) {
        if (key !== 'shift') e.preventDefault();
        keys.add(key);
      }
    });
    document.addEventListener('keyup', (e) => keys.delete(code(e)));
    window.addEventListener('blur', release);
    $('#modal').addEventListener('focus', release, true);
    for (const b of all('[data-move]')) {
      b.onpointerdown = (e) => {
        e.preventDefault();
        b.setPointerCapture(e.pointerId);
        pads.set(e.pointerId, b.dataset.move);
        b.classList.add('held');
      };
      b.onlostpointercapture =
        b.onpointercancel =
        b.onpointerup =
          (e) => {
            pads.delete(e.pointerId);
            b.classList.remove('held');
          };
    }
  }
  function down(e) {
    if (pointers.size >= 2) return;
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(e.pointerId);
    const x = e.offsetX,
      y = e.offsetY;
    pointers.set(e.pointerId, { x, y });
    if (pointers.size > 1) {
      PoseEditor.up();
      drag = { moved: true };
      return;
    }
    const pan = e.button !== 0 || e.shiftKey;
    drag = {
      pan,
      moved: pan,
      startX: x,
      startY: y,
      pose: !pan && PoseEditor.active && PoseEditor.down(x, y),
    };
  }
  function move(e) {
    const old = pointers.get(e.pointerId);
    if (!old || !drag) return;
    const x = e.offsetX,
      y = e.offsetY,
      dx = x - old.x,
      dy = y - old.y;
    if (pointers.size === 2) {
      const other = [...pointers.values()].find((p) => p !== old);
      const distance = (x, y) => Math.max(12, Math.hypot(other.x - x, other.y - y));
      zoom(distance(x, y) / distance(old.x, old.y));
      pan(dx * 0.5, dy * 0.5);
    } else if (drag.pose) {
      PoseEditor.move(x, y, locate);
      dirty();
    } else {
      if (!drag.moved && Math.hypot(x - drag.startX, y - drag.startY) < 4) return;
      drag.moved = true;
      if (drag.pan) pan(dx, dy);
      else {
        orbit[0] -= dx * 0.008;
        orbit[1] = clamp(orbit[1] + dy * 0.008, -1.49, 1.52);
        dirty();
      }
    }
    pointers.set(e.pointerId, { x, y });
  }
  function up(e) {
    if (!pointers.delete(e.pointerId)) return;
    if (
      !pointers.size &&
      drag &&
      !drag.moved &&
      !drag.pose &&
      e.type === 'pointerup' &&
      !PoseEditor.active
    ) {
      if (builder.active) builder.place(e.offsetX, e.offsetY);
      else click(e.offsetX, e.offsetY);
    }
    if (!pointers.size) {
      drag = null;
      PoseEditor.up();
    }
  }
  return {
    init,
    tick,
    frame,
    zoom,
    focus,
    down,
    move,
    up,
    release,
    motion: () => (free ? { x: 0, z: 0 } : movement()),
    get free() {
      return free;
    },
    build: builder.build,
    confine,
    show(on) {
      visible = field.visible = on;
      pointers.clear();
      drag = null;
      release();
      if (!on) {
        sun.target.position.set(0, 0, 0);
        sun.position.set(-4.2, 5.4, 4.1);
      }
    },
  };
}
