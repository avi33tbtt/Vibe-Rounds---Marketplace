'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('child_process');
const path = require('path');
const { validateSlice, FORMAT } = require('../scripts/slice-schema');

test('the selftest of the slice schema passes', () => {
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'slice-schema.js'), '--selftest'], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stdout);
  assert.ok(!/FAIL/.test(r.stdout));
});

test('a slice that is not an object, or has the wrong format, is refused', () => {
  assert.strictEqual(validateSlice(null).ok, false);
  assert.strictEqual(validateSlice({}).ok, false);
  assert.match(validateSlice({ format: 'x' }).errors.join(' '), new RegExp(FORMAT));
});
