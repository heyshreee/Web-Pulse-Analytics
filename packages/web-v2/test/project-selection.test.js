import { expect, test } from 'vitest';
import { resolveProjectSelection } from '../src/context/projectSelection';

const owner = { id: '00000000-0000-4000-8000-000000000001', name: 'Site', isOwner: true };
const shared = { id: '00000000-0000-4000-8000-000000000002', name: 'Shared', isOwner: false };

test('preserves accessible IDs and resolves an unambiguous legacy owner name', () => {
  const list = [owner, shared];
  expect(resolveProjectSelection(list, owner.id)).toBe(owner.id);
  expect(resolveProjectSelection(list, shared.id)).toBe(shared.id);
  expect(resolveProjectSelection(list, owner.name)).toBe(owner.id);
  expect(resolveProjectSelection(list, 'all')).toBe('all');
});

test('stale selections cannot request unavailable projects or collide with names', () => {
  expect(resolveProjectSelection([], owner.id)).toBe('all');
  expect(resolveProjectSelection([owner], shared.id)).toBe('all');
  expect(resolveProjectSelection([{ ...owner, name: shared.id }], shared.id)).toBe('all');
  expect(resolveProjectSelection([shared], shared.name)).toBe('all');
  expect(resolveProjectSelection([owner, { ...owner, id: shared.id }], owner.name)).toBe('all');
  expect(resolveProjectSelection([owner], { id: owner.id })).toBe('all');
});
