// Camera collision in world metres. Keep a little more than the near
// clipping distance between the eye and each solid, including moving limbs.
function createClearance({ bones, floor, obstacles, builder, bound }) {
  const T = THREE,
    margin = 0.115;
  const vector = () => new T.Vector3();
  const direction = vector(),
    offset = vector(),
    point = vector(),
    delta = vector();
  const pose = [],
    start = vector(),
    end = vector();
  const boxes = [];
  let count = 0;
  function addSphere(p, r) {
    const ball = pose[count] ?? (pose[count] = { center: vector() });
    ball.center.copy(p);
    ball.radius = r + margin;
    count++;
  }
  function limb(rig, a, b, r) {
    rig[a].getWorldPosition(start);
    rig[b].getWorldPosition(end);
    const n = Math.max(1, Math.ceil(start.distanceTo(end) / 0.115));
    for (let i = 0; i <= n; i++) addSphere(point.lerpVectors(start, end, i / n), r);
  }
  function update(root) {
    const rig = bones();
    count = 0;
    addSphere(point.fromArray(root), 0.245);
    limb(rig, 'spine04', 'head', 0.195);
    rig.head.getWorldPosition(point);
    addSphere(point, 0.226);
    for (const side of ['R', 'L']) {
      limb(rig, 'upperarm01' + side, 'lowerarm01' + side, 0.097);
      limb(rig, 'lowerarm01' + side, 'wrist' + side, 0.093);
      // A hand extends up to 20 cm beyond its wrist when the fingers open.
      rig['wrist' + side].getWorldPosition(point);
      addSphere(point, 0.216);
      limb(rig, 'upperleg01' + side, 'lowerleg01' + side, 0.123);
      limb(rig, 'lowerleg01' + side, 'foot' + side, 0.095);
      rig['foot' + side].getWorldPosition(point);
      addSphere(point, 0.205);
    }
    boxes.length = 0;
    for (const tree of obstacles) boxes.push(tree);
    for (const mesh of builder.objects) {
      const geo = mesh.geometry;
      if (!geo.boundingBox) geo.computeBoundingBox();
      const b = geo.boundingBox,
        scale = mesh.scale.x;
      const angle = mesh.rotation.y;
      boxes.push({
        x: mesh.position.x,
        z: mesh.position.z,
        c: Math.cos(angle),
        s: Math.sin(angle),
        width: scale * Math.max(-b.min.x, b.max.x),
        depth: scale * Math.max(-b.min.z, b.max.z),
        height: b.max.y * scale,
      });
    }
  }
  // Segment vs expanded oriented boxes. Constrain the camera boom, leaving
  // free-look around its focus intact. Ignore a box containing the focus
  // itself (Build can deliberately focus the middle of a bench).
  function clearLength(from, to, includeCanopy) {
    const length = direction.subVectors(to, from).length();
    if (!length) return 0;
    direction.divideScalar(length);
    let limit = length;
    function slab(pos, vel, extent) {
      if (Math.abs(vel) < 1e-7) return Math.abs(pos) <= extent;
      const t = -pos / vel,
        r = extent / Math.abs(vel);
      near = Math.max(near, t - r);
      far = Math.min(far, t + r);
      return near <= far;
    }
    let near, far;
    for (const box of boxes) {
      const { x, z, c = 1, s = 0, width = box.radius, depth = box.radius, height } = box;
      const dx = from.x - x,
        dz = from.z - z;
      if (Math.abs(dx) > limit + width + depth + 5 || Math.abs(dz) > limit + width + depth + 5) continue;
      near = -Infinity;
      far = limit;
      if (
        slab(c * dx - s * dz, c * direction.x - s * direction.z, width + margin) &&
        slab(s * dx + c * dz, s * direction.x + c * direction.z, depth + margin) &&
        slab(from.y - floor - height / 2, direction.y, height / 2 + margin) &&
        near > 0
      )
        limit = Math.min(near, limit);
      if (includeCanopy && box.canopy) {
        near = -Infinity;
        far = limit;
        if (
          slab(dx, direction.x, box.canopy) &&
          slab(dz, direction.z, box.canopy) &&
          slab(from.y - floor - height * 0.61, direction.y, height * 0.42) &&
          near > 0
        )
          limit = Math.min(near, limit);
      }
    }
    return limit;
  }
  function separate(p) {
    for (let pass = 0; pass < 4; pass++) {
      for (let i = 0; i < count; i++) {
        const { center, radius } = pose[i];
        offset.subVectors(p, center);
        if (offset.lengthSq() >= radius * radius) continue;
        if (offset.lengthSq() < 1e-10) offset.set(0, 0, 1);
        p.copy(center).addScaledVector(offset.normalize(), radius);
      }
      for (const box of boxes) {
        if (p.y > floor + box.height + margin) continue;
        const { x, z, c = 1, s = 0, width = box.radius, depth = box.radius } = box;
        const dx = p.x - x,
          dz = p.z - z;
        const u = c * dx - s * dz,
          v = s * dx + c * dz;
        const du = width + margin - Math.abs(u),
          dv = depth + margin - Math.abs(v);
        if (du <= 0 || dv <= 0) continue;
        const up = floor + box.height + margin - p.y;
        if (up < Math.min(du, dv)) p.y += up;
        else if (du < dv) {
          const n = u < 0 ? -du : du;
          p.x += c * n;
          p.z -= s * n;
        } else {
          const n = v < 0 ? -dv : dv;
          p.x += s * n;
          p.z += c * n;
        }
      }
      bound(p);
    }
    return p;
  }
  function orbit(target, p, tracking) {
    bound(p);
    if (tracking) {
      const limit = clearLength(target, p, true);
      if (limit < 0.82 && limit < target.distanceTo(p) - 1e-6) {
        // A wall immediately behind the player should move the eye up,
        // never into the avatar or underneath the terrain.
        p.copy(target).addScaledVector(direction, Math.max(0, limit - 0.02));
        p.y += 1.46 * Math.sqrt(1 - (limit / 0.82) ** 2);
      } else p.copy(target).addScaledVector(direction, limit);
    }
    return separate(p);
  }
  function fly(current, destination) {
    bound(destination);
    // Small sweeps also catch a full wheel or keyboard step across a limb.
    delta.subVectors(destination, current);
    const steps = Math.max(1, Math.ceil(delta.length() / 0.09));
    delta.divideScalar(steps);
    for (let i = 0; i < steps; i++) separate(current.add(delta));
    destination.copy(current);
  }
  return { update, orbit, fly };
}
