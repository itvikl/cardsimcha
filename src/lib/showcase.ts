import type { CampaignBrand, CampaignWords } from './campaign';

/**
 * The business door's showcase: for each trade a campaign can be made for, a made-up business, the sentence its owner
 * "wrote", and the three ads that came out, each on one of the trade's catalogue designs (by family name). The door
 * draws them live from the designs, so a visitor sees finished ads with a business's own name, phone, colours and
 * logo, not templates waiting for details.
 */
export type ShowcaseAd = CampaignWords & { family: string };
export type Showcase = {
  trade: string;
  /** who the owner is, as the door says it ("טכנאי מיזוג") */
  who: string;
  brand: CampaignBrand;
  request: string;
  ads: ShowcaseAd[];
};

/** the sizes the door shows a showcase ad in */
export const SHOWCASE_SIZES = ['סטטוס', 'פוסט', 'A4'] as const;

export const SHOWCASES: Showcase[] = [
  {
    trade: 'מיזוג אוויר',
    who: 'טכנאי מיזוג',
    brand: { name: 'קור פלוס מיזוג', phone: '052-1234567', primary: '#0d3b57', accent: '#27b3c6' },
    request: 'מבצע חנוכה: 20% הנחה על התקנת מזגן, עד סוף החודש',
    ads: [
      {
        family: 'התקנה',
        headline: 'מבצע חנוכה: 20% הנחה',
        sub: 'על התקנת מזגן חדש, עד סוף החודש',
        points: ['עוזרים לבחור את המזגן', 'התקנה נקייה ומסודרת', 'הדרכה על המזגן החדש'],
        cta: 'לתיאום התקנה',
      },
      {
        family: 'חורף',
        headline: 'חורף חם, בהנחה של 20%',
        sub: 'התקנת מזגן לפני הקור, במחיר חנוכה',
        points: ['מזגן שמחמם את כל החדר', 'מגיעים בזמן שנוח לכם', 'משאירים את הבית נקי'],
        cta: 'להזמנת התקנה',
      },
      {
        family: 'תיקון',
        headline: 'נשארו ימים אחרונים',
        sub: '20% הנחה על התקנת מזגן, עד סוף החודש',
        points: ['מחיר ברור מראש', 'עבודה נקייה', 'זמינים גם בערב'],
        cta: 'לשריון מקום',
      },
    ],
  },
  {
    trade: 'ייעוץ משכנתאות',
    who: 'יועצת משכנתאות',
    brand: { name: 'נועה לוי · משכנתאות', phone: '054-7654321', primary: '#17423a', accent: '#d9a441' },
    request: 'פגישת ייעוץ ראשונה בחינם לזוגות צעירים',
    ads: [
      {
        family: 'החזר שמתאים למשפחה',
        headline: 'קונים דירה ראשונה?',
        sub: 'פגישת ייעוץ ראשונה בחינם לזוגות צעירים',
        points: ['כמה באמת אפשר לקחת', 'השוואה בין הבנקים', 'ליווי עד החתימה'],
        cta: 'לקביעת פגישה',
      },
      {
        family: 'שלוש שאלות',
        headline: 'שלוש שאלות לפני המשכנתא',
        sub: 'בפגישה הראשונה, בחינם, עונים עליהן יחד',
        points: ['איזה החזר חודשי נוח לכם?', 'איזה מסלול מתאים לכם?', 'מה לבקש מהבנק?'],
        cta: 'לפגישה בחינם',
      },
      {
        family: 'מתחילים נכון',
        headline: 'מתחילים נכון',
        sub: 'זוגות צעירים: הפגישה הראשונה עלינו',
        points: ['בודקים את התמונה המלאה', 'בונים תמהיל שמתאים לכם', 'מגיעים לבנק מוכנים'],
        cta: 'דברו איתי',
      },
    ],
  },
  {
    trade: 'ייעוץ עסקי',
    who: 'יועץ עסקי',
    brand: { name: 'מרום ייעוץ לעסקים', phone: '053-1112233', primary: '#2e1f5e', accent: '#f08a3c' },
    request: 'פגישת אבחון לעסק, שעה אחת, בחינם',
    ads: [
      {
        family: 'סדר בעסק',
        headline: 'שעה אחת שתעשה סדר',
        sub: 'פגישת אבחון לעסק, בחינם',
        points: ['איפה הכסף בורח', 'מה לעשות קודם', 'תוכנית ברורה להמשך'],
        cta: 'לקביעת אבחון',
      },
      {
        family: 'איפה הרווח',
        headline: 'איפה הרווח שלכם?',
        sub: 'שעה של אבחון, בלי תשלום ובלי התחייבות',
        points: ['בודקים מחירים ועלויות', 'מוצאים מה מרוויח', 'יוצאים עם צעד ראשון'],
        cta: 'לתיאום פגישה',
      },
      {
        family: 'הצעד הבא',
        headline: 'הצעד הבא של העסק',
        sub: 'מתחיל בפגישת אבחון חינם',
        points: ['מבט מבחוץ על העסק', 'סדר עדיפויות ברור', 'תוכנית לחודש הקרוב'],
        cta: 'דברו איתנו',
      },
    ],
  },
];

export const showcaseOf = (trade: string) => SHOWCASES.find((s) => s.trade === trade) ?? SHOWCASES[0];

/** three made-up businesses of one trade, for showing one design dressed in each one's details */
export const BRAND_SWAP: { trade: string; ad: number; brands: CampaignBrand[] } = {
  trade: 'מיזוג אוויר',
  ad: 0,
  brands: [
    { name: 'קור פלוס מיזוג', phone: '052-1234567', primary: '#0d3b57', accent: '#27b3c6' },
    { name: 'אוויר טוב', phone: '058-1234567', primary: '#1d4a36', accent: '#e2a93b' },
    { name: 'מיזוג הצפון', phone: '050-7654321', primary: '#5b1f2c', accent: '#e9b45a' },
  ],
};
