const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const esbuild = require('esbuild');
const { JSDOM } = require('jsdom');
const React = require('react');
const { act } = React;
const { tick } = require('./helpers.cjs');

const source = esbuild.buildSync({
  entryPoints: [path.resolve(__dirname, '../src/ui/CardComposer.tsx')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  write: false,
  external: [
    'react', 'react-native', '../platform/runtime', '../platform/images', '../editor/RichText',
    './theme', './Typography', './kit',
  ],
}).outputFiles[0].text;

const missing = '사진 원본을 찾을 수 없습니다';
const front = 'local-image:front.jpg';
const back = 'local-image:back.jpg';

/** A composer whose pictures load as `load` says. */
async function fixture(t, images, load) {
  const dom = new JSDOM('<div id="app"></div>');
  const previous = { window: globalThis.window, document: globalThis.document };
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const { createRoot } = require('react-dom/client');
  const dialogs = [];
  let picked;
  let card = { termRichText: '', definitionRichText: '', ...images };
  const passthrough = ({ children }) => React.createElement('div', null, children);
  const mocks = {
    react: React,
    'react-native': { View: passthrough },
    '../platform/runtime': { store: { loadImage: url => load(url) } },
    '../platform/images': { chooseImage: async () => picked },
    '../editor/RichText': { RichText: React.forwardRef(() => null) },
    './theme': { useUI: () => ({ colors: {}, s: {} }) },
    './Typography': { Text: passthrough },
    './kit': {
      Attachment: ({ url }) => url ? React.createElement('img', { alt: url }) : null,
      Button: ({ title, onPress }) => React.createElement('button', { onClick: onPress }, title),
      showDialog: (_title, _message, buttons) => dialogs.push(buttons),
      showError: error => { throw error; },
      useImage: () => () => {},
    },
  };
  const module = { exports: {} };
  new Function('require', 'module', 'exports', source)(name => mocks[name] ?? require(name), module, module.exports);
  const { document } = dom.window;
  const root = createRoot(document.getElementById('app'));
  const render = () => act(async () => {
    root.render(React.createElement(module.exports.CardComposer, { card, onChange: next => { card = next; } }));
    await tick();
  });
  t.after(() => {
    act(() => root.unmount());
    dom.window.close();
    Object.assign(globalThis, previous);
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  });
  await render();
  const press = async title => {
    await act(async () => { [...document.querySelectorAll('button')].find(button => button.textContent === title).click(); await tick(); });
    await render();
  };
  return {
    press,
    notices: () => document.body.textContent.split(missing).length - 1,
    attach: async (title, url) => {
      picked = url;
      await press(title);
      await act(async () => { dialogs.pop().find(({ text }) => text === '사진 보관함').onPress(); await tick(); });
      await render();
    },
  };
}

test('an attached picture without an original is named until it is removed', async t => {
  const h = await fixture(t, { frontImageUrl: front, backImageUrl: back }, async url => url === front ? null : 'data:image/jpeg;base64,YWJj');
  assert.equal(h.notices(), 1);
  await h.press('사진 제거');
  assert.equal(h.notices(), 0);
});

test('attaching the same picture again takes the notice away', async t => {
  let data = null;
  const h = await fixture(t, { frontImageUrl: front }, async () => data);
  assert.equal(h.notices(), 1);
  data = 'data:image/jpeg;base64,YWJj';
  await h.attach('질문 사진 변경', front);
  assert.equal(h.notices(), 0);
});

test('a picture that cannot be read is not called missing', async t => {
  const h = await fixture(t, { backImageUrl: back }, async () => { throw new Error('unreadable'); });
  assert.equal(h.notices(), 0);
});

test('a late answer about a replaced picture is ignored', async t => {
  const old = Promise.withResolvers();
  const h = await fixture(t, { frontImageUrl: front }, url => url === front ? old.promise : Promise.resolve('data:image/jpeg;base64,YWJj'));
  await h.attach('질문 사진 변경', back);
  await act(async () => { old.resolve(null); await tick(); });
  assert.equal(h.notices(), 0);
});
