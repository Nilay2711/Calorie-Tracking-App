import { useRef, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { addDays, dayLabel, fromKey, today, WEEKDAYS } from './nutrition';
import { C } from './ui';

export const STRIP_DAYS = 21;

// The last three weeks. Tap any day to see it or add a meal you forgot.
export function DayStrip({ date, totals, target, onPick }: {
  date: string; totals: Record<string, number>; target: number; onPick: (d: string) => void;
}) {
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const now = today();
  const days = Array.from({ length: STRIP_DAYS }, (_, i) => addDays(now, i - STRIP_DAYS + 1));
  return (
    <ScrollView
      ref={list} horizontal showsHorizontalScrollIndicator={false}
      style={{ marginHorizontal: -16, flexGrow: 0 }}
      contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}
      onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
    >
      {days.map((d) => {
        const on = d === date;
        const kcal = totals[d];
        return (
          <Pressable
            key={d}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={
              `${dayLabel(d)}, ${kcal === undefined ? 'nothing logged' : `${Math.round(kcal)} kcal`}`}
            onPress={() => onPick(d)}
            style={({ pressed }) => [st.day, on && st.on, pressed && { opacity: 0.7 }]}
          >
            <Text style={[st.week, on && { color: C.deepSoft }]}>{WEEKDAYS[fromKey(d).getDay()]}</Text>
            <Text style={[st.num, on && { color: '#FFFFFF' }]}>{Number(d.slice(8))}</Text>
            <View style={[
              st.dot,
              kcal === undefined
                ? { borderWidth: 1.5, borderColor: on ? C.deepSoft : '#B9A9C0' }
                : { backgroundColor: kcal <= target ? (on ? '#6FD39B' : C.green) : C.gold },
            ]} />
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const st = StyleSheet.create({
  day: {
    width: 50, paddingVertical: 10, borderRadius: 16, alignItems: 'center', gap: 3,
    backgroundColor: C.card,
  },
  on: { backgroundColor: C.deep },
  week: { fontSize: 13, color: C.soft },
  num: { fontSize: 18, fontWeight: '700', color: C.ink },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 2 },
});
