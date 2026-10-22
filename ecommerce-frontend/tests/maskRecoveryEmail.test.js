import test from 'node:test';
import assert from 'node:assert/strict';
import { maskRecoveryEmail } from '../src/utils/maskRecoveryEmail.js';
import lang from '../src/lang.js';

test('recognizable prefix with most of the local part hidden and domain intact', () => {
  assert.equal(maskRecoveryEmail('johnsmith@gmail.com'), 'joh******@gmail.com');
  assert.equal(maskRecoveryEmail('customer123@yahoo.com'), 'cus********@yahoo.com');
});
test('short and Unicode local parts never appear in full', () => {
  assert.equal(maskRecoveryEmail('a@example.com'), '***@example.com');
  assert.equal(maskRecoveryEmail('ab@example.com'), '***@example.com');
  assert.equal(maskRecoveryEmail('abc@example.com'), 'a***@example.com');
  assert.equal(maskRecoveryEmail('中文名字@example.com'), '中***@example.com');
});
test('missing or malformed values do not reveal raw input', () => {
  for (const value of [null, undefined, '', 'invalid', '@example.com', 'a@', 'a@b@c']) assert.equal(maskRecoveryEmail(value), '');
});
test('long domains preserved and destination copy present in every language', () => {
  const domain = 'long-subdomain.example.com';
  assert.ok(maskRecoveryEmail('a'.repeat(64)+'@'+domain).endsWith('@'+domain));
  for(const locale of ['EN','KH','CN']) assert.ok(lang[locale].accountRecovery.destinationHint);
});
