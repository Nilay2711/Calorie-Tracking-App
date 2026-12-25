import * as SecureStore from 'expo-secure-store';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { getMealsSince, getSleepSince, type Exchange } from './db';
import {
  addDays, clock, hours, plan, today, weeklyTrend, type Profile, type Weight,
} from './nutrition';

const MODEL = 'claude-sonnet-5-6';
const KEY_NAME = 'claude_api_key';

export const getKey = () => SecureStore.getItemAsync(KEY_NAME);
export const saveKey = (k: string) => SecureStore.setItemAsync(KEY_NAME, k.trim());

type Block =
  | { type: 'text'; text: string }
  | { type: 'image'; source: { type: 'base64'; media_type: 'image/jpeg'; data: string } };

type Message = { role: 'user' | 'assistant'; content: string | Block[] };

async function ask(system: string, messages: Message[], schema?: object): Promise<string> {
  const key = await getKey();
  if (!key) throw new Error('Add your Claude API key in the Profile tab first.');

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': key,
      'anthropic-version': '2026-10-21',
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 8000, // includes thinking tokens
      system,
      messages,
      ...(schema ? { output_config: { format: { type: 'json_schema', schema } } } : {}),
    }),
  });

  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message ?? `API error ${res.status}`);
  if (data.stop_reason !== 'end_turn') {
    throw new Error(`Claude stopped early (${data.stop_reason}). Please try again.`);
  }
  const texts = data.content.filter((b: { type: string }) => b.type === 'text');
  if (!texts.length) throw new Error('Claude returned an empty answer. Please try again.');
  return texts[texts.length - 1].text;
}

export async function preparePhoto(uri: string) {
  const image = await ImageManipulator
    .manipulate(uri, { maxWidth: 1280, maxHeight: 1280 }).renderAsync();
  const full = await image.saveAsync({ base64: true, compress: 0.8, format: SaveFormat.JPEG });
  const small = await ImageManipulator.manipulate(full.uri).resize({ width: 240 }).renderAsync();
  const thumb = await small.saveAsync({ base64: true, compress: 0.6, format: SaveFormat.JPEG });
  return { base64: full.base64!, thumb: `data:image/jpeg;base64,${thumb.base64}` };
}

export type FoodItem = {
  name: string;
  grams: number;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
};
export type Estimate = {
  meal_name: string;
  items: FoodItem[];
  confidence: 'low' | 'medium' | 'high';
  assumptions: string;
};

const num = { type: 'number' };
const str = { type: 'string' };
const mealSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['meal_name', 'items', 'confidence', 'assumptions'],
  properties: {
    meal_name: str,
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'grams', 'kcal', 'protein_g', 'carbs_g', 'fat_g'],
        properties: { name: str, grams: num, kcal: num, protein_g: num, carbs_g: num, fat_g: num },
      },
    },
    confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
    assumptions: str,
  },
};

const mealRules = `You estimate calories and macros from meal photos and descriptions, including Indian home food.
List each food separately, with grams and values for the whole portion shown.
Count likely cooking oil, ghee, sugar and sauces. Trust the person's note over the photo.
Use confidence "low" when portion size or ingredients are hard to see.
In "assumptions", say in one or two short sentences what you assumed.`;

export async function estimateMeal(base64: string | null, note: string): Promise<Estimate> {
  const content: Block[] = [];
  if (base64) {
    content.push({
      type: 'image',
      source: { type: 'base64', media_type: 'image/jpeg', data: base64 },
    });
  }
  content.push({
    type: 'text',
    text: `Estimate the nutrition of this meal.\nNote from the person: ${note.trim() || 'none'}`,
  });
  const text = await ask(
    `${mealRules}\nIf there is no food, return an empty items list.`,
    [{ role: 'user', content }],
    mealSchema,
  );
  return JSON.parse(text);
}

export type Fix = { q: string; a: string };

// Corrects an estimate from what the person says, looking at the photo again.
export async function fixMeal(
  base64: string | null, note: string, now: Omit<Estimate, 'confidence'>, earlier: Fix[], q: string,
): Promise<{ reply: string; meal: Estimate }> {
  const content: Block[] = [];
  if (base64) {
    content.push({
      type: 'image',
      source: { type: 'base64', media_type: 'image/jpeg', data: base64 },
    });
  }
  content.push({
    type: 'text',
    text: `Original note: ${note.trim() || 'none'}
Current estimate, including amounts the person changed by hand:
${JSON.stringify(now)}
Earlier corrections, already applied:
${earlier.map((x) => `Person: ${x.q}\nYou: ${x.a}`).join('\n') || 'none'}

The person now says: ${q}`,
  });
  const text = await ask(
    `${mealRules}
The person is checking your estimate before saving it. Apply what they say and return the whole meal.
Believe them about which foods they had, how many, and how they were cooked, even if the photo looks different.
Keep every food they did not mention exactly as it is, with the same grams and values.
Update the meal name only if the foods changed.
If they only ask a question, answer it and return the meal unchanged.
In "reply", say in one or two short plain sentences what you changed. Ask at most one question, and only if the answer would change the calories a lot.`,
    [{ role: 'user', content }],
    {
      type: 'object', additionalProperties: false, required: ['reply', 'meal'],
      properties: { reply: str, meal: mealSchema },
    },
  );
  return JSON.parse(text);
}

export type CoachKind = 'next' | 'week' | 'swaps' | 'trend';
const questions: Record<CoachKind, string> = {
  next: 'Suggest 3 options for my next meal today that fit my remaining calories and preferences. Give rough portions and calories.',
  week: 'Review my last 7 days: what went well, one or two patterns you see, and one small change for next week.',
  swaps: 'Pick up to 4 meals I eat often and suggest a realistic swap for each, with the rough calorie difference.',
  trend: 'Explain my weight trend against my goal, and say whether my plan looks on track.',
};

// Everything the coach knows about the person, read fresh for each question.
async function coachData(p: Profile, weights: Weight[]) {
  const now = today();
  const kg = weights[weights.length - 1].kg;
  const { target, maintenance, floor } = plan(p, kg);
  const meals = await getMealsSince(addDays(now, -13));
  const days = new Set(meals.map((m) => m.date)).size;
  const nights = await getSleepSince(addDays(now, -13));
  const slope = weeklyTrend(weights);
  const eaten = meals.filter((m) => m.date === now).reduce((a, m) => a + m.kcal, 0);
  const log = meals.map((m) =>
    `${m.date} ${m.type}: ${m.name}, ${Math.round(m.kcal)} kcal, P${Math.round(m.protein)} C${Math.round(m.carbs)} F${Math.round(m.fat)}`,
  ).join('\n');

  const rules = `You are a practical, kind nutrition coach inside a personal calorie app.
Calories are estimates, and unlogged meals may be missing, so say so when it matters.
Always respect the allergies and food preferences given.
Never suggest a daily intake below ${floor} kcal, skipping meals, fasting to compensate, or supplements for weight loss.
Sleep can affect appetite and energy, so mention it when it matters, but never change the calorie target because of it.
If anything looks medically concerning, including ongoing poor sleep, suggest seeing a doctor or dietitian.
Answer in under 180 words of plain text, with no markdown.`;
  const data = `Now: ${new Date().toString()}
Profile: ${p.sex}, born ${p.birthYear}, ${p.heightCm} cm, ${kg} kg, goal ${p.goalKg} kg
Preferences and plans: ${p.notes || 'none given'}
Estimated maintenance: ${maintenance} kcal. Daily target: ${target} kcal
Eaten today: ${Math.round(eaten)} kcal. Remaining: ${Math.round(target - eaten)} kcal
Planned loss: ${p.rate} kg/week. Measured trend: ${slope === null ? 'not enough data' : `${slope.toFixed(2)} kg/week`}
Meals in the last 14 days:
${log || 'none'}
Sleep in the last 14 days, by the date of waking:
${nights.map((n) => `${n.date}: ${hours(n.wake - n.bed)}, ${clock(n.bed)} to ${clock(n.wake)}`).join('\n') || 'none logged'}`;
  return { rules, data, days, slope };
}

export async function coach(kind: CoachKind, p: Profile, weights: Weight[]) {
  const { rules, data, days, slope } = await coachData(p, weights);
  if ((kind === 'week' || kind === 'swaps') && days < 3) {
    throw new Error('Log meals on at least 3 days first.');
  }
  if (kind === 'trend' && slope === null) {
    throw new Error('Log your weight at least twice, a week or more apart, first.');
  }
  return ask(
    `${rules}\nUse only the data given.`,
    [{ role: 'user', content: `${data}\n\n${questions[kind]}` }],
  );
}

// Answers a typed question. The last few exchanges go along so follow-ups make sense.
export async function askCoach(q: string, history: Exchange[], p: Profile, weights: Weight[]) {
  const { rules, data } = await coachData(p, weights);
  const past = history.slice(-6).flatMap((x): Message[] => [
    { role: 'user', content: `[Asked on ${x.date}] ${x.q}` },
    { role: 'assistant', content: x.a },
  ]);
  return ask(
    `${rules}
Answer the person's questions about food, nutrition, exercise, weight and their own log.
For facts about the person, use only the data below, which is newer than anything earlier in the chat.
For general questions, use well-established knowledge and say when you are unsure.
If a question is about something else, say briefly that you can only help with food and fitness.

${data}`,
    [...past, { role: 'user', content: q }],
  );
}