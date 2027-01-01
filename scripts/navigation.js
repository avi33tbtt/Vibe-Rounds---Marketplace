// Writes fhir/navigation.json: disease (A to Z) -> journey stage -> form -> connected analytics, then independent analytics.
// Built from fhir/, emr/, catalog.json and the hand-kept navigation-forms.json (disease and stage of each form).
// Run after changing content: node scripts/catalog-diseases.js && node scripts/navigation.js && node scripts/update-checksums.js
// --check writes nothing and fails if the file is out of date.
const fs = require('fs'), path = require('path');

const STAGES = [
  ['first-visit', 'First visit'], ['follow-up', 'Follow-up or review visit'], ['monitoring', 'Monitoring'],
  ['yearly-review', 'Yearly review'], ['other', 'Other forms']
];

function build(root) {
  const full = (p) => path.join(root, p);
  const has = (p) => fs.existsSync(full(p));
  const read = (p) => JSON.parse(fs.readFileSync(full(p), 'utf8'));
  const names = (d) => (has(d) ? fs.readdirSync(full(d)).sort() : []);
  const json = (d) => names(d).filter((f) => f.endsWith('.json')).map((f) => ({ id: f.slice(0, -5), path: `${d}/${f}`, body: read(`${d}/${f}`) }));
  const byTitle = (a, b) => a.title.localeCompare(b.title, 'en', { sensitivity: 'base' }) || a.id.localeCompare(b.id, 'en');
  const uniq = (list) => [...new Map(list.map((a) => [a.path || `${a.scope}/${a.id}`, a])).values()].sort(byTitle);

  const catalog = read('catalog.json');
  const entries = new Map(catalog.sections.flatMap((s) => s.groups.flatMap((g) => g.scopes.flatMap((sc) => sc.entries.map((e) => [e.key, { ...e, group: g.id, scope: sc.id }])))));
  const builtIn = (scope, id, disease, owner) => ({ id, scope, title: entries.get(`fhir/analytics/${scope}/${id}`)?.title || (disease ? `${disease}: ${id.slice(owner.length + 1).replace(/[-_]/g, ' ')}` : id) });

  const pathways = new Map(json('fhir/case/pathways').map((p) => [p.body.key, p]));
  const profiles = new Map(json('fhir/case/profiles').map((p) => [p.id, p]));
  const modules = new Map(json('fhir/cohort/modules').map((m) => [m.id, m]));
  const care = new Map(json('fhir/pathways').map((p) => [p.id, p.path]));

  // Each disease's install files and its own built-in analytics. Analytics no disease owns are general.
  const diseases = new Map();
  for (const d of catalog.diseases) {
    const own = { case: [], cohort: [] }, install = { case: null, cohort: null };
    if (profiles.has(d.id)) {
      const profile = profiles.get(d.id), pathway = pathways.get(profile.body.template);
      install.case = { pathway: pathway?.path || null, profile: profile.path };
      for (const key of d.case?.entries || []) if (entries.get(key)?.group === 'analytics') own.case.push(builtIn('case', entries.get(key).id, d.title, d.id));
    }
    if (modules.has(d.id)) {
      const m = modules.get(d.id), rules = `fhir/cohort/modules/rules/${d.id}.rules.json`;
      install.cohort = { module: m.path, ...(has(rules) ? { rules } : {}) };
      const ids = [...(m.body.analytics || []).map((a) => `${d.id.replaceAll('-', '_')}_${typeof a === 'string' ? a : a.id}`),
        ...(d.cohort?.entries || []).map((k) => entries.get(k).id)];
      own.cohort = ids.map((id) => builtIn('cohort', id, d.title, d.id));
    }
    diseases.set(d.id, { id: d.id, title: d.title, install, carePathway: care.get(d.id) || null, own, published: [], forms: new Map() });
  }

  // A case pathway step that belongs to a disease (named <disease>-...) and is not in the catalog is that disease's analytic.
  const ownedIds = new Set([...diseases.values()].flatMap((d) => d.own.case.map((a) => a.id)));
  const general = new Map([...entries.values()].filter((e) => e.group === 'analytics' && e.scope === 'case' && !ownedIds.has(e.id)).map((e) => [e.id, builtIn('case', e.id)]));
  for (const d of diseases.values()) {
    const file = d.install.case?.pathway;
    for (const step of file ? read(file).steps : []) {
      if (ownedIds.has(step.analytic) || general.has(step.analytic)) continue;
      if (step.analytic.startsWith(`${d.id}-`)) { d.own.case.push(builtIn('case', step.analytic, d.title, d.id)); ownedIds.add(step.analytic); }
      else general.set(step.analytic, builtIn('case', step.analytic));
    }
  }

  const published = json('fhir/analytics').map(({ path: p, body: r }) => ({ id: r.id, scope: r.scope, title: r.title, path: p, requires: r.requires, disease: r.disease, form: r.form }));
  const plain = ({ id, scope, title, path: p }) => ({ id, scope, title, ...(p ? { path: p } : {}) });
  const generalPublished = [];
  for (const a of published) {
    const d = diseases.get(a.requires) || [...diseases.values()].find((x) => x.title.toLowerCase() === String(a.disease).toLowerCase());
    (d ? d.published : generalPublished).push(a);
  }

  // Forms: a Studio package (fhir/forms) and the EMR versions (emr/manifest.json) with one id are one form.
  const forms = new Map();
  const form = (id) => forms.get(id) || forms.set(id, { id, title: id, package: null, emr: [], links: null }).get(id);
  for (const id of names('fhir/forms')) {
    const m = read(`fhir/forms/${id}/manifest.json`), q = read(`fhir/forms/${id}/questionnaire.json`);
    Object.assign(form(id), { title: q.title || id, package: { path: `fhir/forms/${id}/manifest.json`, version: m.version }, links: m.links || null });
  }
  for (const f of has('emr/manifest.json') ? read('emr/manifest.json').files : []) {
    const target = form(f.id);
    if (!target.package) target.title = read(f.path).title || f.id;
    target.emr.push({ path: f.path, version: f.version });
  }
  const emrLinks = has('emr/links.json') ? read('emr/links.json').forms : [];

  const placement = read('navigation-forms.json');
  const connected = new Set();   // analytics shown under at least one form
  const unplaced = [];
  const mark = (list) => { list.forEach((a) => connected.add(a.path || `${a.scope}/${a.id}`)); return list; };
  for (const f of [...forms.values()].sort(byTitle)) {
    const linked = emrLinks.filter((l) => l.id === f.id && f.emr.some((v) => v.version === l.version)).flatMap((l) => l.analytics);
    const named = published.filter((a) => a.form === f.id || linked.includes(a.path));
    const side = (scope, disease) => uniq([...(diseases.get(disease)?.own[scope] || []), ...named.filter((a) => a.scope === scope)].map(plain));
    const node = { id: f.id, title: f.title, package: f.package, emr: f.emr,
      connected: { case: mark(side('case', f.links?.case?.profile)), cohort: mark(side('cohort', f.links?.cohort?.module)) } };
    const place = placement[f.id];
    const d = diseases.get(place?.disease);
    if (!d) { unplaced.push(node); continue; }
    if (!STAGES.some(([s]) => s === place.stage)) throw new Error(`${f.id}: unknown stage ${place.stage}`);
    d.forms.set(place.stage, [...(d.forms.get(place.stage) || []), node]);
  }

  const independent = (list) => uniq(list.filter((a) => !connected.has(a.path || `${a.scope}/${a.id}`)).map(plain));
  const other = (d) => names(d).filter((f) => f.endsWith('.json')).map((f) => `${d}/${f}`);
  return {
    format: 'vibe-market-navigation/1',
    notice: 'Prototype. Synthetic data only. Not for clinical use. Generated by scripts/navigation.js; do not edit.',
    stages: STAGES.map(([id, title]) => ({ id, title })),
    diseases: [...diseases.values()].sort(byTitle).map((d) => ({
      id: d.id, title: d.title, install: d.install, carePathway: d.carePathway,
      stages: STAGES.filter(([id]) => d.forms.has(id)).map(([id, title]) => ({ id, title, forms: d.forms.get(id) })),
      independent: Object.fromEntries(['case', 'cohort'].map((s) => [s, independent([...d.own[s], ...d.published.filter((a) => a.scope === s)])]))
    })),
    general: {
      forms: unplaced,
      case: independent([...general.values(), ...generalPublished.filter((a) => a.scope === 'case')]),
      cohort: independent(generalPublished.filter((a) => a.scope === 'cohort')),
      carePathways: [...care].filter(([id]) => !diseases.has(id)).map(([, p]) => p),
      capabilities: other('fhir/capabilities'),
      designs: other('fhir/designs'),
      referenceSets: names('fhir/reference').map((s) => `fhir/reference/${s}/set.json`).filter(has)
    }
  };
}

const text = (root) => `${JSON.stringify(build(root), null, 1)}\n`;
module.exports = { build, text, STAGES };
if (require.main === module) {
  const root = path.join(__dirname, '..'), file = path.join(root, 'fhir/navigation.json'), next = text(root);
  if (process.argv.includes('--check')) {
    if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== next) { console.error('fhir/navigation.json is out of date: run node scripts/navigation.js && node scripts/update-checksums.js'); process.exit(1); }
    console.log('navigation OK');
  } else { fs.writeFileSync(file, next); console.log('fhir/navigation.json written'); }
}
