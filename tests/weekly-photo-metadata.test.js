const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { getArchivedPhotoUrl } = require('../lib/turso');

const source = fs.readFileSync(path.join(__dirname, '../public/js/photo-fit.js'), 'utf8');
const context = {
  document: { addEventListener() {}, images: [] },
  window: { addEventListener() {} }
};

vm.createContext(context);
vm.runInContext(source, context);

test('uses the slug and entry position for the archived photo URL', () => {
  const entry = { imageFilename: 'IMG_20261205_174801.jpg' };
  const expectedPath = '/vault/gallery/photos/week-2-in-dumaguete-1.jpg';
  const expectedUrl = `https://cdn.jsdelivr.net/gh/AllensCreations/ElderSalviejo@main${expectedPath}`;

  assert.equal(getArchivedPhotoUrl('week-2-in-dumaguete', entry, 0), expectedUrl);
  assert.equal(context.window.getArchivedPhotoPath('week-2-in-dumaguete', entry, 0), expectedPath);
});

test('uses the saved image format when deriving the archived photo URL', () => {
  const entry = {
    image: 'data:image/jpeg;base64,abc',
    imageFilename: 'original.png'
  };

  assert.equal(
    getArchivedPhotoUrl('week-2', entry, 1),
    'https://cdn.jsdelivr.net/gh/AllensCreations/ElderSalviejo@main/vault/gallery/photos/week-2-2.jpg'
  );
});

test('prefers capture metadata, then filename time, without inventing a time', () => {
  const getTime = context.window.getPhotoCaptureTime;

  assert.equal(getTime({ capturedTime: '17:48:01' }), '5:48 PM PHT');
  assert.equal(getTime({ archivalStamp: 'DEC 05, 2026 • 17:48 PHT' }), '5:48 PM PHT');
  assert.equal(getTime({ capturedDateTime: '2026-12-05T17:48:01Z' }), '5:48 PM PHT');
  assert.equal(getTime({ imageFilename: 'IMG_20261205_174801.jpg' }), '5:48 PM PHT');
  assert.equal(getTime({ time: '9:15 AM' }), '9:15 AM');
  assert.equal(getTime({}), '');
});
