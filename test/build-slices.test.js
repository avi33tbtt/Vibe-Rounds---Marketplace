'use strict';
// S7.11d: the slices beside the fever pathway and chart. Synthetic data only.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { check } = require('../scripts/build-slices');
const { validateSlice } = require('../scripts/slice-schema');
const root = path.join(__dirname, '..');
const slice = id => require(`../slices/${id}/0.1.0.json`);

test('both slices are current and valid; edges are the real fever relations; only the chart has a rhythm', () => {
  assert.deepStrictEqual(check(), []);
  for (const id of ['core.fever-trajectory', 'core.fever-chart']) {
    assert.deepStrictEqual(validateSlice(slice(id)), { ok: true, errors: [] });
    assert.deepStrictEqual(slice(id).edges.map(e => e.id), ['body-temperature-measured-by-form', 'fever-signals-body-temperature', 'fever-signals-fever-trajectory']);
  }
  assert.deepStrictEqual(slice('core.fever-trajectory').requirements, []);
  assert.strictEqual(slice('core.fever-chart').requirements[0].atLeast, 4);
});

test('an altered, missing or orphan slice fails the check', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sl-'));
  for (const p of ['encyclopedia', 'slices', 'index.json']) fs.cpSync(path.join(root, p), path.join(d, p), { recursive: true });
  fs.appendFileSync(path.join(d, 'slices/core.fever-chart/0.1.0.json'), ' ');
  fs.rmSync(path.join(d, 'slices/core.fever-trajectory/0.1.0.json'));
  fs.writeFileSync(path.join(d, 'slices/core.fever-trajectory/9.9.9.json'), '{}');
  const p = check(d).join('\n');
  assert.match(p, /fever-chart.*stale or altered/);
  assert.match(p, /fever-trajectory\/0\.1\.0\.json: slice is missing/);
  assert.match(p, /9\.9\.9\.json: no package/);
});
