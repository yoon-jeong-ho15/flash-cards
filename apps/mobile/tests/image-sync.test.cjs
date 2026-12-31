const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers.cjs');

const { mapSources, cardDataImages } = load('core/imageSync.ts');
const { createCloudSync } = load('../../../packages/shared/src/cloudSync.ts');
const remote = 'https://example.com/image.webp?alt=media&token=a%26b&size=2';
const original = 'data:image/webp;base64,YWJj';

test('mapSources decodes only the actual img src once and leaves other markup verbatim', () => {
  const encoded = remote.replace('&token', '&#38;token').replace('&size', '&amp;size');
  const prefix = `<p>${encoded} &lt;img src="${encoded}"&gt;</p>` +
    `<!-- <img src="${encoded}"> --><textarea><img src="${encoded}"></textarea>` +
    `<div title="<img src='${encoded}'>"></div><source src="${encoded}">`;
  const unchanged = `<img src="${encoded.replace('&amp;size', '&amp;amp;size')}">`;
  const input = `${prefix}<IMG data-src="${encoded}" SRC = '${encoded}' alt="a > b">${unchanged}`;
  const expected = `${prefix}<IMG data-src="${encoded}" SRC = '${original}' alt="a > b">${unchanged}`;

  assert.equal(mapSources(input, source => source === remote ? original : source), expected);
});

test('mapSources preserves the quote style and escapes new attribute values', () => {
  const input = `<img src = '${original}'/><img src=${original} alt="unchanged">`;
  const replacement = `${remote}&label=<a>'"`;
  const escaped = `${remote.replaceAll('&', '&amp;')}&amp;label=&lt;a&gt;`;
  const mapped = mapSources(input, () => replacement);
  assert.equal(mapped, `<img src = '${escaped}&#39;"'/><img src="${escaped}'&quot;" alt="unchanged">`);
  assert.equal(mapSources(mapped, value => {
    assert.equal(value, replacement);
    return value;
  }), mapped);
});

test('cardDataImages finds local images in attachments and img sources, not in text', () => {
  const card = {
    frontImageUrl: 'local-image:front.jpg', backImageUrl: remote, imageUrl: original,
    termRichText: '<p>local-image:text.jpg</p><img src="local-image:term.png">',
    definitionRichText: '<p data-x="local-image:attr.jpg">a</p><img src="local-image:front.jpg">',
  };
  assert.deepEqual(cardDataImages(card), ['local-image:front.jpg', original, 'local-image:term.png']);
});

test('commit refuses a card that still names a local image after prepareCard and sends nothing', async () => {
  const calls = [];
  const sdk = new Proxy({}, { get: (_, name) => () => { calls.push(name); return {}; } });
  const sync = createCloudSync({ sdk, db: () => ({}), currentUid: () => 'a', randomUUID: () => 'v1' });
  const card = { id: 'c', setId: 's', termRichText: '', definitionRichText: '' };
  for (const left of [{ frontImageUrl: 'local-image:a.jpg' }, { definitionRichText: '<img src="local-image:a.jpg">' }]) {
    const results = [];
    await assert.rejects(sync.commit('a', [{ type: 'set', kind: 'cards', item: card, progressChanged: false }], {
      active: () => true, record: async items => { results.push(...items); }, prepareCard: async item => ({ ...item, ...left }),
    }), /이미지 업로드가 완료되지 않았습니다/);
    assert.deepEqual(results, [{ key: 'cards:c', outcome: 'not-sent' }]);
  }
  assert.deepEqual(calls, []);
});
