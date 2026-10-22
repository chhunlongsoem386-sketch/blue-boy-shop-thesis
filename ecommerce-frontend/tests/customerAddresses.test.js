import test from 'node:test';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { addressLabels, addressOptions, changeAddressLocation } from '../src/utils/customerAddresses.js';
import lang from '../src/lang.js';
const address = { province_code: '01', district_code: '0102', commune_code: '010201', village_code: '01020101' };
test('backend artifact is an exact derivation of the authoritative dataset', () => {
  execFileSync(process.execPath, [fileURLToPath(new URL('../scripts-address-locations.mjs', import.meta.url)), '--check']);
});
test('codes render in all languages without changing saved identity', () => {
  const before = JSON.stringify(address);
  for (const locale of ['EN','KH','CN']) {
    assert.ok(addressLabels(address,locale).every(Boolean));
    assert.deepEqual(Object.keys(lang[locale].savedAddresses),Object.keys(lang.EN.savedAddresses));
  }
  assert.notEqual(addressLabels(address,'EN')[3],addressLabels(address,'KH')[3]);
  assert.equal(JSON.stringify(address),before);
});
test('cascade clears exactly the descendant codes and reuses dataset lookup', () => {
  assert.deepEqual(changeAddressLocation(address,'province_code','02'),{province_code:'02',district_code:'',commune_code:'',village_code:''});
  assert.deepEqual(changeAddressLocation(address,'district_code','0103'),{...address,district_code:'0103',commune_code:'',village_code:''});
  assert.deepEqual(changeAddressLocation(address,'commune_code','010202'),{...address,commune_code:'010202',village_code:''});
  assert.ok(addressOptions(address)[3].some(item=>item.code==='01020101'));
});
