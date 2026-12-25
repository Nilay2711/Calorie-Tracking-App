import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Animated, AppState, Keyboard, KeyboardAvoidingView, Pressable,
  StyleSheet, Text, View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import CalendarScreen from './src/CalenderScreen';
import CoachScreen from './src/CoachScreen';
import DayScreen from './src/Dayscreen';
import ProfileScreen from './src/ProfileScreen';
import { getProfile, getWeights } from './src/db';
import { plan, today, type Profile, type Weight } from './src/nutrition';
import { Btn, C, s } from './src/ui';

type Tab = 'day' | 'calendar' | 'coach' | 'profile';
const TABS: { key: Tab; label: string }[] = [
  { key: 'day', label: 'Day' },
  { key: 'calendar', label: 'Progress' },
  { key: 'coach', label: 'Coach' },
  { key: 'profile', label: 'Profile' },
];

function TabBar({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  const [width, setWidth] = useState(0);
  const each = width / TABS.length;
  const index = TABS.findIndex((t) => t.key === tab);
  const at = useRef(new Animated.Value(index)).current;
  useEffect(() => {
    Animated.spring(at, { toValue: index, speed: 18, bounciness: 6, useNativeDriver: true }).start();
  }, [at, index]);
  return (
    <View style={st.bar}>
      <View style={st.tabs} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {width > 0 && (
          <Animated.View style={[st.pill, {
            width: each, transform: [{ translateX: Animated.multiply(at, each) }],
          }]} />
        )}
        {TABS.map((t) => (
          <Pressable
            key={t.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === t.key }}
            onPress={() => onChange(t.key)}
            style={st.tab}
          >
            <Text style={[st.tabText, tab === t.key && st.tabOn]}>{t.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export default function App() {
  const [tab, setTab] = useState<Tab>('day');
  const [date, setDate] = useState(today());
  const [profile, setProfile] = useState<Profile | null>(null);
  const [weights, setWeights] = useState<Weight[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  const reload = useCallback(async () => {
    const [p, w] = await Promise.all([getProfile(), getWeights()]);
    setProfile(p);
    setWeights(w);
  }, []);

  const start = useCallback(() => {
    setStatus('loading');
    reload().then(() => setStatus('ready'), () => setStatus('error'));
  }, [reload]);
  useEffect(() => { start(); }, [start]);

  // Hide the tabs while typing, so the form gets the space.
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setTyping(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setTyping(false));
    return () => { show.remove(); hide.remove(); };
  }, []);

  // If the app was left open overnight, move on to the new day.
  const lastDay = useRef(today());
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      const now = today();
      if (state !== 'active' || now === lastDay.current) return;
      const before = lastDay.current;
      lastDay.current = now;
      setDate((d) => (d === before ? now : d));
    });
    return () => sub.remove();
  }, []);

  function content() {
    if (status === 'loading') {
      return <View style={st.center}><ActivityIndicator color={C.accent} /></View>;
    }
    if (status === 'error') {
      return (
        <View style={st.center}>
          <Text style={s.text}>Could not open your saved data.</Text>
          <Btn label="Try again" onPress={start} />
        </View>
      );
    }

    // The other tabs need a profile and a weight, so start with Profile.
    const ready = profile !== null && weights.length > 0;
    const shown: Tab = ready ? tab : 'profile';
    const target = ready ? plan(profile, weights[weights.length - 1].kg).target : 0;

    return (
      <>
        <View style={st.fill}>
          {ready && (
            // Stays mounted so an unsaved meal survives switching tabs.
            <View style={shown === 'day' ? st.fill : st.hidden}>
              <DayScreen date={date} setDate={setDate} target={target} />
            </View>
          )}
          {ready && shown === 'calendar' && (
            <CalendarScreen
              date={date} target={target} weights={weights} goalKg={profile.goalKg}
              onOpen={(d) => { setDate(d); setTab('day'); }}
            />
          )}
          {ready && (
            // Stays mounted so an answer still arrives after switching tabs.
            <View style={shown === 'coach' ? st.fill : st.hidden}>
              <CoachScreen profile={profile} weights={weights} reload={reload} />
            </View>
          )}
          {shown === 'profile' && (
            <ProfileScreen
              key="profile" profile={profile} weights={weights}
              reload={async () => { setTab('profile'); await reload(); }}
            />
          )}
        </View>
        {ready && !typing && <TabBar tab={shown} onChange={setTab} />}
      </>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      {/* Android no longer shrinks the screen for the keyboard, so make room on both platforms. */}
      <KeyboardAvoidingView behavior="padding" style={st.root}>
        {/* The keyboard covers the bottom safe area; keeping it too leaves a gap. */}
        <SafeAreaView
          edges={typing ? ['top', 'left', 'right'] : ['top', 'left', 'right', 'bottom']}
          style={st.fill}
        >
          {content()}
        </SafeAreaView>
      </KeyboardAvoidingView>
    </SafeAreaProvider>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  fill: { flex: 1 },
  hidden: { display: 'none' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 },
  bar: { backgroundColor: C.card, borderTopWidth: 1, borderTopColor: C.line, padding: 8 },
  tabs: { flexDirection: 'row' },
  pill: {
    position: 'absolute', left: 0, top: 0, bottom: 0,
    borderRadius: 14, backgroundColor: C.pale,
  },
  tab: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  tabText: { fontSize: 15, fontWeight: '600', color: C.soft },
  tabOn: { color: C.accent },
});
