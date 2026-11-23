/**
 * Campaign ideas: sentences an owner can start from, in their own voice. Shared by the server (which asks the model for
 * fresh ones each day) and the pages (which show these fixed ones until the fresh ones come, or if they don't).
 * An idea never carries a price, a percentage or a date: the owner adds those (`add` says what is worth adding),
 * since a campaign may only say numbers the owner gave.
 */
export type Idea = {
  /** a few words on the chip ("מבצע חנוכה") */
  title: string;
  /** the sentence put in the request box, as the owner would write it */
  sentence: string;
  /** what the owner should add to it, when the idea needs a fact only they know ("כמה הנחה ועד מתי") */
  add?: string;
};

export const FALLBACK_IDEAS: Record<string, Idea[]> = {
  'מיזוג אוויר': [
    { title: 'מבצע חנוכה', sentence: 'מבצע חנוכה על התקנת מזגן חדש', add: 'כמה הנחה ועד מתי' },
    { title: 'בדיקה לפני החורף', sentence: 'בדיקת מזגן ומצב החימום לפני החורף' },
    { title: 'תיקון באותו יום', sentence: 'תיקון מזגנים באותו יום, גם בערב' },
    { title: 'ניקוי מזגנים', sentence: 'ניקוי וחיטוי מזגנים לאוויר נקי בבית', add: 'מחיר ליחידה' },
    { title: 'מזגנים לעסקים', sentence: 'התקנה ותחזוקה של מזגנים למשרדים וחנויות' },
    { title: 'החלפת מזגן ישן', sentence: 'החלפת מזגן ישן במזגן חסכוני בחשמל' },
  ],
  'ייעוץ משכנתאות': [
    { title: 'פגישה ראשונה חינם', sentence: 'פגישת ייעוץ ראשונה בחינם לזוגות צעירים' },
    { title: 'מחזור משכנתא', sentence: 'בדיקה אם כדאי לכם למחזר את המשכנתא' },
    { title: 'דירה ראשונה', sentence: 'ליווי לקוני דירה ראשונה, מהאישור העקרוני ועד החתימה' },
    { title: 'תחילת שנה', sentence: 'לפני שנה חדשה: בדיקה של ההחזר החודשי שלכם' },
    { title: 'משפרי דיור', sentence: 'ליווי למשפרי דיור: מכירה, קנייה ומשכנתא אחת ברורה' },
    { title: 'מול הבנק', sentence: 'אנחנו מנהלים בשבילכם את המשא ומתן מול הבנקים' },
  ],
  'ייעוץ עסקי': [
    { title: 'פגישת אבחון', sentence: 'פגישת אבחון לעסק, שעה אחת, בחינם' },
    { title: 'סדנה לבעלי עסקים', sentence: 'סדנה לבעלי עסקים קטנים על תמחור נכון', add: 'מתי ואיפה' },
    { title: 'תוכנית לשנה הבאה', sentence: 'בונים יחד תוכנית עבודה לעסק לשנה הקרובה' },
    { title: 'ליווי חודשי', sentence: 'ליווי חודשי לעסקים שרוצים לגדול' },
    { title: 'איפה הרווח', sentence: 'בדיקה של המחירים וההוצאות: איפה העסק מפסיד כסף' },
    { title: 'עסק חדש', sentence: 'ליווי לפתיחת עסק חדש, מהרעיון ועד הלקוח הראשון' },
  ],
};

export const fallbackIdeas = (trade: string) => FALLBACK_IDEAS[trade] ?? FALLBACK_IDEAS['מיזוג אוויר'];
