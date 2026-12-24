import { expect, test } from 'vitest';
import { InstancedMesh, Matrix4, PerspectiveCamera } from 'three';
import { mergeDetails, pickSignal, signalDetails, tooltipPosition } from '../src/components/dashboard/globeSignals';

function scene(positions, distance = 4) {
  const camera = new PerspectiveCamera(45, 1, 0.1, 100);
  camera.position.z = distance;
  camera.updateMatrixWorld();
  const nodesInst = new InstancedMesh(undefined, undefined, positions.length);
  const nodes = positions.map(([x, z], i) => {
    nodesInst.setMatrixAt(i, new Matrix4().makeTranslation(x, 0, z));
    return { key: String(i) };
  });
  return { nodesInst, camera, prepared: { nodes } };
}

test.each([2.1, 4, 8])('signal tolerance is 12 CSS pixels at camera distance %s', distance => {
  const s = scene([[0, 1.02]], distance);
  expect(pickSignal(s, 212, 200, 400, 400)?.node.key).toBe('0');
  expect(pickSignal(s, 212.1, 200, 400, 400)).toBeNull();
});

test('touch accepts a 22 px radius and still rejects occluded signals', () => {
  const s = scene([[0, -1.02], [0, 1.02]]);
  expect(pickSignal(s, 222, 200, 400, 400, 'touch').node.key).toBe('1');
  expect(pickSignal(s, 223, 200, 400, 400, 'touch')).toBeNull();
  expect(pickSignal(s, 222, 200, 400, 400, 'mouse')).toBeNull();
  s.nodesInst.count = 1;
  expect(pickSignal(s, 200, 200, 400, 400, 'touch')).toBeNull();
});

test('only visible rendered signals compete for the nearest target', () => {
  const s = scene([[0, -1.02], [0.05, 1.02], [0.01, 1.02]]);
  expect(pickSignal(s, 200, 200, 400, 400).node.key).toBe('2');
  s.nodesInst.count = 2;
  expect(pickSignal(s, 200, 200, 400, 400).node.key).toBe('1');
  s.nodesInst.count = 1;
  expect(pickSignal(s, 200, 200, 400, 400)).toBeNull();
});

test('signals expose only shared device and route without query or fragment', () => {
  const cluster = signalDetails({ path: '/docs?a=1', device: 'Mobile' });
  mergeDetails(cluster, signalDetails({ path: '/docs#anchor', device: 'Mobile' }));
  expect(cluster).toEqual({ path: '/docs', device: 'Mobile' });
  mergeDetails(cluster, signalDetails({ path: '/pricing' }));
  mergeDetails(cluster, signalDetails({ path: '/docs', device: 'Mobile' }));
  expect(cluster).toEqual({ path: undefined, device: undefined });
  expect(signalDetails({ device: 'Unknown' }).device).toBeUndefined();
});

test('tooltip flips and stays inset at all panel corners', () => {
  for (const left of [0, 320]) for (const top of [0, 380]) {
    const pos = tooltipPosition({ left, top }, { width: 320, height: 380 }, { width: 208, height: 110 });
    expect(pos.left).toBe(left ? 104 : 8);
    expect(pos.top).toBe(top ? 254 : 16);
  }
});
