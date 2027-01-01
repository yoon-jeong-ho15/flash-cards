const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers.cjs');

const { createEditorImages } = load('editor/editorImages.ts');

const local = 'local-image:a.jpg';
const remote = 'https://example.com/b.png?alt=media&token=1';
const data = { [local]: 'data:image/jpeg;base64,YWJj', [remote]: 'data:image/png;base64,ZGVm' };
const editor = (files = data) => createEditorImages(url => url === local || url === remote || url === 'local-image:gone.jpg', async url => files[url] ?? null);

test('local pictures go out as data URLs and come back as their addresses', async () => {
  const images = editor();
  const html = `<p>앞</p><img src="${local}"><p><img alt="b" src="${remote.replace('&', '&amp;')}"></p>`;
  const prepared = await images.prepare(html);
  assert.equal(prepared.missing, 0);
  assert.equal(prepared.html, `<p>앞</p><img src="${data[local]}"><p><img alt="b" src="${data[remote]}"></p>`);
  assert.equal(images.canonical(prepared.html), html);
});

test('HTML with nothing to read is returned at once', () => {
  const html = `<p>${local}</p><img src="https://example.com/other.jpg">`;
  const prepared = editor().prepare(html);
  assert.equal(prepared instanceof Promise, false);
  assert.deepEqual(prepared, { html, missing: 0 });
});

test('a picture whose original is gone is dropped and counted', async () => {
  const images = editor();
  const gone = '<img alt="a > b" src="local-image:gone.jpg" />';
  const prepared = await images.prepare(`<p>앞${gone}뒤</p><img src="${local}">${gone}<p>끝</p>`);
  assert.deepEqual(prepared, { html: `<p>앞뒤</p><img src="${data[local]}"><p>끝</p>`, missing: 2 });
});

test('a read failure rejects', async () => {
  const images = createEditorImages(() => true, async () => { throw new Error('unreadable'); });
  await assert.rejects(Promise.resolve(images.prepare(`<img src="${local}">`)), /unreadable/);
  await assert.rejects(images.image(local), /unreadable/);
});

test('a single picture is registered; pasted data URLs are left as they are', async () => {
  const images = editor();
  assert.equal(await images.image(local), data[local]);
  assert.equal(await images.image('local-image:gone.jpg'), null);
  assert.equal(await images.image('https://example.com/other.jpg'), 'https://example.com/other.jpg');
  const pasted = '<img src="data:image/png;base64,cGFzdGVk">';
  assert.equal(images.canonical(`<img src="${data[local]}">${pasted}`), `<img src="${local}">${pasted}`);
});
