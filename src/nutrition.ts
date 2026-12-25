export type Profile = {
  sex: 'male' | 'female';
  birthYear: number;
  heightCm: number;
  goalKg: number;
  activity: number; // multiplier
  rate: number;     // kg per week
  notes: string;    // diet, allergies, plans
};

export type Weight = { date: string; kg: number };
// The night that ended on this date. Times are minutes after noon the day before.
export type Sleep = { date: string; bed: number; wake: number };

const pad = (n: number) => String(n).padStart(2, '0');
export const toKey = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => toKey(new Date());
export function fromKey(key: string) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(key: string, n: number) {
  const d = fromKey(key);
  d.setDate(d.getDate() + n);
  return toKey(d);
}

export const bmi = (kg: number, cm: number) => kg / (cm / 100) ** 2;

export function plan(p: Profile, kg: number) {
  const age = new Date().getFullYear() - p.birthYear;
  // Mifflin-St Jeor equation
  const bmr = 10 * kg + 6.25 * p.heightCm - 5 * age + (p.sex === 'male' ? 5 : -161);
  const maintenance = Math.round(bmr * p.activity);
  const floor = p.sex === 'male' ? 1500 : 1200;
  const deficit = kg > p.goalKg ? (p.rate * 7700) / 7 : 0;
  const wanted = maintenance - deficit;
  return {
    maintenance,
    floor,
    target: Math.round(Math.max(floor, wanted) / 10) * 10,
    hitFloor: wanted < floor,
  };
}

// Slope in kg/week over the last 28 days, or null if there is too little data
export function weeklyTrend(all: Weight[]): number | null {
  const start = addDays(today(), -28);
  const pts = all
    .filter((w) => w.date >= start)
    .map((w) => ({ x: fromKey(w.date).getTime() / 86400000, y: w.kg }));
  if (pts.length < 2) return null;
  const xs = pts.map((p) => p.x);
  if (Math.max(...xs) - Math.min(...xs) < 7) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / pts.length;
  const my = pts.reduce((a, p) => a + p.y, 0) / pts.length;
  const num = pts.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0);
  const den = pts.reduce((a, p) => a + (p.x - mx) ** 2, 0);
  return (num / den) * 7;
}

// 660 is 11 hours after noon: '11:00 pm'
export function clock(min: number) {
  const t = (min + 720) % 1440;
  const h = Math.floor(t / 60);
  return `${h % 12 || 12}:${pad(t % 60)} ${h < 12 ? 'am' : 'pm'}`;
}
export function hours(min: number) {
  const all = Math.round(min);
  const m = all % 60;
  return `${Math.floor(all / 60)} h${m ? ` ${m} min` : ''}`;
}

export const ENOUGH_SLEEP = 7 * 60; // CDC: 7 or more hours for adults aged 18 to 60

// How much more was eaten on days after a short night, or null with under 3 days of either kind.
export function sleepEffect(nights: Sleep[], kcal: Record<string, number>) {
  const short: number[] = [];
  const full: number[] = [];
  for (const n of nights) {
    if (n.date === today() || kcal[n.date] === undefined) continue; // today is not finished
    (n.wake - n.bed < ENOUGH_SLEEP ? short : full).push(kcal[n.date]);
  }
  if (short.length < 3 || full.length < 3) return null;
  const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  return { diff: mean(short) - mean(full), short: short.length, full: full.length };
}

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// 'Today', 'Yesterday' or 'Sat 19 Dec'
export function dayLabel(key: string) {
  if (key === today()) return 'Today';
  if (key === addDays(today(), -1)) return 'Yesterday';
  const d = fromKey(key);
  return `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}
