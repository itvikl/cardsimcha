'use client';

import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import Link from 'next/link';
import { applyCarousel, categoryHref, defaultCards, GENERAL_TOPIC, topicAudience, type CarouselSetting } from '@/lib/categories';
import { inDays, nextHolidays, type Holiday } from '@/lib/holidays';
import b from './businessPro.module.css';

type Published = { id: string; name: string; topic: string | null; thumbnail: string | null; width_mm: number; height_mm: number };

/** the sizes one ad is made in, as its name ends ("סדר בעסק · A5"), in the order they are shown */
const SIZES = ['פוסט', 'סטטוס', 'A4', 'A5', 'רבע עמוד'];
const SIZE_END = new RegExp(`\\s*·\\s*(${SIZES.join('|')})\\s*$`);
const UNFINISHED = /תבנית חדשה|ייבוא/;
/** each size's shape (width over height); a template whose page isn't the shape its name says was changed by hand */
const SHAPE: Record<string, number> = { 'פוסט': 1, 'סטטוס': 9 / 16, A4: 210 / 297, A5: 148 / 210, 'רבע עמוד': 105 / 148 };
const trueToSize = (size: string, t: Published) => !SHAPE[size] || Math.abs(t.width_mm / t.height_mm / SHAPE[size] - 1) < 0.05;

/** one ad and every size it was made in */
type Family = { name: string; topic: string; sizes: { size: string; t: Published }[] };

/** the ads of a list, each once, with all its sizes (the catalogue keeps a template per size) */
function families(list: Published[]): Family[] {
  const byName = new Map<string, Family>();
  for (const t of list) {
    if (!t.thumbnail || UNFINISHED.test(t.name)) continue;
    const size = t.name.match(SIZE_END)?.[1] ?? '';
    // a page that isn't its size's shape would show cut off, under that size's name
    if (!trueToSize(size, t)) continue;
    const name = t.name.replace(SIZE_END, '').trim();
    const topic = t.topic || GENERAL_TOPIC;
    const key = topic + '|' + name;
    const f = byName.get(key) ?? byName.set(key, { name, topic, sizes: [] }).get(key)!;
    f.sizes.push({ size, t });
  }
  for (const f of byName.values()) f.sizes.sort((x, y) => (SIZES.indexOf(x.size) + 1 || 99) - (SIZES.indexOf(y.size) + 1 || 99));
  return [...byName.values()];
}

/** the size a family is shown in on its card: a printed page reads best, a post next */
const face = (f: Family) => f.sizes.find((s) => s.size === 'A4') ?? f.sizes.find((s) => s.size === 'פוסט') ?? f.sizes[0];

/** what a business might post for each holiday */
const BUSINESS_TIP: Record<string, string> = {
  'ראש השנה': 'ברכת שנה טובה ללקוחות, ומבצע לפתיחת השנה.',
  'סוכות': 'שעות פתיחה בחול המועד ומבצעי חג.',
  'חנוכה': 'עונת המתנות: מבצעים, שוברי מתנה וברכת חג ללקוחות.',
  'ט״ו בשבט': 'מבצע עונתי ופוסט ברכה קליל.',
  'פורים': 'מבצעי משלוח מנות ושעות פתיחה מיוחדות.',
  'פסח': 'מבצעים לפני החג, ושעות הפעילות בחג עצמו.',
  'ל״ג בעומר': 'אירועים בחוץ: ציוד, אוכל ופעילויות.',
  'שבועות': 'מבצע חג קצר וברכה ללקוחות.',
};

/** the categories whose cover is a real photograph; the others have a drawn cover, and get a line icon instead */
const PHOTO = new Set(['ייעוץ משכנתאות', 'מיזוג אוויר', 'ייעוץ עסקי', 'זמני שבת']);

/* ---------------------------------------------------------- line icons, 24 × 24, drawn in the text's colour */
const Icon = ({ children, size = 24 }: { children: ReactNode; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);
const ICONS: Record<string, ReactNode> = {
  upload: <><path d="M12 15V4" /><path d="m7 9 5-5 5 5" /><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" /></>,
  layout: <><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M3 9h18" /><path d="M9 21V9" /></>,
  send: <><path d="m22 2-7 20-4-9-9-4Z" /><path d="M22 2 11 13" /></>,
  check: <path d="m5 12 5 5L20 7" />,
  badge: <><circle cx="12" cy="9" r="6" /><path d="m8.5 13.8-1.5 7.2 5-3 5 3-1.5-7.2" /></>,
  tag: <><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z" /><circle cx="7.5" cy="7.5" r="1.5" /></>,
  store: <><path d="M3 9 4.5 4h15L21 9" /><path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0" /><path d="M5 12v8h14v-8" /><path d="M10 20v-5h4v5" /></>,
  phone: <><rect x="6" y="2" width="12" height="20" rx="2.5" /><path d="M11 18h2" /></>,
  sparkle: <><path d="M12 3v4M12 17v4M3 12h4M17 12h4" /><path d="m6 6 2 2M16 16l2 2M6 18l2-2M16 8l2-2" /></>,
  arrow: <path d="M19 12H5m6-6-6 6 6 6" />,
  calendar: <><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M3 9h18M8 2v4M16 2v4" /></>,
};
const CATEGORY_ICON: Record<string, string> = { 'לוגו': 'badge', 'מודעות מבצע': 'tag', 'פתיחת עסק': 'store', 'פוסטים לרשתות': 'phone', 'מודעה חופשית': 'layout' };

/**
 * The business door on trial (/wall/business): a quiet, near-black page with one electric blue, for owners who
 * came to advertise. A live demonstration of what they get (one real ad from the catalogue changing between its
 * sizes, with their details marked on it), three steps, the trades with their ads (each ad once, with how many sizes
 * it comes in), what to post for the coming holidays, and a closing call. It replaces nothing yet: /business is as it was.
 */
export function BusinessPro() {
  const [templates, setTemplates] = useState<Published[]>([]);
  const [carousel, setCarousel] = useState<CarouselSetting[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      fetch('/api/templates').then((r) => (r.ok ? r.json() : [])),
      fetch('/api/carousel').then((r) => (r.ok ? r.json() : [])).catch(() => []),
    ])
      .then(([t, c]: [Published[], CarouselSetting[]]) => {
        setTemplates(t);
        setCarousel(c);
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  /** the business trades in the admin's order, each with its ads */
  const trades = useMemo(() => {
    const mine = templates.filter((t) => topicAudience(t.topic || GENERAL_TOPIC, carousel) === 'business');
    const all = families(mine);
    return applyCarousel(defaultCards(templates), carousel)
      .filter((c) => !c.hidden && topicAudience(c.name, carousel) === 'business')
      .map((c) => ({ name: c.name, image: c.image, ads: all.filter((f) => f.topic === c.name) }))
      .filter((c) => c.ads.length > 0);
  }, [templates, carousel]);

  /** the demonstration's ad: the first that comes in a post, a status and a printed page */
  const demo = useMemo(() => {
    for (const trade of trades) {
      const f = trade.ads.find((a) => ['פוסט', 'סטטוס', 'A4'].every((s) => a.sizes.some((x) => x.size === s)));
      if (f) return f;
    }
    return trades[0]?.ads.find((a) => a.sizes.length > 1) ?? null;
  }, [trades]);

  const trade = trades.find((t) => t.name === picked) ?? trades[0];

  return (
    <div className={b.page}>
      <div className={b.glow} aria-hidden="true" />

      {/* ── first screen ─────────────────────────── */}
      <section className={`${b.wrap} ${b.hero}`}>
        <div className={b.heroText}>
          <nav className={b.doors} aria-label="בשביל מי העיצוב">
            <Link href="/wall">לשמחה</Link>
            <Link href="/wall/business" aria-current="page">לעסק</Link>
          </nav>
          <span className={b.eyebrow}>לבעלי עסקים</span>
          <h1 className={b.title}>
            מודעות מקצועיות לעסק שלך, <span className={b.blue}>עם הלוגו שלך, תוך דקות.</span>
          </h1>
          <p className={b.lead}>
            בוחרים מודעה מוכנה לתחום שלכם, והיא יוצאת עם הלוגו, הטלפון והצבעים של העסק, בכל הגדלים: פוסט, סטטוס ודפוס.
          </p>
          <div className={b.actions}>
            <Link href="/business/brand" className={b.primary}>
              להתחיל עם הלוגו שלי
              <Icon size={18}>{ICONS.arrow}</Icon>
            </Link>
            <a href="#designs" className={b.secondary}>לראות מודעות</a>
          </div>
          <ul className={b.checks}>
            {['בלי גרפיקאי', 'כל הגדלים בלחיצה', 'מוכן לוואטסאפ, לאינסטגרם ולדפוס'].map((c) => (
              <li key={c}>
                <Icon size={16}>{ICONS.check}</Icon>
                {c}
              </li>
            ))}
          </ul>
        </div>
        <Demo family={demo} />
      </section>

      {/* ── how it works ─────────────────────────── */}
      <section className={`${b.wrap} ${b.section}`} aria-labelledby="steps-title">
        <h2 id="steps-title" className={b.h2}>שלושה צעדים, ומודעה בחוץ</h2>
        <ol className={b.steps}>
          {[
            { icon: 'upload', title: 'מעלים לוגו ופרטים', text: 'פעם אחת: לוגו, טלפון, כתובת וצבעי העסק. מכאן כל מודעה יוצאת איתם.' },
            { icon: 'layout', title: 'בוחרים מודעה', text: 'מודעות שנכתבו לתחום שלכם, מוכנות לעריכה. משנים מילה או מחיר ושומרים.' },
            { icon: 'send', title: 'מפרסמים בכל מקום', text: 'אותה מודעה בפוסט, בסטטוס ובדפוס. מורידים ושולחים בוואטסאפ.' },
          ].map((s, i) => (
            <li key={s.title} className={b.step}>
              <span className={b.stepIcon}><Icon>{ICONS[s.icon]}</Icon></span>
              <span className={b.stepNum}>{String(i + 1).padStart(2, '0')}</span>
              <h3>{s.title}</h3>
              <p>{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* ── trades and their ads ─────────────────── */}
      <section id="designs" className={`${b.wrap} ${b.section}`} aria-labelledby="designs-title">
        <h2 id="designs-title" className={b.h2}>בחרו את התחום שלכם</h2>
        {!loaded && <p className={b.muted}>טוען…</p>}
        <div className={b.trades} role="tablist" aria-label="תחומים">
          {trades.map((t) => (
            <button
              key={t.name}
              type="button"
              role="tab"
              aria-selected={t.name === trade?.name}
              className={b.trade}
              onClick={() => setPicked(t.name)}
            >
              {PHOTO.has(t.name) && t.image ? (
                <img src={t.image} alt="" className={b.tradePhoto} />
              ) : (
                <span className={b.tradeIcon}><Icon size={26}>{ICONS[CATEGORY_ICON[t.name] ?? 'sparkle']}</Icon></span>
              )}
              <span className={b.tradeName}>{t.name}</span>
              <span className={b.tradeCount}>{t.ads.length === 1 ? 'מודעה אחת' : `${t.ads.length} מודעות`}</span>
            </button>
          ))}
        </div>
        {trade && (
          <div className={b.ads} role="tabpanel" aria-label={trade.name}>
            {trade.ads.slice(0, 8).map((f) => {
              const shown = face(f);
              return (
                <Link key={f.name} href={categoryHref(trade.name, 'business')} className={b.ad}>
                  <span className={b.adFrame}>
                    <img src={shown.t.thumbnail!} alt={f.name} loading="lazy" decoding="async" />
                  </span>
                  <span className={b.adName}>{f.name}</span>
                  <span className={b.adSizes} title={f.sizes.map((s) => s.size).filter(Boolean).join(', ')}>
                    {f.sizes.length > 1 ? `${f.sizes.length} גדלים` : f.sizes[0].size || 'גודל אחד'}
                  </span>
                </Link>
              );
            })}
          </div>
        )}
        {trade && (
          <Link href={categoryHref(trade.name, 'business')} className={b.more}>
            לכל המודעות של {trade.name}
            <Icon size={18}>{ICONS.arrow}</Icon>
          </Link>
        )}
      </section>

      <Timeline />

      {/* ── closing call ─────────────────────────── */}
      <section className={b.wrap}>
        <div className={b.closing}>
          <h2>המודעה הבאה של העסק, מוכנה בדקות</h2>
          <p>מעלים לוגו ופרטים פעם אחת, וכל מודעה באתר יוצאת עם המיתוג שלכם.</p>
          <div className={b.actions}>
            <Link href="/business/brand" className={b.primary}>
              להתחיל עם הלוגו שלי
              <Icon size={18}>{ICONS.arrow}</Icon>
            </Link>
            <Link href="/business/calendar" className={b.secondary}>לוח שיווק</Link>
          </div>
        </div>
      </section>

      <footer className={`${b.wrap} ${b.footer}`}>
        <span>© {new Date().getFullYear()} סטודיו עיצוב · מודעות לעסקים</span>
        <nav aria-label="האתר">
          <Link href="/wall">לשמחה</Link>
          <Link href="/business/brand">לוגו ופרטי העסק</Link>
          <Link href="/accessibility">הצהרת נגישות</Link>
        </nav>
      </footer>
    </div>
  );
}

/** the cycle of sizes in the demonstration, and how long each stays */
const HOLD_MS = 2800;
/** how long the frame takes to change shape (businessPro.module.css .frame) */
const MORPH_MS = 800;
/** the frame's largest box, in px; it takes each size's shape inside it */
const FRAME = { w: 340, h: 440 };

/**
 * One real ad from the catalogue in a frame that takes the shape of each size it comes in (a post, a status, a
 * printed page) in turn, with the business's details marked round it. Still with reduced motion: then it stays on
 * its first size, and the sizes can be picked by hand.
 */
function Demo({ family }: { family: Family | null }) {
  // the size the frame has the shape of, and the one whose picture shows: the picture leaves, the frame changes
  // shape, and the next picture comes once it has (in a frame of another shape it would show cut)
  const [at, setAt] = useState(0);
  const [shown, setShown] = useState(0);
  const [auto, setAuto] = useState(true);
  const sizes = family?.sizes.slice(0, 4) ?? [];

  useEffect(() => {
    if (!auto || sizes.length < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setInterval(() => setAt((i) => (i + 1) % sizes.length), HOLD_MS);
    return () => clearInterval(timer);
  }, [auto, sizes.length]);
  useEffect(() => {
    if (at === shown) return;
    setShown(-1);
    const timer = setTimeout(() => setShown(at), MORPH_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at]);

  if (!family) return <div className={b.demo} aria-hidden="true" />;
  const current = sizes[at % sizes.length];
  const ratio = current.t.width_mm / current.t.height_mm;
  const w = ratio >= FRAME.w / FRAME.h ? FRAME.w : FRAME.h * ratio;
  const h = w / ratio;

  return (
    <div className={b.demo}>
      <div className={b.stage}>
        {/* its width and height change together, so the frame visibly takes the next size's shape */}
        <div className={b.frame} data-empty={shown !== at % sizes.length} style={{ '--w': `${w}px`, '--h': `${h}px` } as CSSProperties}>
          {sizes.map((s, i) => (
            <img key={s.t.id} src={s.t.thumbnail!} alt={i === at % sizes.length ? `${family.name}, ${s.size}` : ''} data-on={i === shown} />
          ))}
        </div>
        <span className={`${b.chip} ${b.chip1}`}><Icon size={15}>{ICONS.check}</Icon>הלוגו של העסק</span>
        <span className={`${b.chip} ${b.chip2}`}><Icon size={15}>{ICONS.check}</Icon>טלפון וכתובת</span>
        <span className={`${b.chip} ${b.chip3}`}><Icon size={15}>{ICONS.check}</Icon>צבעי המותג</span>
      </div>
      <div className={b.sizeTabs} role="group" aria-label="גדלים">
        {sizes.map((s, i) => (
          <button
            key={s.t.id}
            type="button"
            aria-pressed={i === at % sizes.length}
            onClick={() => {
              setAuto(false);
              setAt(i);
            }}
          >
            {s.size || 'מקורי'}
          </button>
        ))}
      </div>
    </div>
  );
}

/** what to post for the next four holidays, by the Hebrew calendar, worked out in the visitor's browser */
function Timeline() {
  const [list, setList] = useState<{ holiday: Holiday; days: number }[]>([]);
  useEffect(() => setList(nextHolidays(new Date(), 4)), []);
  if (!list.length) return null;
  return (
    <section className={`${b.wrap} ${b.section}`} aria-labelledby="timeline-title">
      <div className={b.sectionHead}>
        <h2 id="timeline-title" className={b.h2}>מה לפרסם בחודשים הקרובים</h2>
        <Link href="/business/calendar" className={b.headLink}>
          <Icon size={18}>{ICONS.calendar}</Icon>
          ללוח השיווק המלא
        </Link>
      </div>
      <ol className={b.timeline}>
        {list.map(({ holiday, days }, i) => (
          <li key={holiday.name} className={b.event} data-next={i === 0}>
            <span className={b.node} aria-hidden="true" />
            <span className={b.when}>{i === 0 ? `הבא בתור · ${inDays(days)}` : inDays(days)}</span>
            <strong className={b.eventName}>{holiday.name}</strong>
            <span className={b.eventDate}>{holiday.date}</span>
            <p className={b.eventTip}>{BUSINESS_TIP[holiday.name]}</p>
            <Link href={categoryHref('מודעות מבצע', 'business')} className={b.eventLink}>
              למודעות מבצע
              <Icon size={16}>{ICONS.arrow}</Icon>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
