import { Matrix4, Vector3 } from 'three';

const matrix = new Matrix4();
const point = new Vector3();
const segment = new Vector3();
const closest = new Vector3();

// The camera orbits the unit globe at the world origin. Only test the segment
// up to the marker, so a near-side signal never intersects the surface behind it.
export function pickSignal({ nodesInst, camera, prepared }, x, y, width, height, pointerType) {
  if (!nodesInst || !width || !height) return null;
  let best = null;
  let distance = (pointerType === 'touch' ? 22 : 12) ** 2;
  let depth = Infinity;
  const nodes = prepared?.nodes ?? [];
  for (let i = 0; i < nodesInst.count && i < nodes.length; i++) {
    nodesInst.getMatrixAt(i, matrix);
    point.setFromMatrixPosition(matrix).applyMatrix4(nodesInst.matrixWorld);
    segment.subVectors(point, camera.position);
    const t = -camera.position.dot(segment) / segment.lengthSq();
    if (t > 0 && t < 1 && closest.copy(camera.position).addScaledVector(segment, t).lengthSq() < 1) continue;

    point.project(camera);
    if (Math.abs(point.x) > 1 || Math.abs(point.y) > 1 || Math.abs(point.z) > 1) continue;
    const left = (point.x + 1) * width / 2;
    const top = (1 - point.y) * height / 2;
    const d = (left - x) ** 2 + (top - y) ** 2;
    if (d < distance || (d === distance && point.z < depth)) {
      distance = d;
      depth = point.z;
      best = { left, top, node: nodes[i] };
    }
  }
  return best;
}

export function signalDetails(activity) {
  const path = activity.path?.split(/[?#]/, 1)[0];
  return {
    path: path?.startsWith('/') ? path : undefined,
    device: activity.device && activity.device !== 'Unknown' ? activity.device : undefined,
  };
}

export function mergeDetails(cluster, details) {
  if (cluster.path !== details.path) cluster.path = undefined;
  if (cluster.device !== details.device) cluster.device = undefined;
}

export function tooltipPosition({ left, top }, panel, box) {
  const clamp = (value, max) => Math.max(8, Math.min(value, max - 8));
  const above = top - box.height - 16;
  return {
    left: clamp(left - box.width / 2, panel.width - box.width),
    top: clamp(above >= 8 ? above : top + 16, panel.height - box.height),
  };
}
