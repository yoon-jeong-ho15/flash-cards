import { store, useStore } from '../platform/runtime';
import { Text } from '../ui/Typography';
import { useUI } from '../ui/theme';
import { useAppearance } from '../platform/appearance';
import React, { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { showDialog, showError } from '../ui/kit';
import { editorDocument } from './document.generated';
import { createEditorImages, type PreparedHTML } from './editorImages';
import { parseEditorEvent, type EditorCommand, type EditorPresentation } from './protocol';
import { plainText } from '../core/content';
import type { CardDrag } from '../ui/useSwipeMotion';

const loadingError = '편집기를 불러오는 중입니다. 잠시 후 다시 시도해 주세요.';
const responseError = '편집기 응답이 없습니다. 화면을 다시 열어 주세요.';
const reportMissing = () => showDialog('알림', '사진 원본을 찾을 수 없어 뺐습니다');
const newId = () => Math.random().toString(36);
const newImages = () => createEditorImages(store.isLocalImage, store.loadImage);

export interface RichTextHandle { getHTML(): Promise<string>; insertImage(url: string): void }
interface Props { html: string; side?: 'front' | 'back'; editable?: boolean; label?: string; presentation?: EditorPresentation; onChange?: (html: string) => void; onImage?: (url: string) => void; onFlip?: () => void; onCardDrag?: (event: CardDrag) => void; onPickImage?: () => void }
export const RichText = forwardRef<RichTextHandle, Props>(function RichText(props, ref) {
  const { imageNames } = useStore();
  const settings = useAppearance();
  const { dark, colors } = useUI();
  const fontSize = props.side === 'front' || props.presentation === 'study-front' ? settings.questionSize
    : props.side === 'back' || props.presentation === 'study-back' ? settings.answerSize : 16;
  const appearance = { fontSize, dark, uiScale: settings.uiScale };
  const currentAppearance = useRef(appearance); currentAppearance.current = appearance;
  const source = useRef({ html: editorDocument
    .replace('<html lang="ko">', `<html lang="ko" data-theme="${dark ? 'dark' : 'light'}">`)
    .replace('<body>', `<body style="--content-font-size:${fontSize}px;--toolbar-font-size:${14 * settings.uiScale}px">`) });
  const web = useRef<WebView<object>>(null);
  const latest = useRef(props); latest.current = props;
  const [height, setHeight] = useState(props.editable ? 320 : 80);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [renderer, setRenderer] = useState(0);
  const requests = useRef(new Map<string, { resolve: (html: string) => void; reject: (error: Error) => void }>());
  const images = useRef<ReturnType<typeof createEditorImages> | null>(null);
  images.current ??= newImages();
  /** Where the page and its content stand; read by callbacks between renders. */
  const page = useRef({
    loaded: false, // takes commands
    opened: false, // got its `init`
    content: 0, // counts the contents the props replaced
    delivery: 0, // counts the contents sent or being prepared
    preparing: null as Promise<void> | null, // the pictures of the latest content are being read
    /** The `get` sent right after the latest `set`. Until its answer, a `change` may be from the content before. */
    confirming: null as { id: string; change?: string } | null,
    inserting: new Set<Promise<void>>(), // picked pictures being read
    pictures: [] as string[], // read, and waiting for the page to have its content
    missingIn: null as string | null, // the content last reported to lack a picture
  }).current;
  const lastHTML = useRef(props.html);
  const lastImageNames = useRef(imageNames);
  const send = (value: EditorCommand) => web.current?.injectJavaScript(`window.nativeReceive(${JSON.stringify(value)});true;`);
  const rejectRequests = () => {
    for (const { reject } of requests.current.values()) reject(new Error(responseError));
    requests.current.clear();
  };
  /** The page is gone or going: nothing may be asked of it, or sent to it, until it reports `ready` again. */
  const close = () => {
    page.loaded = false;
    page.opened = false;
    page.delivery++;
    page.preparing = null;
    page.confirming = null;
    rejectRequests();
  };
  const sendPictures = () => {
    if (!page.loaded || page.preparing) return;
    for (const url of page.pictures.splice(0)) send({ type: 'image', url });
  };
  /** Sends the content of the props, at once unless it has pictures to read. A later call replaces one still reading. */
  const deliver = () => {
    const { html, editable, label } = latest.current;
    const delivery = ++page.delivery;
    lastHTML.current = html;
    // A viewer returns no content, so it need not remember the pictures of the cards before.
    if (!editable) images.current = newImages();
    const finish = (prepared: PreparedHTML) => {
      page.preparing = null;
      if (page.opened) {
        send({ type: 'set', html: prepared.html });
        if (editable) {
          page.confirming = { id: newId() };
          send({ type: 'get', id: page.confirming.id });
        }
      } else {
        page.opened = true;
        send({ type: 'init', html: prepared.html, editable, label, presentation: latest.current.presentation, ...currentAppearance.current });
        setReady(true);
      }
      sendPictures();
      if (prepared.missing && editable && page.missingIn !== html) { page.missingIn = html; reportMissing(); }
    };
    const prepared = images.current!.prepare(html);
    if (!('then' in prepared)) { finish(prepared); return; }
    page.preparing = prepared.then(
      value => { if (delivery === page.delivery) finish(value); },
      error => {
        if (delivery !== page.delivery) return;
        console.warn('Failed to read a picture for the editor', error);
        close();
        setReady(false);
        setFailed(true);
      },
    );
  };
  // Before anything else can read the editor: an edit or getHTML must not meet the content just replaced.
  useLayoutEffect(() => {
    const replaced = props.html !== lastHTML.current;
    const renamed = imageNames !== lastImageNames.current;
    lastImageNames.current = imageNames;
    if (replaced) {
      lastHTML.current = props.html;
      page.content++;
      page.pictures = [];
      setFailed(false);
    }
    if (page.loaded && (replaced || (renamed && !props.editable))) deliver();
  }, [props.html, props.editable, imageNames]);
  const reportChange = (html: string) => {
    lastHTML.current = images.current!.canonical(html);
    latest.current.onChange?.(lastHTML.current);
  };
  useLayoutEffect(() => () => { page.content++; close(); }, []);
  useEffect(() => { if (ready) send({ type: 'appearance', presentation: props.presentation, ...appearance }); }, [props.presentation, fontSize, dark, settings.uiScale, ready]);
  useImperativeHandle(ref, () => {
    const ask = () => new Promise<string>((resolve, reject) => {
      const id = newId();
      const timer = setTimeout(() => { requests.current.delete(id); reject(new Error(responseError)); }, 3000);
      requests.current.set(id, {
        resolve: html => { clearTimeout(timer); resolve(html); },
        reject: error => { clearTimeout(timer); reject(error); },
      });
      send({ type: 'get', id });
    });
    const insert = async (url: string) => {
      const { content } = page;
      try {
        const data = await images.current!.image(url);
        if (content !== page.content) return;
        if (data === null) reportMissing();
        else { page.pictures.push(data); sendPictures(); }
      } catch (error) { if (content === page.content) showError(error); }
    };
    return {
      async getHTML() {
        for (;;) {
          if (!page.loaded) throw new Error(loadingError);
          if (page.preparing || page.inserting.size) {
            await Promise.all([page.preparing, ...page.inserting]);
            continue;
          }
          const { content } = page;
          const html = await ask();
          // The content may have been replaced after the page answered.
          if (content === page.content) return images.current!.canonical(html);
        }
      },
      insertImage(url) {
        const inserting: Promise<void> = insert(url).finally(() => page.inserting.delete(inserting));
        page.inserting.add(inserting);
      },
    };
  }, []);
  if (failed) return <Text accessibilityRole="alert">{plainText(props.html)}{'\n'}서식 화면을 불러오지 못했습니다. 화면을 다시 열어 주세요.</Text>;
  return <View style={{ minHeight: props.editable ? 320 : 60 }}>
    {!ready && <ActivityIndicator accessibilityLabel="카드 내용 불러오는 중" />}
    <WebView<object> key={renderer} ref={web} source={source.current} originWhitelist={['*']} style={{ height, backgroundColor: colors.card }}
      scrollEnabled={Boolean(props.editable)} javaScriptEnabled domStorageEnabled={false} forceDarkOn={false}
      allowFileAccess={false} allowFileAccessFromFileURLs={false} allowUniversalAccessFromFileURLs={false}
      mixedContentMode="never" setSupportMultipleWindows={false}
      onShouldStartLoadWithRequest={request => request.url === 'about:blank' || request.url.startsWith('about:blank#')}
      onError={() => { close(); setReady(false); setFailed(true); }}
      onContentProcessDidTerminate={() => { close(); setReady(false); web.current?.reload(); }}
      // Android cannot reload a WebView that lost its renderer: only a new one works.
      onRenderProcessGone={() => { close(); setReady(false); setRenderer(value => value + 1); }}
      onMessage={event => {
        try {
          const parsed: unknown = JSON.parse(event.nativeEvent.data);
          const data = parseEditorEvent(parsed);
          if (!data) return;
          switch (data.type) {
            case 'ready':
              close(); // Also a page that reloaded by itself is empty.
              page.loaded = true;
              setReady(false);
              deliver();
              break;
            case 'height':
              if (!latest.current.editable) setHeight(Math.max(60, Math.min(20000, data.value)));
              break;
            case 'change':
              // Typed before the content on its way replaces it.
              if (!page.opened || page.preparing) break;
              if (page.confirming) page.confirming.change = data.html;
              else reportChange(data.html);
              break;
            case 'value':
              if (data.id === page.confirming?.id) {
                const { change } = page.confirming;
                page.confirming = null;
                // The page reports every edit, so one made after the `set` is exactly what it now holds.
                if (change === data.html && !page.preparing) reportChange(change);
                break;
              }
              requests.current.get(data.id)?.resolve(data.html);
              requests.current.delete(data.id);
              break;
            case 'image':
              latest.current.onImage?.(data.url);
              break;
            case 'flip':
              latest.current.onFlip?.();
              break;
            case 'card-drag':
              latest.current.onCardDrag?.({
                phase: data.phase,
                dx: data.dx,
                dy: data.dy,
                velocityX: data.velocityX ?? 0,
                velocityY: data.velocityY ?? 0,
              });
              break;
            case 'pick-image':
              latest.current.onPickImage?.();
              break;
          }
        } catch { /* Ignore malformed messages from the isolated document. */ }
      }} />
  </View>;
});
