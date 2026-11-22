/** The holidays a family sends something for, by their Hebrew date, and the symbol each is drawn as (HolidayMagic). */
export type Symbol = 'menorah' | 'pomegranate' | 'sukkah' | 'tree' | 'crown' | 'cup' | 'bonfire' | 'tablets';

export type Holiday = {
  name: string;
  /** the month as the browser's Hebrew calendar names it in English (in a leap year Purim is in "Adar II") */
  month: string[];
  day: number;
  /** its Hebrew date as people write it */
  date: string;
  /** what one sends for it */
  tip: string;
  /** the category its cards are in */
  topic: string;
  symbol: Symbol;
};

export const HOLIDAYS: Holiday[] = [
  { name: 'ראש השנה', month: ['Tishri'], day: 1, date: 'א׳ בתשרי', tip: 'ברכת שנה טובה למשפחה, לחברים ולקהילה.', topic: 'ברכות', symbol: 'pomegranate' },
  { name: 'סוכות', month: ['Tishri'], day: 15, date: 'ט״ו בתשרי', tip: 'הזמנה לשמחת בית השואבה ולאירועי החג.', topic: 'שמחת בית השואבה', symbol: 'sukkah' },
  { name: 'חנוכה', month: ['Kislev'], day: 25, date: 'כ״ה בכסלו', tip: 'ברכה לחג, הזמנה להדלקת נרות או למסיבת חנוכה.', topic: 'ברכות', symbol: 'menorah' },
  { name: 'ט״ו בשבט', month: ['Shevat'], day: 15, date: 'ט״ו בשבט', tip: 'ברכה לחג ולסדר ט״ו בשבט.', topic: 'ברכות', symbol: 'tree' },
  { name: 'פורים', month: ['Adar', 'Adar II'], day: 14, date: 'י״ד באדר', tip: 'כרטיס למשלוח מנות והזמנה לסעודת פורים.', topic: 'ברכות', symbol: 'crown' },
  { name: 'פסח', month: ['Nisan'], day: 15, date: 'ט״ו בניסן', tip: 'ברכת חג כשר ושמח, ממשפחה למשפחה.', topic: 'ברכות', symbol: 'cup' },
  { name: 'ל״ג בעומר', month: ['Iyar'], day: 18, date: 'י״ח באייר', tip: 'הזמנה לחלאקה, ברוב המשפחות ביום הזה.', topic: 'חלאקה', symbol: 'bonfire' },
  { name: 'שבועות', month: ['Sivan'], day: 6, date: 'ו׳ בסיון', tip: 'ברכה לחג מתן תורה.', topic: 'ברכות', symbol: 'tablets' },
];

const DAY = 86_400_000;
let hebrew: Intl.DateTimeFormat | null = null;

function hebrewDay(d: Date) {
  hebrew ??= new Intl.DateTimeFormat('en-u-ca-hebrew', { month: 'long', day: 'numeric' });
  const parts = hebrew.formatToParts(d);
  return { month: parts.find((p) => p.type === 'month')?.value ?? '', day: Number(parts.find((p) => p.type === 'day')?.value) };
}

/** the next `count` holidays within `ahead` days of `today` (today itself included), each with the days left to it */
export function nextHolidays(today: Date, count: number, ahead = 400): { holiday: Holiday; days: number }[] {
  // noon, so a change of clocks never skips or repeats a day
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12);
  const found: { holiday: Holiday; days: number }[] = [];
  for (let days = 0; days <= ahead && found.length < count; days++) {
    const { month, day } = hebrewDay(new Date(start.getTime() + days * DAY));
    const holiday = HOLIDAYS.find((h) => h.day === day && h.month.includes(month));
    if (holiday) found.push({ holiday, days });
  }
  return found;
}

/** the next holiday within `ahead` days of `today`, and how many days are left to it */
export const nextHoliday = (today: Date, ahead = 75) => nextHolidays(today, 1, ahead)[0] ?? null;

export const inDays = (n: number) =>
  n === 0 ? 'היום' : n === 1 ? 'מחר' : n === 2 ? 'בעוד יומיים' : n < 14 ? `בעוד ${n} ימים` : n < 21 ? 'בעוד שבועיים' : n < 60 ? `בעוד ${Math.round(n / 7)} שבועות` : n < 75 ? 'בעוד חודשיים' : `בעוד ${Math.round(n / 30)} חודשים`;
