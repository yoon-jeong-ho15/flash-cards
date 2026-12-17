import { radius, useUI, useThemedStyles, type Palette } from '../ui/theme';
import { appearance, useAppearance } from '../platform/appearance';
import { Text } from '../ui/Typography';
import React, { Component, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Appearance, AppState, BackHandler, Keyboard, KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import NetInfo from '@react-native-community/netinfo';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { DarkTheme, DefaultTheme, NavigationContainer, StackActions, useFocusEffect, usePreventRemove, type NavigationAction } from '@react-navigation/native';
import { createNativeStackNavigator, type NativeStackScreenProps } from '@react-navigation/native-stack';
import { auth } from '../platform/firebase';
import { store, useStore } from '../platform/runtime';
import { Account } from '../ui/Account';
import { SetDetail } from '../ui/SetDetail';
import { SetEditor } from '../ui/SetEditor';
import { Dashboard } from '../ui/Dashboard';
import { SetLibrary } from '../ui/SetLibrary';
import { FolderLibrary } from '../ui/FolderLibrary';
import { Search } from '../ui/Search';
import { FolderForm } from '../ui/FolderForm';
import { Study } from '../ui/Study';
import { Quiz } from '../ui/Quiz';
import { ListQuiz } from '../ui/ListQuiz';
import { TodaySession } from '../ui/TodaySession';
import { StudyFolder, SetStudyOptions } from '../ui/StudySetup';
import { Button, DialogHost, ImageProvider, showError } from '../ui/kit';
import { useNav, type HomeTab, type StackParams } from '../ui/navigation';
import { Icon, iconFonts, type IconName } from '../ui/Icon';
import { useCover } from '../ui/cover';

class ErrorBoundary extends Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <ErrorMessage onRetry={() => this.setState({ failed: false })} /> : this.props.children; }
}
function ErrorMessage({ onRetry }: { onRetry: () => void }) {
  const { s } = useUI();
  return <View style={s.page}><Text style={s.title}>화면을 불러오지 못했어요</Text><Button title="화면 다시 열기" onPress={onRetry} /></View>;
}

/** Offline and sync problems, shown under the header of every screen. */
function SyncNotice({ immersive }: { immersive?: boolean }) {
  const { colors, s } = useUI();
  const nav = useNav();
  const state = useStore();
  const failed = state.status === 'error';
  return <>
    {(!state.online || failed) && <Pressable accessibilityRole="button" disabled={immersive} onPress={() => nav.go({ type: 'account' })} style={{ paddingHorizontal: 16, paddingVertical: 6, backgroundColor: failed ? colors.dangerBg : colors.warmBg }}>
      <Text style={[s.label, { color: failed ? colors.red : colors.warm }]}>{failed ? '동기화를 확인해 주세요 · 자세히 보기' : '오프라인이에요. 학습 내용은 기기에 저장돼요.'}</Text>
    </Pressable>}
    {state.error && !failed && <Text accessibilityRole="alert" style={[s.error, { padding: 12 }]}>{state.error}</Text>}
  </>;
}
function Frame({ children, edges = ['bottom', 'left', 'right'], background, immersive }: { children: React.ReactNode; edges?: Edge[]; background?: string; immersive?: boolean }) {
  const { colors } = useUI();
  return <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: background ?? colors.bg }}>
    <SyncNotice immersive={immersive} />
    <View style={{ flex: 1 }}>{children}</View>
  </SafeAreaView>;
}

const tabs: Array<[HomeTab, string, IconName]> = [['dashboard', '오늘', 'home'], ['library', '라이브러리', 'layers'], ['account', '나', 'user']];
const tabTitles: Record<HomeTab, string> = { dashboard: '오늘', library: '라이브러리', account: '나' };

function HomeScreen({ route }: NativeStackScreenProps<StackParams, 'home'>) {
  const { colors, s } = useUI();
  const styles = useThemedStyles(createStyles);
  const nav = useNav();
  const state = useStore();
  const [tab, setTab] = useState<HomeTab>('dashboard');
  const [visited, setVisited] = useState<Set<HomeTab>>(() => new Set(['dashboard']));
  const [creating, setCreating] = useState(false);
  const [folderForm, setFolderForm] = useState(false);
  const [searchText, setSearchText] = useState('');
  // The root KeyboardAvoidingView would push the tab bar up with the keyboard, so hide it while typing.
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setKeyboardOpen(true));
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setKeyboardOpen(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  const submitSearch = () => {
    const query = searchText.trim();
    if (!query) return;
    setSearchText('');
    nav.go({ type: 'search', query });
  };
  const select = useCallback((next: HomeTab) => {
    setCreating(false);
    setTab(next);
    setVisited(previous => previous.has(next) ? previous : new Set(previous).add(next));
  }, []);
  useEffect(() => { if (route.params?.tab) select(route.params.tab); }, [route.params?.at]);
  useFocusEffect(useCallback(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (creating) { setCreating(false); return true; }
      if (tab !== 'dashboard') { select('dashboard'); return true; }
      return false;
    });
    return () => listener.remove();
  }, [creating, tab, select]));
  const syncColor = state.status === 'error' ? colors.red : state.online ? null : colors.muted;
  const pane = (key: HomeTab, content: React.ReactNode) => visited.has(key) && <View key={key} style={[styles.pane, tab !== key && styles.hidden]}>{content}</View>;
  return <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.bg }}>
    {tab !== 'dashboard' && <View style={styles.header}>
      <Text accessibilityRole="header" numberOfLines={1} style={[s.title, { flex: 1 }]}>{tabTitles[tab]}</Text>
    </View>}
    <SyncNotice />
    <View style={{ flex: 1 }}>
      {pane('dashboard', <Dashboard nav={nav} />)}
      {pane('library', <FolderLibrary nav={nav} onNewFolder={() => setFolderForm(true)} />)}
      {pane('account', <Account />)}
      {creating && <Pressable accessibilityLabel="만들기 메뉴 닫기" onPress={() => setCreating(false)} style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]} />}
      {tab === 'library' && <View pointerEvents="box-none" style={styles.createArea}>
        {creating && <>
          <CreateAction icon="layers" label="새 세트" onPress={() => { setCreating(false); nav.go({ type: 'edit-set' }); }} />
          <CreateAction icon="folder" label="새 폴더" onPress={() => { setCreating(false); setFolderForm(true); }} />
        </>}
        <View style={styles.bottomRow}>
          {!creating && <View style={styles.searchBox}>
            <Icon name="search" color={colors.icon} size={20} />
            <TextInput accessibilityLabel="세트·폴더·카드 검색" placeholder="검색" placeholderTextColor={colors.muted} value={searchText} onChangeText={setSearchText}
              returnKeyType="search" onSubmitEditing={submitSearch} style={styles.searchInput} />
          </View>}
          <Pressable accessibilityRole="button" accessibilityLabel={creating ? '만들기 메뉴 닫기' : '새로 만들기'} accessibilityState={{ expanded: creating }} onPress={() => setCreating(open => !open)}
            style={({ pressed }) => [styles.fab, pressed && { backgroundColor: colors.primaryPressed }]}>
            <Icon name={creating ? 'close' : 'plus'} color={colors.onPrimary} size={26} />
          </Pressable>
        </View>
      </View>}
    </View>
    {!keyboardOpen && <SafeAreaView edges={['bottom']} style={styles.tabArea}><View accessibilityRole="tablist" style={styles.tabs}>{tabs.map(([key, label, icon]) => {
      const selected = tab === key;
      return <Pressable key={key} accessibilityRole="tab" accessibilityLabel={key === 'account' && syncColor ? `${label}, 동기화 확인 필요` : label} accessibilityState={{ selected }} onPress={() => select(key)} style={({ pressed }) => [styles.tab, { opacity: pressed ? 0.6 : 1 }]}>
        <View>
          <Icon name={icon} color={selected ? colors.ink : colors.icon} size={24} />
          {key === 'account' && syncColor && <View style={[styles.statusDot, { backgroundColor: syncColor }]} />}
        </View>
        <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: selected ? '700' : '500', color: selected ? colors.ink : colors.muted }}>{label}</Text>
      </Pressable>;
    })}</View></SafeAreaView>}
    {folderForm && <FolderForm onClose={() => setFolderForm(false)} onSaved={id => { setFolderForm(false); nav.go({ type: 'folder', folderId: id }); }} />}
  </SafeAreaView>;
}
function CreateAction({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const { colors } = useUI();
  const styles = useThemedStyles(createStyles);
  return <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.createAction, pressed && { backgroundColor: colors.subtle }]}>
    <Icon name={icon} color={colors.primary} size={20} />
    <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: '700', color: colors.ink }}>{label}</Text>
  </Pressable>;
}

function AllSetsScreen() {
  return <Frame><SetLibrary nav={useNav()} /></Frame>;
}
function FolderScreen({ route }: NativeStackScreenProps<StackParams, 'folder'>) {
  return <Frame><SetLibrary folderId={route.params.folderId} nav={useNav()} /></Frame>;
}
/** The set's cover color runs from the header into its hero. */
function SetScreen({ route, navigation }: NativeStackScreenProps<StackParams, 'set'>) {
  const cover = useCover(route.params.setId);
  useLayoutEffect(() => { navigation.setOptions({ headerStyle: { backgroundColor: cover } }); }, [navigation, cover]);
  return <Frame><SetDetail setId={route.params.setId} focusCardId={route.params.focusCardId} nav={useNav()} /></Frame>;
}
function SearchScreen({ route }: NativeStackScreenProps<StackParams, 'search'>) {
  return <Frame><Search nav={useNav()} initialQuery={route.params.query} /></Frame>;
}
function StudyFolderScreen({ route }: NativeStackScreenProps<StackParams, 'study-folder'>) {
  const { colors } = useUI();
  return <Frame background={colors.studyBg}><StudyFolder folderId={route.params.folderId} nav={useNav()} /></Frame>;
}
function StudyOptionsScreen({ route }: NativeStackScreenProps<StackParams, 'study-options'>) {
  const { colors } = useUI();
  return <Frame background={colors.studyBg}><SetStudyOptions setId={route.params.setId} nav={useNav()} /></Frame>;
}
const studyOrigins = ['study-options', 'study-folder', 'set'];
function StudyScreen({ route, navigation }: NativeStackScreenProps<StackParams, 'study'>) {
  const { colors } = useUI();
  const { setId, shuffle, onlyDifficult } = route.params;
  const exit = () => {
    const { routes, index } = navigation.getState();
    if (studyOrigins.includes(routes[index - 1]?.name)) navigation.goBack();
    else navigation.dispatch(StackActions.replace('set', { type: 'set', setId }));
  };
  return <Frame edges={['top', 'bottom', 'left', 'right']} background={colors.studyBg} immersive>
    <Study setId={setId} shuffle={shuffle} unfamiliarOnly={onlyDifficult} onExit={exit} />
  </Frame>;
}
function QuizScreen({ route, navigation }: NativeStackScreenProps<StackParams, 'quiz'>) {
  const { colors } = useUI();
  const { setId, mode } = route.params;
  const exit = () => {
    const { routes, index } = navigation.getState();
    if (routes[index - 1]?.name === 'set') navigation.goBack();
    else navigation.dispatch(StackActions.replace('set', { type: 'set', setId }));
  };
  return <Frame edges={['top', 'bottom', 'left', 'right']} background={colors.studyBg} immersive>
    {mode === 'list' ? <ListQuiz setId={setId} onExit={exit} /> : <Quiz setId={setId} onExit={exit} />}
  </Frame>;
}
function FolderStudyScreen({ route, navigation }: NativeStackScreenProps<StackParams, 'folder-study'>) {
  const { colors } = useUI();
  return <Frame edges={['top', 'bottom', 'left', 'right']} background={colors.studyBg} immersive>
    <Study folderId={route.params.folderId} shuffle={route.params.shuffle ?? true} onExit={() => navigation.goBack()} />
  </Frame>;
}
function TodayStudyScreen({ route, navigation }: NativeStackScreenProps<StackParams, 'today-study'>) {
  const { colors } = useUI();
  const { bundle } = route.params;
  return <Frame edges={['top', 'bottom', 'left', 'right']} background={colors.studyBg} immersive>
    <TodaySession bundle={bundle} step="study" onExit={() => navigation.goBack()}
      onQuiz={(session) => navigation.dispatch(StackActions.replace('today-quiz', { type: 'today-quiz', bundle, session }))} />
  </Frame>;
}
function TodayQuizScreen({ route, navigation }: NativeStackScreenProps<StackParams, 'today-quiz'>) {
  const { colors } = useUI();
  return <Frame edges={['top', 'bottom', 'left', 'right']} background={colors.studyBg} immersive>
    <TodaySession bundle={route.params.bundle} step="quiz" mode={route.params.mode} carried={route.params.session}
      onExit={() => navigation.goBack()} onQuiz={() => {}} />
  </Frame>;
}
/** The editor keeps unsaved drafts safe from back gestures, the hardware back button and the close button alike. */
function EditSetScreen({ route, navigation }: NativeStackScreenProps<StackParams, 'edit-set'>) {
  const { colors, s } = useUI();
  const { setId, folderId, focusCardId, appendCard } = route.params;
  const guard = useRef<(() => void) | null>(null);
  const pending = useRef<NavigationAction | null>(null);
  const [leaving, setLeaving] = useState(false);
  const leave = (action?: NavigationAction) => {
    if (action) pending.current = action;
    setLeaving(true);
  };
  const requestLeave = () => { if (guard.current) guard.current(); else leave(); };
  usePreventRemove(!leaving, ({ data }) => {
    pending.current = data.action;
    requestLeave();
  });
  useEffect(() => { if (leaving) navigation.dispatch(pending.current ?? StackActions.pop()); }, [leaving]);
  useLayoutEffect(() => {
    navigation.setOptions({
      headerLeft: () => <Pressable accessibilityRole="button" accessibilityLabel="편집 닫기" onPress={() => { pending.current = null; requestLeave(); }} hitSlop={10}>
        <Icon name="close" color={colors.ink} />
      </Pressable>,
      headerRight: () => <View style={[s.row, { gap: 5 }]}><View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: colors.success }} /><Text numberOfLines={1} style={s.label}>자동 임시 저장</Text></View>,
    });
  }, [navigation, colors, s]);
  return <Frame immersive>
    <SetEditor setId={setId} folderId={folderId} focusCardId={focusCardId} appendCard={appendCard} guard={guard}
      onClose={() => leave()}
      onSaved={id => leave(StackActions.replace('set', { type: 'set', setId: id }))} />
  </Frame>;
}

const Stack = createNativeStackNavigator<StackParams>();
function Workspace() {
  const { colors, dark } = useUI();
  const theme = useMemo(() => {
    const base = dark ? DarkTheme : DefaultTheme;
    return { ...base, colors: { ...base.colors, primary: colors.primary, background: colors.bg, card: colors.bg, text: colors.ink, border: colors.border, notification: colors.red } };
  }, [colors, dark]);
  return <NavigationContainer theme={theme}>
    <Stack.Navigator screenOptions={{
      headerStyle: { backgroundColor: colors.bg },
      headerShadowVisible: false,
      headerTintColor: colors.ink,
      headerTitleStyle: { fontWeight: '700', color: colors.ink },
      headerBackButtonDisplayMode: 'minimal',
      contentStyle: { backgroundColor: colors.bg },
      title: '',
    }}>
      <Stack.Screen name="home" component={HomeScreen} options={{ headerShown: false }} />
      <Stack.Screen name="all-sets" component={AllSetsScreen} options={{ title: '모든 세트' }} />
      <Stack.Screen name="folder" component={FolderScreen} />
      <Stack.Screen name="set" component={SetScreen} />
      <Stack.Screen name="search" component={SearchScreen} options={{ title: '검색' }} />
      <Stack.Screen name="study-folder" component={StudyFolderScreen} options={{ title: '폴더 학습', headerStyle: { backgroundColor: colors.studyBg } }} />
      <Stack.Screen name="study-options" component={StudyOptionsScreen} options={{ title: '학습 옵션', headerStyle: { backgroundColor: colors.studyBg } }} />
      <Stack.Screen name="edit-set" component={EditSetScreen} options={({ route }) => ({ title: route.params.setId ? '세트 편집' : '세트 만들기', headerBackVisible: false })} />
      <Stack.Screen name="study" component={StudyScreen} options={{ headerShown: false, gestureEnabled: false, animation: 'fade_from_bottom' }} />
      <Stack.Screen name="quiz" component={QuizScreen} options={{ headerShown: false, gestureEnabled: false, animation: 'fade_from_bottom' }} />
      <Stack.Screen name="folder-study" component={FolderStudyScreen} options={{ headerShown: false, gestureEnabled: false, animation: 'fade_from_bottom' }} />
      <Stack.Screen name="today-study" component={TodayStudyScreen} options={{ headerShown: false, gestureEnabled: false, animation: 'fade_from_bottom' }} />
      <Stack.Screen name="today-quiz" component={TodayQuizScreen} options={{ headerShown: false, gestureEnabled: false, animation: 'fade_from_bottom' }} />
    </Stack.Navigator>
  </NavigationContainer>;
}
function Bootstrap() {
  const { colors, s } = useUI();
  const state = useStore();
  const [iconsReady, iconError] = useFonts(iconFonts);
  useEffect(() => {
    const switchAccount = (user: User | null) => {
      void store.switchUser(user ? { uid: user.uid, displayName: user.displayName, email: user.email, photoURL: user.photoURL } : null).catch(() => {});
    };
    const unsubscribeAuth = auth ? onAuthStateChanged(auth, switchAccount, showError) : (switchAccount(null), () => {});
    const unsubscribeNet = NetInfo.addEventListener(info => store.setOnline(info.isConnected !== false && info.isInternetReachable !== false));
    const active = AppState.addEventListener('change', status => { if (status === 'active') void store.sync(); });
    return () => { unsubscribeAuth(); unsubscribeNet(); active.remove(); };
  }, []);
  if (iconError) throw iconError;
  if (!state.ready || !iconsReady) return <SafeAreaView style={[s.page, { flex: 1, justifyContent: 'center' }]}>{state.error ? <><Text style={s.error}>{state.error}</Text><Button title="저장 자료 다시 불러오기" onPress={() => { void store.switchUser(state.user).catch(() => {}); }} /></> : <><ActivityIndicator color={colors.primary} /><Text style={s.muted}>학습 자료를 불러오고 있어요…</Text></>}</SafeAreaView>;
  return <Workspace key={state.session} />;
}
export default function App() {
  const { colors, dark } = useUI();
  const settings = useAppearance();
  useEffect(() => { void appearance.load(); }, []);
  useEffect(() => { Appearance.setColorScheme(settings.theme === 'system' ? 'auto' : settings.theme); }, [settings.theme]);
  if (!settings.ready) return null;
  return <SafeAreaProvider><View style={{ flex: 1, backgroundColor: colors.bg }}><StatusBar style={dark ? "light" : "dark"} />{/* Edge-to-edge Android ignores adjustResize, so avoid the keyboard here on both platforms. */}<KeyboardAvoidingView style={{ flex: 1 }} behavior="padding"><ErrorBoundary><ImageProvider><Bootstrap /></ImageProvider></ErrorBoundary><DialogHost /></KeyboardAvoidingView></View></SafeAreaProvider>;
}
const createStyles = (colors: Palette) => StyleSheet.create({
  header: { paddingHorizontal: 16, minHeight: 56, paddingTop: 8, gap: 8, flexDirection: 'row', alignItems: 'center' },
  bottomRow: { flexDirection: 'row', alignItems: 'center', gap: 12, alignSelf: 'stretch', justifyContent: 'flex-end' },
  searchBox: { flex: 1, minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, borderRadius: 20, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, boxShadow: `0px 4px 16px ${colors.shadow}` },
  searchInput: { flex: 1, fontSize: 15, color: colors.ink, paddingVertical: 8 },
  pane: { flex: 1 },
  hidden: { display: 'none' },
  createArea: { position: 'absolute', left: 20, right: 20, bottom: 20, alignItems: 'flex-end', gap: 12 },
  createAction: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 18, borderRadius: radius.pill, backgroundColor: colors.card, boxShadow: `0px 4px 16px ${colors.shadow}` },
  fab: { width: 56, height: 56, borderRadius: 20, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', boxShadow: `0px 8px 20px ${colors.ring}` },
  tabArea: { backgroundColor: colors.card, boxShadow: `0px -1px 0px ${colors.border}` },
  tabs: { width: '100%', maxWidth: 720, alignSelf: 'center', flexDirection: 'row', paddingHorizontal: 24, paddingTop: 6, paddingBottom: 4 },
  tab: { flex: 1, minHeight: 52, gap: 3, alignItems: 'center', justifyContent: 'center' },
  statusDot: { position: 'absolute', top: -1, right: -3, width: 9, height: 9, borderRadius: 5, borderWidth: 2, borderColor: colors.card },
});
