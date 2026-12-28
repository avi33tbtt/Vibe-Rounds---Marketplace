// Checks every reference set under fhir/reference/<id>/: set.json and its three packs, with version and checksum.
// The files' own manifest checksums are checked by check.js.
const fs = require('fs'), path = require('path'), crypto = require('crypto');

const KINDS = ['units', 'ranges', 'targets'];
const LOINC = /^\d{1,7}-\d$/, UNIT = /^[A-Za-z0-9%\/.\[\]{}*^_+()-]{1,40}$/, VERSION = /^\d+\.\d+\.\d+$/, ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
const COMMON = ['code', 'name', 'population', 'source', 'reviewedBy'];
const FIELDS = { units: [...COMMON, 'from', 'to', 'factor', 'offset'], ranges: [...COMMON, 'unit', 'low', 'high', 'sex', 'ageMin', 'ageMax'], targets: [...COMMON, 'id', 'unit', 'below'] };
const text = (v) => typeof v === 'string' && v.trim() !== '';
const num = Number.isFinite;
const orNull = (test) => (v) => v === null || test(v);
const sameKeys = (o, keys) => o !== null && typeof o === 'object' && Object.keys(o).sort().join() === [...keys].sort().join();

function rowProblems(kind, r) {
  if (!sameKeys(r, FIELDS[kind])) return [`fields must be exactly ${FIELDS[kind].join(', ')}`];
  const out = [];
  const need = (ok, what) => { if (!ok) out.push(what); };
  need(LOINC.test(r.code), 'code must be a LOINC code');
  need(text(r.name) && text(r.population) && text(r.source), 'name, population and source are required');
  need(orNull(text)(r.reviewedBy), 'reviewedBy must be a name or null');
  for (const k of kind === 'units' ? ['from', 'to'] : ['unit']) need(UNIT.test(r[k]), `${k} is not a unit`);
  if (kind === 'units') {
    need(num(r.factor) && r.factor > 0, 'factor must be above 0');
    need(num(r.offset), 'offset must be a number');
    need(r.from !== r.to, 'from and to are the same');
  } else if (kind === 'ranges') {
    need(orNull(num)(r.low) && orNull(num)(r.high) && (r.low !== null || r.high !== null), 'needs a numeric low or high');
    need(r.low === null || r.high === null || r.low < r.high, 'low must be below high');
    need([null, 'M', 'F'].includes(r.sex), 'sex must be M, F or null');
    const age = orNull((v) => Number.isInteger(v) && v >= 0 && v <= 130);
    need(age(r.ageMin) && age(r.ageMax) && (r.ageMin === null || r.ageMax === null || r.ageMin < r.ageMax), 'age band is not valid');
  } else need(ID.test(String(r.id).replace(/_/g, '-')) && num(r.below), 'needs an id and a number');
  return out;
}

// One row per key: a second one would make the answer depend on the order of rows.
const KEY = { units: (r) => [r.code, r.from, r.to], ranges: (r) => [r.code, r.unit, r.sex, r.ageMin, r.ageMax], targets: (r) => [r.id] };

// read(name) returns the bytes of a file in the set's folder, or throws.
function problems(id, read) {
  let set;
  try { set = JSON.parse(read('set.json')); } catch { return ['set.json: missing or not JSON']; }
  const out = [];
  if (!sameKeys(set, ['format', 'id', 'version', 'owner', 'title', 'status', 'basedOn', 'packs'])) return ['set.json: wrong fields'];
  if (set.format !== 'vibe-reference-set/1') out.push('set.json: format must be vibe-reference-set/1');
  if (set.id !== id || !ID.test(id)) out.push('set.json: id must be the folder name');
  if (!VERSION.test(set.version)) out.push('set.json: version must be x.y.z');
  if (!text(set.owner) || !text(set.title)) out.push('set.json: owner and title are required');
  if (!['unreviewed', 'reviewed'].includes(set.status)) out.push('set.json: status must be unreviewed or reviewed');
  if (set.basedOn !== null && !(ID.test(set.basedOn?.id) && VERSION.test(set.basedOn?.version))) out.push('set.json: basedOn must be null or { id, version }');
  if (!sameKeys(set.packs, KINDS)) return [...out, 'set.json: packs must be units, ranges and targets'];
  for (const kind of KINDS) {
    const file = `${kind}.json`, entry = set.packs[kind];
    let bytes, pack;
    try { bytes = read(file); pack = JSON.parse(bytes); } catch { out.push(`${file}: missing or not JSON`); continue; }
    if (entry.file !== file || entry.bytes !== bytes.length || entry.sha256 !== crypto.createHash('sha256').update(bytes).digest('hex')) out.push(`${file}: differs from set.json`);
    if (!sameKeys(pack, ['format', 'set', 'version', 'kind', 'rows']) || pack.format !== 'vibe-reference-pack/1' || pack.set !== id || pack.version !== set.version || pack.kind !== kind || !Array.isArray(pack.rows)) {
      out.push(`${file}: wrong format, set, version or kind`);
      continue;
    }
    const seen = new Set();
    pack.rows.forEach((r, i) => {
      const bad = rowProblems(kind, r);
      out.push(...bad.map((p) => `${file} row ${i + 1}: ${p}`));
      if (bad.length) return;
      const key = JSON.stringify(KEY[kind](r));
      if (seen.has(key)) out.push(`${file} row ${i + 1}: repeats an earlier row`);
      seen.add(key);
      if (set.status === 'reviewed' && !r.reviewedBy) out.push(`${file} row ${i + 1}: a reviewed set needs a reviewer on every row`);
    });
  }
  return out;
}

function check(root) {
  const base = path.join(root, 'fhir/reference');
  const ids = fs.existsSync(base) ? fs.readdirSync(base) : [];
  const found = ids.flatMap((id) => problems(id, (name) => fs.readFileSync(path.join(base, id, name))).map((p) => `${id}/${p}`));
  if (!ids.includes('vibe-rounds')) found.push('the standard set vibe-rounds is missing');
  return { count: ids.length, problems: found };
}

module.exports = { check, problems };

if (require.main === module) {
  const r = check(path.join(__dirname, '..'));
  if (r.problems.length) { console.error(r.problems.join('\n')); process.exit(1); }
  console.log(`${r.count} reference sets OK`);
}
