// Copied from the V-VIE app (app/validate.js, branch vie/v1). Keep the two the same.
// Checks data against the small part of JSON Schema that the V-VIE schemas use, then the pathway's own rules.
// A missing value means "unknown"; an empty list means "none".
const typeOf = v => Array.isArray(v) ? 'array' : v === null ? 'null' : Number.isInteger(v) ? 'integer' : typeof v;

export function check(schema, value, at = 'pathway', errors = []) {
  if (schema.enum) {
    if (!schema.enum.includes(value)) errors.push(`${at}: must be one of ${schema.enum.join(', ')}.`);
    return errors;
  }
  const type = typeOf(value);
  if (schema.type !== type && !(schema.type === 'number' && type === 'integer')) return errors.concat(`${at}: must be ${schema.type}.`);
  if (type === 'string') {
    if (value.trim().length < (schema.minLength ?? 0)) errors.push(`${at}: is empty.`);
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) errors.push(`${at}: has the wrong form.`);
  }
  if (schema.minimum !== undefined && value < schema.minimum) errors.push(`${at}: is below ${schema.minimum}.`);
  if (type === 'array') {
    if (value.length < (schema.minItems ?? 0)) errors.push(`${at}: needs at least ${schema.minItems}.`);
    value.forEach((item, i) => { errors = check(schema.items, item, `${at}[${i}]`, errors); });
  }
  if (type === 'object') {
    for (const key of schema.required ?? []) if (!Object.hasOwn(value, key)) errors.push(`${at}.${key}: is missing.`);
    for (const [key, item] of Object.entries(value)) {
      if (Object.hasOwn(schema.properties, key)) errors = check(schema.properties[key], item, `${at}.${key}`, errors);
      else errors.push(`${at}.${key}: is not part of the format.`);
    }
  }
  return errors;
}

const repeated = ids => [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];

export function validatePathway(schema, pathway) {
  const errors = check(schema, pathway);
  if (errors.length) return errors;
  const ids = pathway.elements.map(e => e.id);
  for (const id of repeated(ids)) errors.push(`Element id "${id}" is used twice.`);
  for (const id of repeated(pathway.elements.flatMap(e => (e.measures ?? []).map(m => m.id)))) errors.push(`Measure id "${id}" is used twice.`);
  for (const e of pathway.elements) if (e.essential && !e.fallback) errors.push(`Element "${e.id}" is essential, so it needs a fallback.`);
  if (pathway.kind === 'combined' && !pathway.members) errors.push('A combined pathway needs members.');
  for (const s of pathway.shared ?? []) if (!ids.includes(s.element)) errors.push(`Shared element "${s.element}" is not in the pathway.`);
  if (pathway.publication === 'published' && pathway.elements.some(e => !e.evidence?.length)) errors.push('A published pathway needs evidence listed for every element.');
  return errors;
}
