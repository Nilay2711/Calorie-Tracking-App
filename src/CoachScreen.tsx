import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator, Alert, Keyboard, Pressable, ScrollView, Text, View,
} from 'react-native';
import { askCoach, coach, type CoachKind } from './claude';
import { getChat, saveChat, saveWeight, type Exchange } from './db';
import { dayLabel, today, weeklyTrend, type Profile, type Weight } from './nutrition';
import { Btn, C, Card, Field, s } from './ui';

const ACTIONS: { kind: CoachKind; label: string }[] = [
  { kind: 'next', label: 'What should I eat next?' },
  { kind: 'week', label: 'Review my week' },
  { kind: 'swaps', label: 'Healthier swaps' },
  { kind: 'trend', label: 'Am I on track?' },
];

const KEEP = 30; // exchanges saved on the phone
const SHOW = 3;  // exchanges shown before "Show older"

// The last few weigh-ins, each placed by its weight.
function WeightDots({ weights }: { weights: Weight[] }) {
  if (weights.length < 2) return null;
  const kgs = weights.map((w) => w.kg);
  const low = Math.min(...kgs);
  const span = Math.max(...kgs) - low || 1;
  return (
    <View style={{ flexDirection: 'row' }}>
      {weights.map((w, i) => (
        <View key={w.date} style={{ flex: 1, alignItems: 'center' }}>
          <View style={{ height: 84, justifyContent: 'flex-end' }}>
            <View style={{ alignItems: 'center', marginBottom: ((w.kg - low) / span) * 50 }}>
              <Text style={{ fontSize: 12, fontWeight: '600', color: C.ink }}>{w.kg}</Text>
              <View style={{
                width: 12, height: 12, borderRadius: 6, marginTop: 3,
                backgroundColor: i === weights.length - 1 ? C.accent : '#C9B5D0',
              }} />
            </View>
          </View>
          <Text style={{ fontSize: 12, color: C.soft }}>
            {Number(w.date.slice(8))}/{Number(w.date.slice(5, 7))}
          </Text>
        </View>
      ))}
    </View>
  );
}

export default function CoachScreen({ profile, weights, reload }: {
  profile: Profile; weights: Weight[]; reload: () => Promise<void>;
}) {
  const [kg, setKg] = useState('');
  const [chat, setChat] = useState<Exchange[] | null>(null); // null until loaded
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(''); // the question being answered
  const [showAll, setShowAll] = useState(false);
  const page = useRef<ComponentRef<typeof ScrollView>>(null);
  const askTop = useRef(0);
  const jump = useRef(false); // scroll to the questions once the new content is laid out
  const slope = weeklyTrend(weights);
  const busy = asking !== '' || chat === null;

  useEffect(() => {
    getChat().then(setChat, () => setChat([]));
  }, []);

  // Without a kind it is a typed question.
  async function run(q: string, kind?: CoachKind) {
    if (busy || !q) return;
    Keyboard.dismiss();
    setAsking(q);
    jump.current = true;
    try {
      const a = kind
        ? await coach(kind, profile, weights)
        : await askCoach(q, chat, profile, weights);
      const next = [...chat, { date: today(), q, a }].slice(-KEEP);
      jump.current = true;
      setChat(next);
      if (!kind) setQuestion('');
      await saveChat(next);
    } catch (e) {
      // A typed question stays in the box, so it can be sent again.
      Alert.alert('No answer yet', e instanceof Error ? e.message : String(e));
    } finally {
      setAsking('');
    }
  }

  function clear() {
    Alert.alert('Clear all questions?', 'Your meals and weights are kept.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear', style: 'destructive',
        onPress: () => {
          saveChat([]).then(() => setChat([]), () => Alert.alert('Could not clear', 'Please try again.'));
        },
      },
    ]);
  }

  const newestFirst = [...(chat ?? [])].reverse();
  const visible = showAll ? newestFirst : newestFirst.slice(0, SHOW);

  async function logWeight() {
    const n = Number(kg.replace(',', '.'));
    if (!(n >= 30 && n <= 300)) {
      Alert.alert('Check the weight', 'Enter your weight in kg.');
      return;
    }
    await saveWeight(today(), n);
    setKg('');
    await reload();
  }

  return (
    <ScrollView
      ref={page} contentContainerStyle={s.page} keyboardShouldPersistTaps="handled"
      onContentSizeChange={() => {
        if (!jump.current) return;
        jump.current = false;
        page.current?.scrollTo({ y: askTop.current, animated: true });
      }}
    >
      <Card>
        <Text style={s.h1}>{weights[weights.length - 1].kg} kg now</Text>
        <Text style={s.text}>Goal {profile.goalKg} kg</Text>
        <WeightDots weights={weights.slice(-8)} />
        <Text style={s.soft}>
          {slope === null
            ? 'Your trend appears after two entries at least a week apart.'
            : `Trend: ${slope > 0 ? '+' : ''}${slope.toFixed(2)} kg a week`}
        </Text>
        <Field label="Today's weight (kg)" keyboardType="decimal-pad" value={kg} onChangeText={setKg} />
        <Btn label="Save weight" onPress={logWeight} />
      </Card>

      <View onLayout={(e) => { askTop.current = e.nativeEvent.layout.y; }}>
        <Card>
          <Text style={s.h2}>Ask your coach</Text>
          <View style={[s.row, { flexWrap: 'wrap', gap: 8 }]}>
            {ACTIONS.map((a) => (
              <Pressable
                key={a.kind} accessibilityRole="button" disabled={busy}
                onPress={() => run(a.label, a.kind)}
                style={({ pressed }) => [
                  s.chip, { backgroundColor: C.pale }, (pressed || busy) && { opacity: 0.5 },
                ]}
              >
                <Text style={{ fontSize: 15, fontWeight: '600', color: C.accent }}>{a.label}</Text>
              </Pressable>
            ))}
          </View>
          <Field
            label="Or ask your own question" multiline maxLength={1000} editable={asking === ''}
            placeholder="Can I have biryani tonight?"
            value={question} onChangeText={setQuestion}
          />
          <Btn label="Ask" disabled={busy || !question.trim()} onPress={() => run(question.trim())} />

          {asking !== '' && (
            <View style={{ gap: 8 }}>
              <Text style={[s.text, { fontWeight: '700' }]}>{asking}</Text>
              <View style={s.row}>
                <ActivityIndicator color={C.accent} />
                <Text style={s.text}>Looking at your log</Text>
              </View>
            </View>
          )}
          {visible.map((x, i) => (
            <View key={newestFirst.length - i} style={{ gap: 8, marginTop: 4 }}>
              <Text style={s.soft}>{dayLabel(x.date)}</Text>
              <Text selectable style={[s.text, { fontWeight: '700' }]}>{x.q}</Text>
              <View style={{ backgroundColor: C.deep, borderRadius: 16, padding: 16 }}>
                <Text selectable style={[s.text, { color: '#FFFFFF' }]}>{x.a}</Text>
              </View>
            </View>
          ))}
          {newestFirst.length > SHOW && (
            <Btn quiet label={showAll ? 'Show fewer' : 'Show older'} onPress={() => setShowAll(!showAll)} />
          )}
          {newestFirst.length > 0 && (
            <Btn quiet disabled={busy} label="Clear questions" onPress={clear} />
          )}
        </Card>
      </View>
    </ScrollView>
  );
}