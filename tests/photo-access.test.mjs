import assert from 'node:assert/strict';
import { test } from 'node:test';
import { historyPhoto, photoPath, validPhotoName } from '../lib/photo-access.ts';

test('existing storage links resolve through owner access', () => {
  const project = 'https://example.supabase.co';
  const old = project + '/storage/v1/object/public/erika-photos/erika-123.webp';
  assert.equal(historyPhoto(old, project), photoPath('erika-123.webp'));
  assert.equal(historyPhoto(photoPath('erika-123.webp'), project), photoPath('erika-123.webp'));
  assert.equal(historyPhoto(null, project), null);
  assert.equal(validPhotoName('../other/image.png'), false);
  assert.equal(validPhotoName('image.svg'), false);
});
