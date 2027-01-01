const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const esbuild = require('esbuild');
const { JSDOM } = require('jsdom');
const React = require('react');
const { act } = React;
const { tick } = require('./helpers.cjs');

const source = esbuild.buildSync({
  entryPoints: [path.resolve(__dirname, '../src/editor/RichText.tsx')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  write: false,
  external: [
    'react', 'react-native', 'react-native-webview', '../platform/runtime', '../platform/appearance',
    '../ui/kit', '../ui/theme', '../ui/Typography', './document.generated',
  ],
}).outputFiles[0].text;

const missing = '사진 원본을 찾을 수 없어 뺐습니다';
const ref = name => `local-image:${name}.jpg`;
const data = name => `data:image/jpeg;base64,${Buffer.from(name).toString('base64')}`;
const img = url => `<img src="${url}">`;

/** A RichText over a WebView that records its commands. Pictures are read when the test says so. */
function fixture(t, initial) {
  const dom = new JSDOM('<div id="app"></div>');
  const previous = { window: globalThis.window, document: globalThis.document };
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const { createRoot } = require('react-dom/client');

  const sent = [];
  const reads = new Map();
  const alerts = [];
  const errors = [];
  const changes = [];
  const timers = new Map();
  const listeners = new Set();
  let nextTimer = 0;
  let web;
  let mounts = 0;
  let state = { imageNames: {} };
  let props = { editable: true, onChange: html => changes.push(html), ...initial };
  const handle = React.createRef();
  const store = {
    isLocalImage: url => url.startsWith('local-image:'),
    loadImage: url => {
      if (!reads.has(url)) reads.set(url, Promise.withResolvers());
      return reads.get(url).promise;
    },
  };
  const WebView = React.forwardRef(function WebView(webProps, webRef) {
    web = webProps;
    React.useImperativeHandle(webRef, () => ({
      injectJavaScript: script => {
        const [, command] = script.match(/^window\.nativeReceive\((.*)\);true;$/s);
        sent.push(JSON.parse(command));
      },
      reload: () => {},
    }), []);
    React.useEffect(() => { mounts++; }, []);
    return null;
  });
  const passthrough = ({ children }) => React.createElement('div', null, children);
  const mocks = {
    react: React,
    'react-native': { View: passthrough, ActivityIndicator: () => React.createElement('progress') },
    'react-native-webview': { WebView },
    '../platform/runtime': {
      store,
      useStore: () => React.useSyncExternalStore(listener => { listeners.add(listener); return () => listeners.delete(listener); }, () => state),
    },
    '../platform/appearance': { useAppearance: () => ({ questionSize: 20, answerSize: 16, uiScale: 1 }) },
    '../ui/kit': { showDialog: (_title, message) => alerts.push(message), showError: error => errors.push(error.message) },
    '../ui/theme': { useUI: () => ({ dark: false, colors: {} }) },
    '../ui/Typography': { Text: passthrough },
    './document.generated': { editorDocument: '<html lang="ko"><body></body></html>' },
  };
  const module = { exports: {} };
  new Function('require', 'module', 'exports', 'setTimeout', 'clearTimeout', source)(
    name => mocks[name] ?? require(name), module, module.exports,
    (callback, delay) => { timers.set(++nextTimer, { callback, delay }); return nextTimer; },
    id => timers.delete(id),
  );
  let root = createRoot(dom.window.document.getElementById('app'));
  const render = () => act(() => root.render(React.createElement(module.exports.RichText, { ...props, ref: handle })));
  const stop = () => { if (root) act(() => root.unmount()); root = null; };
  t.after(() => {
    stop();
    dom.window.close();
    Object.assign(globalThis, previous);
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  });
  render();
  const emit = event => act(async () => { web.onMessage({ nativeEvent: { data: JSON.stringify(event) } }); await tick(); });
  return {
    sent, alerts, errors, changes, timers, handle, stop, emit,
    /** The content commands, without the appearance ones. */
    content: () => sent.filter(({ type }) => type !== 'appearance').map(({ type, html, url }) => [type, html ?? url]),
    ready: () => emit({ type: 'ready' }),
    set: next => { props = { ...props, ...next }; render(); },
    setNames: imageNames => act(() => { state = { imageNames }; listeners.forEach(listener => listener()); }),
    read: (name, value = data(name)) => act(async () => { reads.get(ref(name)).resolve(value); await tick(); }),
    failRead: name => act(async () => { reads.get(ref(name)).reject(new Error('unreadable')); await tick(); }),
    failLoad: () => act(() => web.onError()),
    crash: () => act(() => web.onContentProcessDidTerminate()),
    killRenderer: () => act(() => web.onRenderProcessGone?.({ nativeEvent: { didCrash: false } })),
    insert: name => act(async () => { handle.current.insertImage(ref(name)); await tick(); }),
    /** Starts getHTML and tells how it ended, if it did. */
    get: async () => {
      const result = {};
      handle.current.getHTML().then(html => { result.html = html; }, error => { result.error = error.message; });
      await tick();
      return result;
    },
    /** Answers the latest `get`. */
    answer: html => emit({ type: 'value', id: sent.findLast(({ type }) => type === 'get').id, html }),
    loading: () => dom.window.document.querySelector('progress') !== null,
    text: () => dom.window.document.body.textContent,
    mounts: () => mounts,
  };
}

test('the editor opens once, only after its pictures are read', async t => {
  const h = fixture(t, { html: `<p>A</p>${img(ref('a'))}` });
  assert.deepEqual(await h.get(), { error: '편집기를 불러오는 중입니다. 잠시 후 다시 시도해 주세요.' });
  await h.ready();
  assert.deepEqual(h.sent, []);
  assert.equal(h.loading(), true);
  const result = await h.get();
  assert.deepEqual(h.sent, []);

  await h.read('a');
  assert.equal(h.loading(), false);
  assert.deepEqual(h.content(), [['init', `<p>A</p>${img(data('a'))}`], ['get', undefined]]);
  assert.equal(h.sent[0].editable, true);
  await h.answer(`<p>A!</p>${img(data('a'))}`);
  assert.deepEqual(result, { html: `<p>A!</p>${img(ref('a'))}` });
});

test('content without local pictures is sent at once', async t => {
  const h = fixture(t, { html: '<p>A</p>', editable: false });
  await h.ready();
  h.set({ html: '<p>B</p>' });
  assert.deepEqual(h.content(), [['init', '<p>A</p>'], ['set', '<p>B</p>']]);
});

test('content replaced while the editor opens is what it opens with', async t => {
  const h = fixture(t, { html: img(ref('a')) });
  await h.ready();
  h.set({ html: '<p>B</p>' });
  assert.deepEqual(h.content(), [['init', '<p>B</p>']]);
  await h.read('a');
  assert.deepEqual(h.content(), [['init', '<p>B</p>']]);
});

test('pictures read too late do not replace newer content', async t => {
  const h = fixture(t, { html: '<p>start</p>' });
  await h.ready();
  h.set({ html: img(ref('a')) });
  h.set({ html: img(ref('b')) });
  await h.read('b');
  await h.read('a');
  assert.deepEqual(h.content().slice(1), [['set', img(data('b'))], ['get', undefined]]);
});

test('while new content is on its way, old edits are dropped and getHTML waits', async t => {
  const h = fixture(t, { html: '<p>A</p>' });
  await h.ready();
  h.set({ html: `<p>B</p>${img(ref('b'))}` });
  await h.emit({ type: 'change', html: '<p>A edited</p>' });
  assert.deepEqual(h.changes, []);
  const result = await h.get();
  assert.equal(h.sent.some(({ type }) => type === 'get'), false);
  assert.equal(h.timers.size, 0);
  await h.read('b');
  assert.deepEqual(h.content().slice(1).map(([type]) => type), ['set', 'get', 'get']);
  assert.deepEqual([...h.timers.values()].map(({ delay }) => delay), [3000]);
  await h.answer(`<p>B</p>${img(data('b'))}`);
  assert.deepEqual(result, { html: `<p>B</p>${img(ref('b'))}` });
  assert.equal(h.timers.size, 0);
});

for (const [kind, html] of [['without', '<p>B</p>'], ['with', `<p>B</p>${img(ref('b'))}`]]) {
  test(`text of the old content is not reported after a set ${kind} pictures`, async t => {
    const h = fixture(t, { html: '<p>A</p>' });
    await h.ready();
    h.set({ html });
    if (kind === 'with') await h.read('b');
    const shown = html.replace(ref('b'), data('b'));
    assert.deepEqual(h.content().slice(1), [['set', shown], ['get', undefined]]);
    // Posted by the page before it got the set.
    await h.emit({ type: 'change', html: '<p>A edited</p>' });
    await h.answer(shown);
    assert.deepEqual(h.changes, []);
    await h.emit({ type: 'change', html: shown.replace('B', 'B edited') });
    assert.deepEqual(h.changes, [html.replace('B', 'B edited')]);
  });
}

test('text typed between the set and its answer is reported with the answer', async t => {
  const h = fixture(t, { html: '<p>A</p>' });
  await h.ready();
  h.set({ html: img(ref('b')) });
  await h.read('b');
  await h.emit({ type: 'change', html: '<p>A edited</p>' });
  const typed = `${img(data('b'))}<p>typed</p>`;
  await h.emit({ type: 'change', html: typed });
  assert.deepEqual(h.changes, []);
  await h.answer(typed);
  assert.deepEqual(h.changes, [`${img(ref('b'))}<p>typed</p>`]);
});

test('only the answer to the latest set ends the wait', async t => {
  const h = fixture(t, { html: '<p>A</p>' });
  await h.ready();
  h.set({ html: '<p>B</p>' });
  const first = h.sent.at(-1).id;
  h.set({ html: '<p>C</p>' });
  await h.emit({ type: 'change', html: '<p>B edited</p>' });
  await h.emit({ type: 'value', id: first, html: '<p>B edited</p>' });
  assert.deepEqual(h.changes, []);
  await h.answer('<p>C</p>');
  await h.emit({ type: 'change', html: '<p>C edited</p>' });
  assert.deepEqual(h.changes, ['<p>C edited</p>']);
});

test('a page opened again after a load failure shows that it is loading', async t => {
  const h = fixture(t, { html: '<p>A</p>' });
  await h.ready();
  assert.equal(h.loading(), false);
  h.failLoad();
  h.set({ html: '<p>B</p>' });
  assert.equal(h.mounts(), 2);
  assert.equal(h.loading(), true);
});

test('an answer from content replaced meanwhile is asked for again', async t => {
  const h = fixture(t, { html: '<p>A</p>' });
  await h.ready();
  const result = await h.get();
  const { id } = h.sent.at(-1);
  h.set({ html: '<p>B</p>' });
  await h.emit({ type: 'value', id, html: '<p>A</p>' });
  assert.deepEqual(result, {});
  await h.answer('<p>B</p>');
  assert.deepEqual(result, { html: '<p>B</p>' });
});

test('an editor that does not answer rejects', async t => {
  const h = fixture(t, { html: '<p>A</p>' });
  await h.ready();
  const result = await h.get();
  [...h.timers.values()][0].callback();
  await tick();
  assert.deepEqual(result, { error: '편집기 응답이 없습니다. 화면을 다시 열어 주세요.' });
});

test('a picture without an original is dropped and told once', async t => {
  const h = fixture(t, { html: `<p>A</p>${img(ref('gone'))}` });
  await h.ready();
  await h.read('gone', null);
  assert.deepEqual(h.content(), [['init', '<p>A</p>']]);
  assert.deepEqual(h.alerts, [missing]);
  await h.ready();
  assert.deepEqual(h.alerts, [missing]);
});

test('a card face drops such a picture without a word', async t => {
  const h = fixture(t, { html: `<p>A</p>${img(ref('gone'))}`, editable: false });
  await h.ready();
  await h.read('gone', null);
  assert.deepEqual(h.content(), [['init', '<p>A</p>']]);
  assert.deepEqual(h.alerts, []);
});

test('an unreadable picture keeps the editor closed until the content changes', async t => {
  const warn = t.mock.method(console, 'warn', () => {});
  const h = fixture(t, { html: `<p>A</p>${img(ref('a'))}` });
  await h.ready();
  const waiting = await h.get();
  await h.failRead('a');
  assert.match(h.text(), /^A\n서식 화면을 불러오지 못했습니다/);
  assert.deepEqual(waiting, { error: '편집기를 불러오는 중입니다. 잠시 후 다시 시도해 주세요.' });
  assert.deepEqual(await h.get(), waiting);
  assert.deepEqual(h.content(), []);
  assert.equal(warn.mock.callCount(), 1);

  h.set({ html: '<p>B</p>' });
  assert.equal(h.mounts(), 2);
  assert.deepEqual(h.content(), []);
  await h.ready();
  assert.deepEqual(h.content(), [['init', '<p>B</p>']]);
});

test('an inserted picture goes out as data and comes back as its address', async t => {
  const h = fixture(t, { html: '<p>A</p>' });
  await h.ready();
  await h.insert('a');
  const result = await h.get();
  assert.deepEqual(h.content().slice(1), []);
  await h.read('a');
  // A save started right after picking the picture has it too.
  assert.deepEqual(h.content().slice(1), [['image', data('a')], ['get', undefined]]);
  const edited = `<p>A</p>${img(data('a'))}`;
  await h.emit({ type: 'change', html: edited });
  assert.deepEqual(h.changes, [`<p>A</p>${img(ref('a'))}`]);
  await h.answer(edited);
  assert.deepEqual(result, { html: `<p>A</p>${img(ref('a'))}` });
  // The parent hands the edit back: nothing to send.
  h.set({ html: h.changes[0] });
  assert.equal(h.content().length, 3);
});

test('a picture is not inserted into content that replaced the one it was picked for', async t => {
  const h = fixture(t, { html: '<p>A</p>' });
  await h.ready();
  await h.insert('a');
  h.set({ html: '<p>B</p>' });
  await h.read('a');
  assert.deepEqual(h.content().slice(1), [['set', '<p>B</p>'], ['get', undefined]]);
});

test('an inserted picture that cannot be read is reported', async t => {
  const h = fixture(t, { html: '<p>A</p>' });
  await h.ready();
  await h.insert('gone');
  await h.read('gone', null);
  await h.insert('bad');
  await h.failRead('bad');
  assert.deepEqual(h.alerts, [missing]);
  assert.deepEqual(h.errors, ['unreadable']);
  assert.deepEqual(h.content().slice(1), []);
});

test('uploading a picture sends nothing to an open editor', async t => {
  const h = fixture(t, { html: img(ref('a')) });
  await h.ready();
  await h.read('a');
  h.setNames({ 'https://example.com/a.jpg': 'a.jpg' });
  await tick();
  assert.deepEqual(h.content(), [['init', img(data('a'))]]);
});

test('uploading a picture refreshes a card face', async t => {
  const h = fixture(t, { html: '<p>A</p>', editable: false });
  await h.ready();
  h.setNames({ 'https://example.com/a.jpg': 'a.jpg' });
  assert.deepEqual(h.content(), [['init', '<p>A</p>'], ['set', '<p>A</p>']]);
});

test('a reloaded editor gets the current content and the picture picked meanwhile', async t => {
  const h = fixture(t, { html: '<p>A</p>' });
  await h.ready();
  h.set({ html: `<p>edited</p>${img(ref('a'))}` });
  await h.read('a');
  const asked = await h.get();
  h.crash();
  await tick();
  // The new page is empty, so its answer must never count as the content.
  assert.equal(asked.error, '편집기 응답이 없습니다. 화면을 다시 열어 주세요.');
  assert.deepEqual(await h.get(), { error: '편집기를 불러오는 중입니다. 잠시 후 다시 시도해 주세요.' });
  assert.equal(h.loading(), true);
  await h.insert('b');
  await h.read('b');
  h.sent.length = 0;
  await h.ready();
  assert.deepEqual(h.content(), [['init', `<p>edited</p>${img(data('a'))}`], ['image', data('b')]]);
});

test('an editor whose Android renderer was killed is mounted again with its current content', async t => {
  const h = fixture(t, { html: '<p>A</p>' });
  await h.ready();
  h.set({ html: `<p>edited</p>${img(ref('a'))}` });
  await h.read('a');
  const asked = await h.get();
  h.killRenderer();
  await tick();
  assert.equal(h.mounts(), 2, 'a WebView without a renderer cannot be used again');
  assert.equal(asked.error, '편집기 응답이 없습니다. 화면을 다시 열어 주세요.');
  assert.deepEqual(await h.get(), { error: '편집기를 불러오는 중입니다. 잠시 후 다시 시도해 주세요.' });
  assert.equal(h.loading(), true);
  h.sent.length = 0;
  await h.ready();
  assert.equal(h.loading(), false);
  assert.deepEqual(h.content(), [['init', `<p>edited</p>${img(data('a'))}`]]);
  const again = await h.get();
  await h.answer(`<p>edited</p>${img(data('a'))}`);
  assert.deepEqual(again, { html: `<p>edited</p>${img(ref('a'))}` });
});

test('an unmounted editor sends nothing and ends what waits for it', async t => {
  const h = fixture(t, { html: '<p>A</p>' });
  await h.ready();
  h.set({ html: img(ref('gone')) });
  await h.insert('b');
  const waiting = await h.get();
  const { length } = h.sent;
  h.stop();
  await h.read('gone', null);
  await h.read('b');
  assert.equal(h.sent.length, length);
  assert.deepEqual(h.alerts, []);
  assert.equal(h.timers.size, 0);
  assert.ok(waiting.error);
});
