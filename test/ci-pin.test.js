// Task U1.8: the CCIS pin in the CI file stays one well-formed commit, and the pin-agreement report job stays in place.
// Pure: reads .github/workflows/ci.yml only. Synthetic data only. Not for clinical use.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ci = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');

test('1. there is exactly one CCIS_SHA and it is 40 hex characters', () => {
  const all = [...ci.matchAll(/^[ \t]*CCIS_SHA:[ \t]*(\S+)/gm)];
  assert.equal(all.length, 1);
  assert.match(all[0][1], /^[0-9a-f]{40}$/);
});

test('2. the pin-agreement job exists, is report only, and runs the Studio script on all four checkouts', () => {
  const job = ci.slice(ci.indexOf('\n  pins:'));
  assert.ok(job.length > 0, 'no pins job');
  assert.match(job, /continue-on-error:\s*true/);
  for (const r of ['Clinical-Intelligence-Studio', 'EMR-Enhancer-App', 'Vibe-Rounds---CCIS']) assert.ok(job.includes(r), r);
  assert.match(job, /scripts\/check-pins\.js/);
  for (const o of ['--studio', '--ccis', '--emr', '--marketplace']) assert.ok(job.includes(o), o);
});

test('3. the job that gates pushes does not depend on the report job', () => {
  assert.doesNotMatch(ci, /needs:\s*\[?\s*pins/);
});
