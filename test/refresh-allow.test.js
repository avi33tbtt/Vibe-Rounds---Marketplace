// Row G0a: the draft refresh allowlist (ED-192). Pure, in memory. Synthetic data only. Not for clinical use.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { checkImmutable } from '../scripts/check-market.js';

const sha = (t) => createHash('sha256').update(t).digest('hex');
const entry = (path, o = {}) => ({ id: path.split('/')[1], version: '0.1.0', type: 'pathway', path, status: 'draft', checksum: 'sha256:old', references: [], validation: { outcome: 'passed' }, ...o });
const P = 'artefacts/dm/0.1.0.json';
const Q = 'artefacts/ckd/0.1.0.json';
const idx = (entries) => JSON.stringify({ format: 'ccis-market/1', entries });
const base = () => ({ indexText: idx([entry(P), entry(Q)]), files: { [P]: '{"a":1}', [Q]: '{"b":1}' } });
const allow = (o = {}) => [{ path: P, from: sha('{"a":1}'), to: sha('{"a":2}'), reason: 'refresh', ...o }];
const head = (o = {}) => ({ indexText: idx([entry(P, { checksum: 'sha256:new', references: [{ id: 'x' }] }), entry(Q)]), files: { [P]: '{"a":2}', [Q]: '{"b":1}' }, ...o });

test('1 with no allowance a changed file is C2-IMM-CHANGED as before', () => {
  assert.deepEqual(checkImmutable(base(), head()), [{ id: 'C2-IMM-CHANGED', path: P }, { id: 'C2-IMM-ENTRY', path: P }]);
});

test('2 a listed draft file with the right from and to is allowed', () => {
  assert.deepEqual(checkImmutable(base(), head(), allow()), []);
});

test('3 a wrong from gives C2-IMM-REFRESH', () => {
  const r = checkImmutable(base(), head(), allow({ from: sha('{"a":0}') }));
  assert.deepEqual(r.map((x) => x.id), ['C2-IMM-REFRESH', 'C2-IMM-ENTRY']);
});

test('4 a wrong to gives C2-IMM-REFRESH', () => {
  const r = checkImmutable(base(), head({ files: { [P]: '{"a":3}', [Q]: '{"b":1}' } }), allow());
  assert.equal(r[0].id, 'C2-IMM-REFRESH');
  assert.equal(r[0].path, P);
});

test('5 a listed path whose entry is not draft is refused', () => {
  const b = { ...base(), indexText: idx([entry(P, { status: 'released' }), entry(Q)]) };
  const h = head({ indexText: idx([entry(P, { status: 'released', checksum: 'sha256:new' }), entry(Q)]) });
  assert.ok(checkImmutable(b, h, allow()).some((x) => x.id === 'C2-IMM-CHANGED' && x.path === P));
});

test('6 a second changed file that is not listed is still refused', () => {
  const h = head({ files: { [P]: '{"a":2}', [Q]: '{"b":2}' } });
  assert.deepEqual(checkImmutable(base(), h, allow()), [{ id: 'C2-IMM-CHANGED', path: Q }]);
});

test('7 a changed id, version, type or path (or status) in the entry is refused even when listed', () => {
  for (const k of ['id', 'version', 'type', 'status']) {
    const h = head({ indexText: idx([entry(P, { checksum: 'sha256:new', [k]: 'other' }), entry(Q)]) });
    assert.deepEqual(checkImmutable(base(), h, allow()), [{ id: 'C2-IMM-ENTRY', path: P }], k);
  }
  const moved = head({ indexText: idx([entry('artefacts/dm/0.1.1.json'), entry(Q)]) });
  assert.deepEqual(checkImmutable(base(), moved, allow()), [{ id: 'C2-IMM-ENTRY', path: P }]);
});

test('8 deleting a listed file is still C2-IMM-DELETED', () => {
  const h = head({ files: { [Q]: '{"b":1}' } });
  assert.deepEqual(checkImmutable(base(), h, allow()).map((x) => x.id), ['C2-IMM-DELETED', 'C2-IMM-ENTRY']);
});
