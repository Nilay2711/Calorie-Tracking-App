import { useState } from 'react';
import { Alert, ScrollView, Text } from 'react-native';
import { saveKey } from './claude';
import { saveProfile, saveWeight } from './db';
import { bmi, plan, today, type Profile, type Weight } from './nutrition';
import { Btn, Card, Chips, Field, s } from './ui';

export default function ProfileScreen({ profile, weights, reload }: {
  profile: Profile | null; weights: Weight[]; reload: () => Promise<void>;
}) {
  const current = weights[weights.length - 1]?.kg;
  const [sex, setSex] = useState<Profile['sex']>(profile?.sex ?? 'male');
  const [year, setYear] = useState(profile ? String(profile.birthYear) : '');
  const [height, setHeight] = useState(profile ? String(profile.heightCm) : '');
  const [weight, setWeight] = useState(current ? String(current) : '');
  const [goal, setGoal] = useState(profile ? String(profile.goalKg) : '');
  const [activity, setActivity] = useState(profile?.activity ?? 1.2);
  const [rate, setRate] = useState(profile?.rate ?? 0.5);
  const [notes, setNotes] = useState(profile?.notes ?? '');
  const [key, setKey] = useState('');

  async function save() {
    const p: Profile = {
      sex, activity, rate, notes,
      birthYear: Number(year), heightCm: Number(height), goalKg: Number(goal),
    };
    const kg = Number(weight);
    const age = new Date().getFullYear() - p.birthYear;
    if (!(age >= 18 && age <= 100)) {
      return Alert.alert('Check your birth year', 'These formulas are for adults aged 18 and over.');
    }
    if (!(p.heightCm >= 120 && p.heightCm <= 230) || !(kg >= 30 && kg <= 300)) {
      return Alert.alert('Check height and weight', 'Use cm and kg.');
    }
    if (!(p.goalKg > 0) || bmi(p.goalKg, p.heightCm) < 18.5) {
      return Alert.alert('Choose a higher goal weight',
        'This goal would be below a BMI of 18.5, which counts as underweight.');
    }
    await saveProfile(p);
    if (kg !== current) await saveWeight(today(), kg);
    if (key.trim()) await saveKey(key);
    setKey('');
    await reload();
    const r = plan(p, kg);
    Alert.alert('Saved',
      `Your daily target is ${r.target} kcal.` +
      (r.hitFloor ? ' It is held at a safe minimum, so loss may be slower than you chose.' : ''));
  }

  return (
    <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
      <Card>
        <Text style={s.h1}>Your details</Text>
        <Text style={s.soft}>Sex used in the calorie formula</Text>
        <Chips
          value={sex} onChange={setSex}
          options={[{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }]}
        />
        <Field label="Birth year" keyboardType="number-pad" value={year} onChangeText={setYear} />
        <Field label="Height (cm)" keyboardType="decimal-pad" value={height} onChangeText={setHeight} />
        <Field label="Current weight (kg)" keyboardType="decimal-pad" value={weight} onChangeText={setWeight} />
        <Field label="Goal weight (kg)" keyboardType="decimal-pad" value={goal} onChangeText={setGoal} />
        <Text style={s.soft}>Activity</Text>
        <Chips
          value={activity} onChange={setActivity}
          options={[
            { value: 1.2, label: 'Mostly sitting' },
            { value: 1.375, label: 'Light, 1-3 days a week' },
            { value: 1.55, label: 'Moderate, 3-5 days' },
            { value: 1.725, label: 'Hard, 6-7 days' },
          ]}
        />
        <Text style={s.soft}>Pace</Text>
        <Chips
          value={rate} onChange={setRate}
          options={[
            { value: 0.25, label: '0.25 kg a week' },
            { value: 0.5, label: '0.5 kg a week' },
          ]}
        />
        <Field
          label="Food preferences, allergies and plans" multiline
          placeholder="Vegetarian, gym on Mon/Wed/Fri, eat out on Sundays"
          value={notes} onChangeText={setNotes}
        />
      </Card>
      <Card>
        <Text style={s.h2}>Claude API key</Text>
        <Field
          label="Leave empty to keep the saved key" secureTextEntry
          autoCapitalize="none" autoCorrect={false}
          value={key} onChangeText={setKey}
        />
      </Card>
      <Btn label="Save" onPress={save} />
    </ScrollView>
  );
}