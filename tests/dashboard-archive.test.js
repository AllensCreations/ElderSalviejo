const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../public/js/index.js'), 'utf8');

function createDashboard() {
  const list = { innerHTML: '' };
  const count = { innerText: '' };
  const context = {
    document: {
      addEventListener() {},
      getElementById(id) {
        return id === 'weeksList' ? list : id === 'displayedCount' ? count : null;
      }
    },
    window: {}
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  return { context, list, count };
}

test('renders subject-first archive rows without image slots', () => {
  const { context, list, count } = createDashboard();
  context.renderWeeks([{
    title: 'Week 2 in Dumaguete',
    rawSubject: 'Weekly Reflection: Week 2',
    sender: 'Elder Salviejo',
    publishedAt: '2026-12-05T00:00:00Z',
    snippet: 'Preparation day study.',
    imageCount: 7,
    verse: { reference: 'Alma 26:12' },
    previewImage: 'https://example.test/photo.jpg',
    entries: [{ image: 'https://example.test/photo.jpg' }]
  }]);

  assert.match(list.innerHTML, /Subject/);
  assert.match(list.innerHTML, /Weekly Reflection: Week 2/);
  assert.match(list.innerHTML, /Week 2 in Dumaguete/);
  assert.match(list.innerHTML, /Elder Salviejo/);
  assert.match(list.innerHTML, /Alma 26:12/);
  assert.doesNotMatch(list.innerHTML, /<img\b|example\.test\/photo/);
  assert.equal(count.innerText, 1);
});
