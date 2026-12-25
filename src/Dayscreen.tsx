import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, Image, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { addMeal, deleteMeal, getMeals, getTotalsSince, type Meal } from './db';
import { estimateMeal, fixMeal, preparePhoto, type Estimate, type Fix, type FoodItem } from './claude';
import { DayStrip, STRIP_DAYS } from './DayStrip';
import { Dial } from './Dial';
import { addDays, dayLabel, today } from './nutrition';
import { SleepCard } from './SleepCard';
import { Btn, C, Card, Chips, Field, s, useSmooth } from './ui';

const TYPES = ['Breakfast', 'Lunch', 'Dinner', 'Snack'].map((v) => ({ value: v, label: v }));

// One-tap corrections for what a photo cannot show.
const QUICK = ['I ate half of this', 'Homemade, very little oil', 'Restaurant style, more oil'];

function guessType() {
  const h = new Date().getHours();
  if (h >= 5 && h < 11) return 'Breakfast';
  if (h >= 12 && h < 16) return 'Lunch';
  if (h >= 19 && h < 23) return 'Dinner';
  return 'Snack';
}

type Draft = {
  name: string;
  type: string;
  confidence: string;
  assumptions: string;
  thumb: string | null;
  rows: { base: FoodItem; grams: number }[];
  photo: string | null; // kept so corrections can look at it again
  note: string;
  fixes: Fix[];
  before: Draft | null; // what Undo goes back to
};
const toRows = (items: FoodItem[]) =>
  items.map((base) => ({ base, grams: Math.round(base.grams) }));

const factor = (r: Draft['rows'][number]) => (r.base.grams > 0 ? r.grams / r.base.grams : 1);
const total = (d: Draft, k: 'kcal' | 'protein_g' | 'carbs_g' | 'fat_g') =>
  d.rows.reduce((a, r) => a + r.base[k] * factor(r), 0);
// The draft as the person sees it, with their own gram changes worked in.
const asEstimate = (d: Draft): Omit<Estimate, 'confidence'> => ({
  meal_name: d.name,
  assumptions: d.assumptions,
  items: d.rows.map((r) => {
    const f = factor(r);
    const at = (v: number) => Math.round(v * f * 10) / 10;
    return {
      name: r.base.name, grams: r.grams, kcal: at(r.base.kcal),
      protein_g: at(r.base.protein_g), carbs_g: at(r.base.carbs_g), fat_g: at(r.base.fat_g),
    };
  }),
});
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

function Macro({ label, grams, most, color }: {
  label: string; grams: number; most: number; color: string;
}) {
  const shown = useSmooth(grams);
  return (
    <View style={{ flex: 1, gap: 5 }}>
      <Text style={st.macroNum}>{Math.round(shown)} g</Text>
      <View style={st.track}>
        <View style={{
          height: 6, borderRadius: 3, backgroundColor: color,
          width: `${most > 0 ? Math.min(100, (shown / most) * 100) : 0}%`,
        }} />
      </View>
      <Text style={st.macroLabel}>{label}</Text>
    </View>
  );
}

export default function DayScreen({ date, setDate, target }: {
  date: string; setDate: (d: string) => void; target: number;
}) {
  const [meals, setMeals] = useState<Meal[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [wrong, setWrong] = useState(''); // the correction being typed
  const [fixing, setFixing] = useState('');
  const talk = useRef(0); // goes up when a draft ends, so a late answer is dropped
  const [picked, setPicked] = useState<string | null>(null);
  const type = picked ?? guessType();
  const [open, setOpen] = useState<number | null>(null);
  const [totals, setTotals] = useState<Record<string, number>>({});

  const wanted = useRef(date);
  wanted.current = date;
  const load = useCallback(async () => {
    const [m, t] = await Promise.all([
      getMeals(date), getTotalsSince(addDays(today(), 1 - STRIP_DAYS)),
    ]);
    if (wanted.current !== date) return; // another day was opened meanwhile
    setMeals(m);
    setTotals(Object.fromEntries(t.map((r) => [r.date, r.kcal])));
  }, [date]);
  useEffect(() => { setOpen(null); load(); }, [load]);

  async function analyse(uri: string | null) {
    if (!uri && !note.trim()) {
      Alert.alert('Describe your meal', 'Type what you ate, or add a photo.');
      return;
    }
    setBusy(true);
    try {
      const photo = uri ? await preparePhoto(uri) : null;
      const e = await estimateMeal(photo?.base64 ?? null, note);
      if (!e.items.length) {
        Alert.alert('No food found', 'Try a clearer photo or describe the meal.');
        return;
      }
      setDraft({
        name: e.meal_name,
        type,
        confidence: e.confidence,
        assumptions: e.assumptions,
        thumb: photo?.thumb ?? null,
        rows: toRows(e.items),
        photo: photo?.base64 ?? null,
        note,
        fixes: [],
        before: null,
      });
    } catch (e) {
      Alert.alert('Could not estimate this meal', message(e));
    } finally {
      setBusy(false);
    }
  }

  function endDraft() {
    talk.current += 1;
    setDraft(null);
    setWrong('');
    setFixing('');
  }

  async function fix(q: string) {
    if (!draft || fixing || !q) return;
    const mine = talk.current;
    Keyboard.dismiss();
    setFixing(q);
    try {
      const { reply, meal } = await fixMeal(draft.photo, draft.note, asEstimate(draft), draft.fixes, q);
      if (talk.current !== mine) return;
      setDraft({
        ...draft,
        name: meal.meal_name,
        confidence: meal.confidence,
        assumptions: meal.assumptions,
        rows: toRows(meal.items),
        fixes: [...draft.fixes, { q, a: reply }],
        before: draft,
      });
      setWrong((w) => (w.trim() === q ? '' : w));
    } catch (e) {
      // What was typed stays in the box, so it can be sent again.
      if (talk.current === mine) Alert.alert('Could not correct this meal', message(e));
    } finally {
      if (talk.current === mine) setFixing('');
    }
  }

  // Android can close the app while the camera is open; this recovers the photo.
  useEffect(() => {
    ImagePicker.getPendingResultAsync().then((r) => {
      if (r && 'assets' in r && r.assets?.length) analyse(r.assets[0].uri);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function pick(source: 'camera' | 'gallery') {
    if (source === 'camera') {
      const p = await ImagePicker.requestCameraPermissionsAsync();
      if (!p.granted) {
        Alert.alert('Camera is off', 'Allow camera access in Android settings.');
        return;
      }
    }
    const r = source === 'camera'
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    if (!r.canceled) analyse(r.assets[0].uri);
  }

  async function save() {
    if (!draft) return;
    await addMeal({
      date,
      type: draft.type,
      name: draft.name,
      kcal: total(draft, 'kcal'),
      protein: total(draft, 'protein_g'),
      carbs: total(draft, 'carbs_g'),
      fat: total(draft, 'fat_g'),
      thumb: draft.thumb,
    });
    endDraft();
    setNote('');
    setPicked(null);
    load();
  }

  function setGrams(i: number, grams: number) {
    if (!draft) return;
    setDraft({
      ...draft,
      rows: draft.rows.map((x, j) => (j === i ? { ...x, grams: Math.max(0, grams) } : x)),
    });
  }

  function confirmDelete(m: Meal) {
    Alert.alert('Delete this meal?', m.name, [
      { text: 'Keep' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => { await deleteMeal(m.id); load(); },
      },
    ]);
  }

  const now = today();
  const label = dayLabel(date);
  const eaten = meals.reduce((a, m) => a + m.kcal, 0);
  const sum = (k: 'protein' | 'carbs' | 'fat') => meals.reduce((a, m) => a + m[k], 0);
  const protein = sum('protein') + (draft ? total(draft, 'protein_g') : 0);
  const carbs = sum('carbs') + (draft ? total(draft, 'carbs_g') : 0);
  const fat = sum('fat') + (draft ? total(draft, 'fat_g') : 0);
  const most = Math.max(protein, carbs, fat);

  return (
    <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
      <View style={[s.row, { justifyContent: 'space-between', minHeight: 50 }]}>
        <Text style={s.h1}>{label}</Text>
        {date !== now && <Btn quiet label="Back to today" onPress={() => setDate(now)} />}
      </View>
      <DayStrip date={date} totals={totals} target={target} onPick={setDate} />

      <View style={st.hero}>
        <Dial eaten={eaten} adding={draft ? total(draft, 'kcal') : 0} target={target} />
        <View style={[s.row, { gap: 18 }]}>
          <Macro label="Protein" grams={protein} most={most} color="#FF8FB8" />
          <Macro label="Carbs" grams={carbs} most={most} color={C.gold} />
          <Macro label="Fat" grams={fat} most={most} color="#6FD39B" />
        </View>
      </View>

      {draft ? (
        <Card>
          <Text style={s.h2}>Check before saving</Text>
          {/* Locked while a correction runs, so no change is lost when it arrives. */}
          <View pointerEvents={fixing ? 'none' : 'auto'} style={[{ gap: 12 }, fixing !== '' && { opacity: 0.5 }]}>
          <View style={s.row}>
            {draft.thumb && <Image source={{ uri: draft.thumb }} style={st.thumb} />}
            <View style={{ flex: 1 }}>
              <Field label="Meal" value={draft.name} onChangeText={(name) => setDraft({ ...draft, name })} />
            </View>
          </View>
          <Chips even options={TYPES} value={draft.type} onChange={(v) => setDraft({ ...draft, type: v })} />
          {draft.rows.map((r, i) => (
            <View key={i} style={st.food}>
              <View style={[s.row, { justifyContent: 'space-between' }]}>
                <Text style={[s.text, { flex: 1, fontWeight: '600' }]}>{r.base.name}</Text>
                <Text style={[s.text, { fontWeight: '700' }]}>
                  {Math.round(r.base.kcal * factor(r))} kcal
                </Text>
              </View>
              <View style={s.row}>
                <Btn quiet label="−" hint={`10 grams less ${r.base.name}`} onPress={() => setGrams(i, r.grams - 10)} />
                <TextInput
                  accessibilityLabel={`Grams of ${r.base.name}`}
                  keyboardType="number-pad"
                  selectTextOnFocus
                  value={String(r.grams)}
                  onChangeText={(t) => setGrams(i, Number(t.replace(/\D/g, '')) || 0)}
                  style={[s.input, st.grams]}
                />
                <Text style={s.soft}>g</Text>
                <Btn quiet label="+" hint={`10 grams more ${r.base.name}`} onPress={() => setGrams(i, r.grams + 10)} />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${r.base.name}`}
                  onPress={() => setDraft({ ...draft, rows: draft.rows.filter((_, j) => j !== i) })}
                  style={st.link}
                >
                  <Text style={st.linkText}>Remove</Text>
                </Pressable>
              </View>
            </View>
          ))}
          <Text style={s.h2}>Total {Math.round(total(draft, 'kcal'))} kcal</Text>
          <Text style={s.soft}>Confidence: {draft.confidence}. {draft.assumptions}</Text>
          </View>

          <View style={st.talk}>
            <Text style={s.h2}>Something wrong? Tell me</Text>
            {draft.fixes.map((x, i) => (
              <View key={i} style={{ gap: 6 }}>
                <Text style={[s.text, st.mine]}>{x.q}</Text>
                <Text style={[s.text, st.reply]}>{x.a}</Text>
              </View>
            ))}
            {fixing !== '' ? (
              <>
                <Text style={[s.text, st.mine]}>{fixing}</Text>
                <View style={[s.row, { minHeight: 44 }]}>
                  <ActivityIndicator color={C.accent} />
                  <Text style={s.text}>Checking your meal again</Text>
                </View>
              </>
            ) : (
              <>
                {draft.before && (
                  <Btn quiet label="Undo last correction" onPress={() => setDraft(draft.before)} />
                )}
                <View style={[s.row, { flexWrap: 'wrap', gap: 8 }]}>
                  {QUICK.map((q) => (
                    <Pressable
                      key={q} accessibilityRole="button" onPress={() => fix(q)}
                      style={({ pressed }) => [s.chip, { backgroundColor: C.pale }, pressed && { opacity: 0.6 }]}
                    >
                      <Text style={st.linkText}>{q}</Text>
                    </Pressable>
                  ))}
                </View>
                <Field
                  label="Your correction" multiline maxLength={500}
                  placeholder="It was 3 rotis, and the curry is paneer, not chicken"
                  value={wrong} onChangeText={setWrong}
                />
                <Btn quiet label="Correct it" disabled={!wrong.trim()} onPress={() => fix(wrong.trim())} />
              </>
            )}
          </View>

          <View style={s.row}>
            <Btn quiet label="Discard" onPress={endDraft} />
            <Btn
              grow label={`Save to ${date === now ? 'today' : label === 'Yesterday' ? 'yesterday' : label}`}
              disabled={!draft.rows.length || fixing !== ''} onPress={save}
            />
          </View>
        </Card>
      ) : (
        <Card>
          <Text style={s.h2}>
            {date === now ? 'What did you eat?' : `Add a meal you missed: ${label}`}
          </Text>
          <Chips even options={TYPES} value={type} onChange={setPicked} />
          <Field
            label="Details (optional with a photo)"
            placeholder="2 rotis with ghee, 1 katori dal"
            value={note}
            onChangeText={setNote}
            multiline
          />
          {busy ? (
            <View style={[s.row, { minHeight: 50 }]}>
              <ActivityIndicator color={C.accent} />
              <Text style={s.text}>Estimating your meal</Text>
            </View>
          ) : (
            <>
              <View style={s.row}>
                <Btn grow label="Take photo" onPress={() => pick('camera')} />
                <Btn grow label="From gallery" onPress={() => pick('gallery')} />
              </View>
              <Btn quiet label="Use text only" onPress={() => analyse(null)} />
            </>
          )}
        </Card>
      )}

      <SleepCard date={date} />

      {meals.length > 0 ? (
        <View>
          <Text style={[s.h2, { marginBottom: 4 }]}>Meals</Text>
          {meals.map((m, i) => (
            <Pressable
              key={m.id}
              accessibilityRole="button"
              accessibilityState={{ expanded: open === m.id }}
              onPress={() => setOpen(open === m.id ? null : m.id)}
              onLongPress={() => confirmDelete(m)}
              style={({ pressed }) => [
                st.meal, i > 0 && { borderTopWidth: 1, borderTopColor: '#D9CFE0' },
                pressed && { opacity: 0.6 },
              ]}
            >
              <View style={[s.row, { gap: 14 }]}>
                {m.thumb
                  ? <Image source={{ uri: m.thumb }} style={st.thumb} />
                  : <View style={[st.thumb, st.noPhoto]}><Text style={st.letter}>{m.name.charAt(0).toUpperCase()}</Text></View>}
                <View style={{ flex: 1 }}>
                  <Text style={[s.text, { fontWeight: '600' }]}>{m.name}</Text>
                  <Text style={s.soft}>{m.type}</Text>
                </View>
                <Text style={[s.text, { fontWeight: '700' }]}>{Math.round(m.kcal)} kcal</Text>
              </View>
              {open === m.id && (
                <View style={[s.row, { justifyContent: 'space-between', marginTop: 8 }]}>
                  <Text style={[s.soft, { flex: 1 }]}>
                    Protein {Math.round(m.protein)} g, carbs {Math.round(m.carbs)} g, fat {Math.round(m.fat)} g
                  </Text>
                  <Pressable accessibilityRole="button" onPress={() => confirmDelete(m)} style={st.link}>
                    <Text style={st.linkText}>Delete</Text>
                  </Pressable>
                </View>
              )}
            </Pressable>
          ))}
        </View>
      ) : (
        <Text style={s.soft}>
          Nothing logged {date === now ? 'yet today' : 'for this day'}. Add a meal above.
        </Text>
      )}
    </ScrollView>
  );
}

const st = StyleSheet.create({
  hero: { backgroundColor: C.deep, borderRadius: 28, padding: 20, paddingTop: 24, gap: 10 },
  macroNum: { fontSize: 17, fontWeight: '700', color: '#FFFFFF' },
  macroLabel: { fontSize: 14, color: C.deepSoft },
  track: { height: 6, borderRadius: 3, backgroundColor: '#5B3A62', overflow: 'hidden' },
  food: { gap: 8, paddingTop: 12, borderTopWidth: 1, borderTopColor: C.line },
  talk: { gap: 12, backgroundColor: C.bg, borderRadius: 16, padding: 14 },
  mine: {
    alignSelf: 'flex-end', maxWidth: '88%', backgroundColor: C.pale, borderRadius: 14, padding: 10,
  },
  reply: {
    alignSelf: 'flex-start', maxWidth: '88%', backgroundColor: C.card, borderRadius: 14, padding: 10,
  },
  grams: { minWidth: 72, textAlign: 'center', fontWeight: '700' },
  meal: { paddingVertical: 12 },
  thumb: { width: 54, height: 54, borderRadius: 14 },
  noPhoto: { backgroundColor: C.over, alignItems: 'center', justifyContent: 'center' },
  letter: { fontSize: 22, fontWeight: '800', color: C.deep },
  link: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 6, marginLeft: 'auto' },
  linkText: { fontSize: 15, fontWeight: '600', color: C.accent },
});
