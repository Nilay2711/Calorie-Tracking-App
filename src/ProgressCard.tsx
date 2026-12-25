import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { getSleepSince, getTotalsSince } from './db';
import {
  addDays, dayLabel, ENOUGH_SLEEP, fromKey, hours, sleepEffect, today, WEEKDAYS,
  type Sleep, type Weight,
} from './nutrition';
import { Btn, C, Card, Chips, s, useSmooth } from './ui';

const HEIGHT = 120;
type Mode = 'kcal' | 'sleep';

function Bar({ share, color, on }: { share: number; color: string; on: boolean }) {
  const shown = useSmooth(share, 450);
  return (
    <View style={{
      height: Math.max(share > 0 ? 6 : 0, shown * HEIGHT), borderRadius: 8,
      backgroundColor: color, opacity: on ? 1 : 0.55,
    }} />
  );
}

// Weight against the goal, the last 7 days, and what sleep seems to do to eating.
export function ProgressCard({ weights, goalKg, target, onOpen }: {
  weights: Weight[]; goalKg: number; target: number; onOpen: (d: string) => void;
}) {
  const now = today();
  const [mode, setMode] = useState<Mode>('kcal');
  const [day, setDay] = useState(now);
  const [data, setData] = useState<{ kcal: Record<string, number>; sleep: Sleep[] } | null>(null);

  useEffect(() => {
    const from = addDays(today(), -28);
    Promise.all([getTotalsSince(from), getSleepSince(from)]).then(([t, sleep]) =>
      setData({ kcal: Object.fromEntries(t.map((r) => [r.date, r.kcal])), sleep }));
  }, []);

  const start = weights[0].kg;
  const kg = weights[weights.length - 1].kg;
  const done = start === goalKg ? 1 : Math.min(1, Math.max(0, (start - kg) / (start - goalKg)));
  const slept = Object.fromEntries((data?.sleep ?? []).map((n) => [n.date, n.wake - n.bed]));
  const values: Record<string, number> = mode === 'kcal' ? data?.kcal ?? {} : slept;
  const goal = mode === 'kcal' ? target : ENOUGH_SLEEP;
  const show = (v: number) => (mode === 'kcal' ? `${Math.round(v)} kcal` : hours(v));
  const good = (v: number) => (mode === 'kcal' ? v <= goal : v >= goal);

  const days = Array.from({ length: 7 }, (_, i) => addDays(now, i - 6));
  const top = Math.max(goal, ...days.map((d) => values[d] ?? 0)) * 1.05;
  // Today's eating is not finished, so it would pull the average down.
  const counted = days.filter((d) => values[d] !== undefined && (mode === 'sleep' || d !== now));
  const average = counted.reduce((a, d) => a + values[d], 0) / counted.length;
  const effect = data && sleepEffect(data.sleep, data.kcal);
  const more = effect ? Math.round(effect.diff / 10) * 10 : 0;

  return (
    <Card>
      <Text style={s.h1}>
        {done === 1 ? 'You reached your goal' : `${+Math.abs(kg - goalKg).toFixed(1)} kg to go`}
      </Text>
      <View style={st.track}>
        <View style={{ height: 10, borderRadius: 5, backgroundColor: C.green, width: `${done * 100}%` }} />
      </View>
      <Text style={s.soft}>Started at {start} kg, now {kg} kg, goal {goalKg} kg</Text>

      <Chips
        even value={mode} onChange={setMode}
        options={[{ value: 'kcal', label: 'Calories' }, { value: 'sleep', label: 'Sleep' }]}
      />
      <View>
        <View style={[st.goal, { bottom: 26 + (goal / top) * HEIGHT }]} />
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {days.map((d) => {
            const v = values[d];
            return (
              <Pressable
                key={d} accessibilityRole="button" accessibilityState={{ selected: d === day }}
                accessibilityLabel={`${dayLabel(d)}, ${v === undefined ? 'nothing logged' : show(v)}`}
                onPress={() => setDay(d)} style={{ flex: 1 }}
              >
                <View style={{ height: HEIGHT, justifyContent: 'flex-end' }}>
                  <Bar key={mode} share={(v ?? 0) / top} color={v !== undefined && good(v) ? C.green : C.gold} on={d === day} />
                </View>
                <Text style={[st.week, d === day && { color: C.accent, fontWeight: '700' }]}>
                  {WEEKDAYS[fromKey(d).getDay()]}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      <View style={s.row}>
        <Text style={[s.text, { flex: 1 }]}>
          {dayLabel(day)}: {values[day] === undefined ? 'nothing logged' : show(values[day])}
        </Text>
        <Btn quiet label="Open day" onPress={() => onOpen(day)} />
      </View>
      <Text style={s.soft}>
        The line is {mode === 'kcal' ? `your target, ${target} kcal` : '7 hours'}.
        {counted.length > 0 && ` Average over ${counted.length} logged ${counted.length === 1 ? 'day' : 'days'}: ${show(average)}.`}
      </Text>

      <View style={{ backgroundColor: C.bg, borderRadius: 14, padding: 14, gap: 4 }}>
        <Text style={[s.text, { fontWeight: '700' }]}>Sleep and eating</Text>
        <Text style={s.text}>
          {!effect
            ? 'Log sleep and meals for a few more days to compare short nights with full ones.'
            : Math.abs(more) < 50
              ? 'You eat about the same after short nights as after full ones.'
              : `After nights under 7 hours you ate about ${Math.abs(more)} kcal ${more > 0 ? 'more' : 'less'} than after longer ones.`}
        </Text>
        {effect && (
          <Text style={s.soft}>
            {effect.short} short and {effect.full} full nights in the last 4 weeks. A pattern, not proof.
          </Text>
        )}
      </View>
    </Card>
  );
}

const st = StyleSheet.create({
  track: { height: 10, borderRadius: 5, backgroundColor: C.bg, overflow: 'hidden' },
  goal: { position: 'absolute', left: 0, right: 0, height: 2, backgroundColor: C.line },
  week: { height: 26, lineHeight: 26, fontSize: 13, textAlign: 'center', color: C.soft },
});
