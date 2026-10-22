// Derive validation ancestry and notification display labels from one authoritative dataset.
// Run with --check in tests/CI; without it to refresh the backend artifact.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { getProvinceOptions } from './src/data/cambodiaLocations.js';
const source = new URL('./src/data/cambodiaLocations.js', import.meta.url);
const target = new URL('../resources/data/cambodia-location-codes.json', import.meta.url);
const parents = [{}, {}, {}, {}];
function walk(items, level, parent = null) {
  for (const item of items) {
    if (!item.code || Object.hasOwn(parents[level], item.code)) throw new Error('Missing or duplicate location code');
    parents[level][item.code] = parent;
    if (level < 3) walk(item[['districts', 'communes', 'villages'][level]] || [], level + 1, item.code);
  }
}
walk(getProvinceOptions(), 0);
const source_sha256 = createHash('sha256').update(readFileSync(source)).digest('hex');
const children = ['districts', 'communes', 'villages'];
function displayNodes(items, level = 0) {
  return items.map(item => ({
    code: item.code,
    value: item.value,
    labels: Object.fromEntries(['EN', 'KH', 'CN'].filter(lang => typeof item.labels?.[lang] === 'string').map(lang => [lang, item.labels[lang]])),
    ...(level < 3 ? { children: displayNodes(item[children[level]] || [], level + 1) } : {}),
  }));
}
const artifacts = [
  [target, { source_sha256, parents }],
  [new URL('../resources/data/cambodia-locations.json', import.meta.url), { source_sha256, locations: displayNodes(getProvinceOptions()) }],
];
for (const [path, data] of artifacts) {
  const output = JSON.stringify(data, null, 2) + '\n';
  if (process.argv.includes('--check')) {
    if (readFileSync(path, 'utf8') !== output) throw new Error('Location artifact is stale. Run node ecommerce-frontend/scripts-address-locations.mjs from the project root.');
  } else writeFileSync(path, output);
}
if (process.argv.includes('--check')) console.log('Location artifacts match source and complete hierarchy.');
