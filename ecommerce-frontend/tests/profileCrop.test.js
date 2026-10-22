import test from 'node:test';
import assert from 'node:assert/strict';
import { cropBounds } from '../src/utils/profileCrop.js';
import lang from '../src/lang.js';

test('landscape can select a subject on either edge without empty pixels', () => {
  const left = cropBounds(1200, 600, { zoom: 2, x: -100, y: 300 });
  const right = cropBounds(1200, 600, { zoom: 2, x: 1400, y: 300 });
  assert.equal(left.left, 0);
  assert.equal(right.left + right.size, 1200);
  assert.equal(left.size, 300);
});
test('portrait can reach top and bottom and zoom stays between 1 and 4', () => {
  const top = cropBounds(600, 1200, { zoom: -1, x: 300, y: -100 });
  const bottom = cropBounds(600, 1200, { zoom: 10, x: 300, y: 2000 });
  assert.equal(top.top, 0); assert.equal(top.zoom, 1);
  assert.equal(bottom.top + bottom.size, 1200); assert.equal(bottom.zoom, 4);
});
test('zooming back out keeps crop inside source bounds', () => {
  const view = cropBounds(600, 600, { zoom: 1, x: 500, y: 50 });
  assert.equal(view.left, 0); assert.equal(view.top, 0); assert.equal(view.size, 600);
});
test('crop translations exist in all supported languages', () => {
  for (const locale of ['EN','KH','CN']) for (const key of ['profileCropTitle','profileCropHint','profileCropZoom','profileCropReset','profileCropChooseDifferent','profileCropUpload']) assert.ok(lang[locale][key]);
});
