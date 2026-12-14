'use strict';
// S34.08b: the Cohort rule pack (vibe-cohort-rules/1) travels as a SECOND file beside a version 2 disease-module body, role `disease-rules`.
// PROTOTYPE. Synthetic data only. Not for clinical use. Shape: Cohort docs/PACKAGE_MAPPING.md section 3.
// Readers that pick files by role (build-catalog, build-install-list) ask for `form`, `package` or `disease-module`, so they ignore this role (test/cohort-rules-file.test.js).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROLE = 'disease-rules';
const BODY_V2 = 'vibe-rounds-disease-module/2';
const PACK_SCHEMA = 'vibe-cohort-rules/1';
const checksum = (bytes) => 'sha256:' + crypto.createHash('sha256').update(bytes).digest('hex');
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// Where the pack of module <key> sits, in a Cohort checkout (srcDir = its disease-modules/) and here.
const sourceRel = (key) => `disease-modules/rules/${key}.rules.json`;
const destRel = (key) => `fhir/cohort/modules/rules/${key}.rules.json`;

// Does this body need a pack? A version 2 body that is not a combined profile (`includes`) does.
function needsPack(body) { return isObj(body) && body.schema === BODY_V2 && body.includes === undefined; }

// Check a body and the bytes of its pack (or undefined) before the pair is carried. Returns [] or the reasons, in words.
function check(key, body, packBytes) {
  const out = [];
  if (!needsPack(body)) { if (packBytes !== undefined) out.push(`${key}: a rule pack is present but the module is not a version 2 body that takes one`); return out; }
  const pin = body.rules;
  if (!isObj(pin) || typeof pin.checksum !== 'string') return [`${key}: a version 2 body must pin its rule pack (rules: { id, version, checksum })`];
  if (packBytes === undefined) return [`${key}: rule pack "${pin.id}" is missing`];
  if (checksum(packBytes) !== pin.checksum) out.push(`${key}: rule pack "${pin.id}" differs from the checksum pinned in the module`);
  let pack; try { pack = JSON.parse(packBytes.toString('utf8')); } catch (e) { return [...out, `${key}: rule pack is not valid JSON`]; }
  if (!isObj(pack) || pack.schema !== PACK_SCHEMA) out.push(`${key}: rule pack schema must be "${PACK_SCHEMA}"`);
  else if (pack.id !== pin.id || pack.version !== pin.version) out.push(`${key}: rule pack id or version differs from the one pinned in the module`);
  return out;
}

// What the importer reads from a Cohort checkout: null when the module has no pack (version 1), otherwise { path, bytes }. Throws with every reason.
function readFromCheckout(coDir, key, body) {
  const p = path.join(coDir, sourceRel(key));
  const bytes = fs.existsSync(p) ? fs.readFileSync(p) : undefined;
  const why = check(key, body, bytes);
  if (why.length) throw new Error(why.join('; '));
  return bytes === undefined ? null : { path: sourceRel(key), bytes };
}

// Join a version 2 body with its pack bytes into the version 1 shape (thresholds, windowDays, control.bands), for readers that want numbers.
// Same rules as the Cohort loader's join, in the part the Marketplace needs; refuses in words, never fills a default.
function join(key, body, packBytes) {
  const why = check(key, body, packBytes);
  if (why.length) throw new Error(why.join('; '));
  if (!needsPack(body)) return JSON.parse(JSON.stringify(body));
  const pack = JSON.parse(packBytes.toString('utf8'));
  const out = JSON.parse(JSON.stringify(body));
  delete out.rules;
  out.schema = 'vibe-rounds-disease-module/1';
  out.thresholds = pack.thresholds;
  const windows = isObj(pack.windows) ? pack.windows : {};
  (out.monitoring || []).forEach((m, i) => {
    if (!Object.prototype.hasOwnProperty.call(windows, m.window)) throw new Error(`${key}: monitoring[${i}] names a window the rule pack does not hold`);
    m.windowDays = windows[m.window]; delete m.window;
  });
  if (isObj(out.control)) out.control.bands = pack.bandLabels;
  return out;
}

module.exports = { ROLE, BODY_V2, PACK_SCHEMA, checksum, sourceRel, destRel, needsPack, check, readFromCheckout, join };
