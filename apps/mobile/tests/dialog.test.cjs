const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const esbuild = require('esbuild');

const native = ['KeyboardAvoidingView', 'Modal', 'Pressable', 'ScrollView', 'View'];

/** The real dialog as an element tree, with native views as plain names. */
function dialog(props) {
  const source = esbuild.buildSync({ entryPoints: [path.resolve(__dirname, '../src/ui/kit/Dialog.tsx')], bundle: true, platform: 'node', format: 'cjs', write: false,
    external: ['react', 'react-native', '../theme', '../Typography', '../Icon'], tsconfigRaw: { compilerOptions: { jsx: 'react' } } }).outputFiles[0].text;
  const mocks = {
    react: { createElement: (type, own, ...children) => ({ type, props: { ...own, children } }) },
    'react-native': { ...Object.fromEntries(native.map(name => [name, name])), Platform: { OS: 'ios' } },
    '../theme': { useUI: () => ({ colors: {}, s: {} }), radius: {}, space: {} },
    '../Typography': { Text: 'Text' }, '../Icon': { Icon: 'Icon' },
  };
  const module = { exports: {} };
  new Function('require', 'module', 'exports', source)(id => mocks[id], module, module.exports);
  return module.exports.Dialog({ title: '제목', ...props });
}
const nodes = tree => !tree || typeof tree !== 'object' ? []
  : Array.isArray(tree) ? tree.flatMap(nodes) : [tree, ...nodes(tree.props.children)];

test('what a dialog holds is not inside a button, so a screen reader can reach each part', () => {
  const choice = { type: 'Choice', props: {} };
  const tree = dialog({ children: choice, onClose() {} });
  assert.ok(nodes(tree).includes(choice));
  // iOS reads a pressable as one element and hides everything in it.
  const around = nodes(tree).filter(node => node.type === 'Pressable' && nodes(node).includes(choice));
  assert.deepEqual(around, []);
});

test('a dialog closes from outside it and with the screen reader\'s escape gesture', () => {
  let closed = 0;
  const choice = { type: 'Choice', props: {} };
  const all = nodes(dialog({ children: choice, onClose: () => { closed++; } }));
  const outside = all.filter(node => node.type === 'Pressable' && node.props.accessibilityLabel === '닫기');
  assert.equal(outside.length, 1);
  outside[0].props.onPress();
  assert.equal(closed, 1);
  // The modal part hides the outside from a screen reader, so it needs its own way to close.
  const modal = all.find(node => node.props.accessibilityViewIsModal);
  assert.ok(nodes(modal).includes(choice));
  assert.ok(!nodes(modal).includes(outside[0]));
  modal.props.onAccessibilityEscape();
  assert.equal(closed, 2);
});
