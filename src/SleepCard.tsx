import { useEffect, useRef, useState } from 'react';
import { Alert, PanResponder, StyleSheet, Text, View } from 'react-native';
import { getLastSleep, getSleep, saveSleep } from './db';
import { clock, dayLabel, hours, today } from './nutrition';
import { Btn, C, Card, s } from './ui';

const DAY = 1440;
const STEP = 15;
const SHORTEST = 30;
type Times = { bed: number; wake: number }; // minutes after noon the day before
type End = keyof Times;

function moved(t: Times, end: End, to: number): Times {
  const v = Math.round(to / STEP) * STEP;
  return end === 'bed'
    ? { ...t, bed: Math.min(t.wake - SHORTEST, Math.max(0, v)) }
    : { ...t, wake: Math.max(t.bed + SHORTEST, Math.min(DAY, v)) };
}

// Noon to noon, with a handle at each end of the night.
function NightTrack({ times, onMove }: { times: Times; onMove: (end: End, to: number) => void }) {
  const [width, setWidth] = useState(0);
  const live = useRef({ times, onMove, width });
  live.current = { times, onMove, width };
  const held = useRef<{ end: End; from: number } | null>(null);
  const pan = useRef(PanResponder.create({
    // Only a touch near a handle counts, so the page still scrolls elsewhere.
    onStartShouldSetPanResponder: (e) => {
      const { times: t, width: w } = live.current;
      if (!w) return false;
      const far = (end: End) => Math.abs(e.nativeEvent.locationX - HALF - (t[end] / DAY) * w);
      const end: End = far('bed') <= far('wake') ? 'bed' : 'wake';
      held.current = far(end) <= 32 ? { end, from: t[end] } : null;
      return held.current !== null;
    },
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (_, g) => {
      if (!held.current) return;
      const { end, from } = held.current;
      live.current.onMove(end, from + (g.dx / live.current.width) * DAY);
    },
  })).current;
  const x = (v: number) => (v / DAY) * width;

  return (
    <View>
      <View
        {...pan.panHandlers} style={st.touch}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width - HALF * 2)}
      >
        <View pointerEvents="none" style={st.line} />
        <View
          pointerEvents="none"
          style={[st.night, { left: HALF + x(times.bed), width: x(times.wake - times.bed) }]}
        />
        <View pointerEvents="none" style={[st.handle, { left: x(times.bed) }]} />
        <View pointerEvents="none" style={[st.handle, st.sun, { left: x(times.wake) }]} />
      </View>
      <View style={st.scale}>
        {['noon', '6 pm', '12 am', '6 am', 'noon'].map((t, i) => (
          <Text key={i} style={st.tick}>{t}</Text>
        ))}
      </View>
    </View>
  );
}

export function SleepCard({ date }: { date: string }) {
  const [times, setTimes] = useState<Times | null>(null);
  const [saved, setSaved] = useState(false);
  const isToday = date === today();

  useEffect(() => {
    let stale = false;
    setTimes(null);
    (async () => {
      const own = await getSleep(date);
      // A new entry starts from the last one, since most nights are alike.
      const from = own ?? await getLastSleep() ?? { bed: 11 * 60, wake: 19 * 60 };
      if (stale) return;
      setSaved(own !== null);
      setTimes({ bed: from.bed, wake: from.wake });
    })();
    return () => { stale = true; };
  }, [date]);

  if (!times) return null;
  const length = times.wake - times.bed;
  const move = (end: End, to: number) => setTimes((t) => t && moved(t, end, to));

  async function save() {
    if (!times) return;
    const d = new Date();
    if (isToday && times.wake > 720 + d.getHours() * 60 + d.getMinutes()) {
      Alert.alert('That time is still ahead', 'Log this night after you wake up.');
      return;
    }
    await saveSleep({ date, ...times });
    setSaved(true);
  }

  if (saved) {
    return (
      <Card>
        <View style={s.row}>
          <View style={{ flex: 1 }}>
            <Text style={s.h2}>Slept {hours(length)}</Text>
            <Text style={s.soft}>{clock(times.bed)} to {clock(times.wake)}</Text>
          </View>
          <Btn quiet label="Change" hint="Change sleep times" onPress={() => setSaved(false)} />
        </View>
      </Card>
    );
  }

  return (
    <Card>
      <Text style={s.h2}>
        {isToday ? 'How long did you sleep?' : `Sleep before ${dayLabel(date)}`}
      </Text>
      <Text style={s.h1}>{hours(length)}</Text>
      <NightTrack times={times} onMove={move} />
      {([['bed', 'Slept at'], ['wake', 'Woke at']] as const).map(([end, label]) => (
        <View key={end} style={s.row}>
          <Text style={[s.text, { flex: 1 }]}>
            {label} <Text style={{ fontWeight: '700' }}>{clock(times[end])}</Text>
          </Text>
          <Btn quiet label="−" hint={`${label} 15 minutes earlier`} onPress={() => move(end, times[end] - STEP)} />
          <Btn quiet label="+" hint={`${label} 15 minutes later`} onPress={() => move(end, times[end] + STEP)} />
        </View>
      ))}
      <Btn label="Save sleep" onPress={save} />
    </Card>
  );
}

const HALF = 15; // half a handle
const st = StyleSheet.create({
  touch: { height: 48, justifyContent: 'center' },
  line: { height: 10, borderRadius: 5, backgroundColor: C.bg },
  night: { position: 'absolute', height: 10, backgroundColor: C.deep },
  handle: {
    position: 'absolute', width: HALF * 2, height: HALF * 2, borderRadius: HALF,
    backgroundColor: C.deep, borderWidth: 3, borderColor: C.card, elevation: 3,
  },
  sun: { backgroundColor: C.gold },
  scale: { flexDirection: 'row', justifyContent: 'space-between' },
  tick: { fontSize: 12, color: C.soft },
});
