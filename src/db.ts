import * as SQLite from 'expo-sqlite';
import type { Profile, Sleep, Weight } from './nutrition';

const db = SQLite.openDatabaseSync('calories.db');
db.execSync(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS weights (date TEXT PRIMARY KEY NOT NULL, kg REAL NOT NULL);
  CREATE TABLE IF NOT EXISTS sleep (
    date TEXT PRIMARY KEY NOT NULL, bed INTEGER NOT NULL, wake INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS meals (
    id INTEGER PRIMARY KEY NOT NULL,
    date TEXT NOT NULL,
    type TEXT NOT NULL,
    name TEXT NOT NULL,
    kcal REAL NOT NULL,
    protein REAL NOT NULL,
    carbs REAL NOT NULL,
    fat REAL NOT NULL,
    thumb TEXT
  );
  CREATE INDEX IF NOT EXISTS meals_date ON meals(date);
`);

export type Meal = {
  id: number;
  date: string;
  type: string;
  name: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  thumb: string | null;
};

export async function getProfile(): Promise<Profile | null> {
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM kv WHERE key = ?', ['profile']);
  return row ? JSON.parse(row.value) : null;
}
export async function saveProfile(p: Profile) {
  await db.runAsync('INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)',
    ['profile', JSON.stringify(p)]);
}

// Coach questions and answers, oldest first.
export type Exchange = { date: string; q: string; a: string };
export async function getChat(): Promise<Exchange[]> {
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM kv WHERE key = ?', ['chat']);
  return row ? JSON.parse(row.value) : [];
}
export async function saveChat(chat: Exchange[]) {
  await db.runAsync('INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)',
    ['chat', JSON.stringify(chat)]);
}

export const getWeights = () =>
  db.getAllAsync<Weight>('SELECT date, kg FROM weights ORDER BY date');
export async function saveWeight(date: string, kg: number) {
  await db.runAsync('INSERT OR REPLACE INTO weights (date, kg) VALUES (?, ?)', [date, kg]);
}

export const getSleep = (date: string) =>
  db.getFirstAsync<Sleep>('SELECT date, bed, wake FROM sleep WHERE date = ?', [date]);
export const getLastSleep = () =>
  db.getFirstAsync<Sleep>('SELECT date, bed, wake FROM sleep ORDER BY date DESC LIMIT 1');
export const getSleepSince = (date: string) =>
  db.getAllAsync<Sleep>('SELECT date, bed, wake FROM sleep WHERE date >= ? ORDER BY date', [date]);
export async function saveSleep(n: Sleep) {
  await db.runAsync('INSERT OR REPLACE INTO sleep (date, bed, wake) VALUES (?, ?, ?)',
    [n.date, n.bed, n.wake]);
}

export const getMeals = (date: string) =>
  db.getAllAsync<Meal>('SELECT * FROM meals WHERE date = ? ORDER BY id', [date]);
export const getMealsSince = (date: string) =>
  db.getAllAsync<Omit<Meal, 'thumb'>>(
    `SELECT id, date, type, name, kcal, protein, carbs, fat
     FROM meals WHERE date >= ? ORDER BY date, id`, [date]);
export async function addMeal(m: Omit<Meal, 'id'>) {
  await db.runAsync(
    `INSERT INTO meals (date, type, name, kcal, protein, carbs, fat, thumb)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [m.date, m.type, m.name, m.kcal, m.protein, m.carbs, m.fat, m.thumb]);
}
export async function deleteMeal(id: number) {
  await db.runAsync('DELETE FROM meals WHERE id = ?', [id]);
}
// month is 'YYYY-MM'
export const getMonth = (month: string) =>
  db.getAllAsync<{ date: string; kcal: number }>(
    'SELECT date, SUM(kcal) AS kcal FROM meals WHERE date LIKE ? GROUP BY date',
    [`${month}-%`]);
export const getTotalsSince = (date: string) =>
  db.getAllAsync<{ date: string; kcal: number }>(
    'SELECT date, SUM(kcal) AS kcal FROM meals WHERE date >= ? GROUP BY date', [date]);
