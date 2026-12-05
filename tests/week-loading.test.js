const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../public/js/week.js'), 'utf8');

function createPage({ fetch, cachedWeek } = {}) {
  const rendered = [];
  const errors = [];
  const sampleLoads = [];
  const context = {
    URLSearchParams,
    window: { location: { search: '', pathname: '/week/test-week' } },
    localStorage: {
      getItem: () => cachedWeek ? JSON.stringify(cachedWeek) : null,
      setItem() {}
    },
    document: { addEventListener() {} },
    fetch,
    console: { warn() {} }
  };

  vm.createContext(context);
  vm.runInContext(source, context);
  context.renderWeek = week => rendered.push(week);
  context.showError = (...args) => errors.push(args);
  context.loadSamplePayload = (...args) => sampleLoads.push(args);

  return { page: context, rendered, errors, sampleLoads };
}

test('preserves cached journal and does not replace it with sample data when API is unavailable', async () => {
  const cachedWeek = { title: 'Cached week' };
  const { page, rendered, errors, sampleLoads } = createPage({
    cachedWeek,
    fetch: async () => { throw new Error('offline'); }
  });

  await page.loadWeek();

  assert.equal(rendered[0].title, 'Cached week');
  assert.equal(errors.length, 0);
  assert.equal(sampleLoads.length, 0);
});

test('shows an unavailable message instead of loading sample data after an API error', async () => {
  const { page, errors, sampleLoads } = createPage({
    fetch: async () => ({ ok: false, status: 503 })
  });

  await page.loadWeek();

  assert.equal(errors[0][1], 'Journal Unavailable');
  assert.equal(sampleLoads.length, 0);
});

test('reports missing real entries without substituting sample data', async () => {
  const { page, errors, sampleLoads } = createPage({
    fetch: async () => ({ ok: false, status: 404 })
  });

  await page.loadWeek();

  assert.equal(errors[0][1], 'Entry Not Found');
  assert.match(errors[0][0], /not found in the archive/);
  assert.equal(sampleLoads.length, 0);
});
