import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { getMonth } from './db';
import { fromKey, toKey, today, type Weight } from './nutrition';
import { ProgressCard } from './ProgressCard';
import { Btn, C, Card, s } from './ui';

export default function CalendarScreen({ date, target, weights, goalKg, onOpen }: {
  date: string; target: number; weights: Weight[]; goalKg: number; onOpen: (d: string) => void;
}) {
  const [month, setMonth] = useState(date.slice(0, 7));
  const [totals, setTotals] = useState<Record<string, number>>({});

  useEffect(() => {
    getMonth(month).then((rows) =>
      setTotals(Object.fromEntries(rows.map((r) => [r.date, r.kcal]))));
  }, [month]);

  const first = fromKey(`${month}-01`);
  const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const blanks = (first.getDay() + 6) % 7; // Monday first
  const cells: (string | null)[] = [
    ...Array<null>(blanks).fill(null),
    ...Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`),
  ];
  const move = (n: number) =>
    setMonth(toKey(new Date(first.getFullYear(), first.getMonth() + n, 1)).slice(0, 7));
  const values = Object.values(totals);
  const average = values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;

  return (
    <ScrollView contentContainerStyle={s.page}>
      <ProgressCard weights={weights} goalKg={goalKg} target={target} onOpen={onOpen} />

      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Btn quiet label="‹" hint="Previous month" onPress={() => move(-1)} />
        <Text style={s.h2}>
          {first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
        </Text>
        <Btn quiet label="›" hint="Next month" disabled={month >= today().slice(0, 7)} onPress={() => move(1)} />
      </View>

      <Card>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
            <Text key={i} style={[s.soft, { width: '14.28%', textAlign: 'center' }]}>{d}</Text>
          ))}
          {cells.map((day, i) => {
            const kcal = day ? totals[day] : undefined;
            return (
              <View key={i} style={{ width: '14.28%', padding: 2 }}>
                {day && (
                  <Pressable
                    accessibilityRole="button"
                    disabled={day > today()}
                    onPress={() => onOpen(day)}
                    style={{
                      height: 54, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
                      opacity: day > today() ? 0.35 : 1,
                      borderWidth: day === today() ? 2 : 0,
                      borderColor: C.accent,
                      backgroundColor: kcal === undefined ? C.bg : kcal <= target ? C.within : C.over,
                    }}
                  >
                    <Text style={{ color: C.ink, fontWeight: '600' }}>{Number(day.slice(8))}</Text>
                    {kcal !== undefined && (
                      <Text style={{ fontSize: 11, color: C.ink }}>{Math.round(kcal)}</Text>
                    )}
                  </Pressable>
                )}
              </View>
            );
          })}
        </View>
        <Text style={s.soft}>
          Green is within target, yellow is over, grey has nothing logged. Tap any day to see it or add a meal you missed.
        </Text>
      </Card>

      <Card>
        <Text style={s.h1}>
          {values.length ? `${Math.round(average)} kcal a day` : 'Nothing logged yet'}
        </Text>
        <Text style={s.soft}>
          {values.length ? `Average over the days you logged: ${values.length}` : 'Tap a day above to add a meal.'}
        </Text>
      </Card>
    </ScrollView>
  );
}