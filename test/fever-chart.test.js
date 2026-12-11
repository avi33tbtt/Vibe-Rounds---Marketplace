'use strict';
// S7.11c: the 6 hourly fever chart declares its data needs. Synthetic data only.
const test = require('node:test');
const assert = require('node:assert');
const { validateTrajectory } = require('../scripts/trajectory-schema');
const chart = require('../encyclopedia/trajectory-definition/core.fever-chart/0.1.0.json');
const list = require('../install-list.json');

test('draft chart: valid, asks for 4 temperatures in 24 hours every 6 hours, listed for VCF', () => {
  assert.deepStrictEqual(validateTrajectory(chart), { ok: true, errors: [] });
  assert.strictEqual(chart.status, 'draft');
  assert.deepStrictEqual(chart.requirements, [{ element: 'core.body-temperature', atLeast: 4, everyHours: 6, withinHours: 24 }]);
  const e = list.entries.find(x => x.id === 'core.fever-chart');
  assert.deepStrictEqual([e.kind, e.fits, e.status], ['pathway', ['vcf'], 'draft']);
});

test('a bad requirement is refused', () => {
  for (const bad of [[], [{ element: 'core.fever-x', atLeast: 4 }], [{ element: 'core.body-temperature', atLeast: 0 }],
    [{ element: 'core.body-temperature', atLeast: 4, everyHours: -1 }], [chart.requirements[0], chart.requirements[0]]])
    assert.strictEqual(validateTrajectory({ ...chart, requirements: bad }).ok, false, JSON.stringify(bad));
});
