'use strict';
// Encyclopedia chunk 4.5: dependency and compatibility check. PROTOTYPE. Synthetic data only. Not for clinical use.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { checkDependencies } = require('../scripts/check-dependencies');

const root = path.join(__dirname, '..');
const real = () => JSON.parse(fs.readFileSync(path.join(root, 'encyclopedia', 'index.json'), 'utf8')).entries;
const e = (id, type, version, status, deps = []) => ({ id, type, version, status, dependencies: deps.map(([i, v]) => ({ id: i, version: v })) });
const rules = r => [...r.errors, ...r.warnings, ...r.notes].map(x => x.rule).sort();

test('the real encyclopedia has no errors; dependents are listed', () => {
  const r = checkDependencies(real());
  assert.deepStrictEqual(r.errors, []);
  assert.ok(r.dependents['core.fever@0.1.0'].includes('core.fever-trajectory@0.1.0'));
  assert.ok(r.dependents['core.vitals-form@0.1.0'].includes('core.fever-trajectory@0.1.0'));
});

test('a form depending on a form, and an element depending on a form, are both layer errors', () => {
  const r = checkDependencies([e('a.el', 'encyclopedia-element', '0.1.0', 'draft', [['a.form', '0.1.0']]), e('a.form', 'form', '0.1.0', 'draft', [['b.form', '0.1.0']]), e('b.form', 'form', '0.1.0', 'draft')]);
  assert.deepStrictEqual(rules(r), ['layer', 'layer']);
});

test('missing dependency, cycle, unknown type, review order, deprecated and newer version are each reported', () => {
  assert.deepStrictEqual(rules(checkDependencies([e('x', 'form', '0.1.0', 'draft', [['gone', '0.1.0']])])), ['missing']);
  assert.ok(rules(checkDependencies([e('a', 'form', '0.1.0', 'draft', [['b', '0.1.0']]), e('b', 'form', '0.1.0', 'draft', [['a', '0.1.0']])])).includes('cycle'));
  assert.deepStrictEqual(rules(checkDependencies([e('m', 'mystery', '0.1.0', 'draft', [['el', '0.1.0']]), e('el', 'encyclopedia-element', '0.1.0', 'draft')])), ['layer']);
  const base = [e('el', 'encyclopedia-element', '0.1.0', 'draft')];
  assert.deepStrictEqual(rules(checkDependencies([...base, e('f', 'form', '0.1.0', 'reviewed', [['el', '0.1.0']])])), ['review-order']);
  const dep = checkDependencies([e('el', 'encyclopedia-element', '0.1.0', 'deprecated'), e('f', 'form', '0.1.0', 'draft', [['el', '0.1.0']])]);
  assert.deepStrictEqual(rules(dep), ['deprecated']);
  const nw = checkDependencies([e('el', 'encyclopedia-element', '0.1.0', 'draft'), e('el', 'encyclopedia-element', '0.2.0', 'draft'), e('f', 'form', '0.1.0', 'draft', [['el', '0.1.0']])]);
  assert.deepStrictEqual(rules(nw), ['newer-version']);
  assert.match(nw.notes[0].message, /el 0.2.0 exists/);
});

test('command line: exits 0 on the real files; --json is valid', () => {
  const run = (...a) => spawnSync(process.execPath, [path.join(root, 'scripts', 'check-dependencies.js'), ...a], { encoding: 'utf8' });
  const ok = run('--strict');
  assert.strictEqual(ok.status, 0);
  assert.match(ok.stdout, /0 errors, 0 warnings/);
  assert.deepStrictEqual(JSON.parse(run('--json').stdout).errors, []);
});
