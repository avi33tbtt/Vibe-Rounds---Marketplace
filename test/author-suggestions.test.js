'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { authorSuggestions, load } = require('../scripts/author-suggestions');

const el = (id, extra) => ({ id, version: '0.1.0', name: id, kind: 'observation', anchor: { codes: [{ system: 'http://loinc.org', code: id }] }, ...extra });

test('planted faults are each suggested', () => {
  const code = { codes: [{ system: 'http://loinc.org', code: 'x' }] };
  const list = authorSuggestions({
    elements: [el('a', { anchor: code }), el('b', { anchor: code, name: 'A' }), el('c', { anchor: { codes: [] } }), el('a', { version: '0.2.0', anchor: code })],
    others: [{ id: 't', version: '0.1.0', type: 'trajectory-definition', steps: [{}], dependencies: [{ kind: 'element', id: 'a', version: '0.1.0' }] }],
  });
  const got = list.map(s => `${s.rule}:${s.id}`);
  for (const want of ['thin-pathway:t', 'old-dependency:t', 'shared-code:a, b', 'same-name:a, b', 'unused:b', 'unused:c', 'mapping:c']) assert.ok(got.includes(want), want);
  assert.ok(!got.includes('unused:a'));
});

test('runs on the real content without changing it', () => {
  const data = load();
  const before = JSON.stringify(data);
  assert.ok(Array.isArray(authorSuggestions(data)));
  assert.strictEqual(JSON.stringify(data), before);
});
