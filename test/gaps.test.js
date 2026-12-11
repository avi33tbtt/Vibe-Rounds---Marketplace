'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { runSlice } = require('../scripts/slice-e2e');

const text = fs.readFileSync(path.join(__dirname, '..', 'docs', 'GAPS.md'), 'utf8');
const rows = text.split('\n').filter(l => /^\| \d+ \|/.test(l));

test('every gap in docs/GAPS.md names a row or says plainly that it has none', () => {
  assert.ok(rows.length >= 10);
  for (const r of rows) {
    const last = r.split('|').filter(c => c.trim()).pop();
    assert.ok(/S\d+\.\d+/.test(last) || /no row|not scheduled/i.test(last), r.slice(0, 60));
  }
});

test('every step the run reports as NOT REAL is named in the gap list, and the doc says nothing is reviewed', () => {
  for (const id of runSlice().notReal) assert.ok(text.includes(`\`${id}\``), id);
  assert.match(text, /Nothing here is reviewed/);
  assert.match(text, /never checked against a LOINC, SNOMED CT or RxNorm release/);
});
