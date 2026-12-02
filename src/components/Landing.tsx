'use client';

import { Fragment, useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { SiteFooter } from './SiteFooter';
import { AdHistory } from './AdHistory';
import { HowItWorks } from './HowItWorks';
import { MirrorRing, type RingItem } from './MirrorRing';
import { HolidayMagic } from './HolidayMagic';
import s from './festive.module.css';
import { shownName, UNFINISHED } from '@/lib/designNames';
import { applyCarousel, categoryHref, defaultCards, GENERAL_TOPIC, groupHref, PRIVATE_GROUPS, quickName, topicAudience, type Audience, type CarouselSetting } from '@/lib/categories';

type Published = { id: string; name: string; topic: string | null; thumbnail: string | null; price: number | null; featuredAt: string | null };


async function api<T>(url: string): Promise<T> {
  const res = await fetch(url);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'שגיאה לא צפויה');
  return data as T;
}

const DOORS: { audience: Audience; href: string; label: string }[] = [
  { audience: 'private', href: '/', label: 'לשמחה' },
  { audience: 'business', href: '/business', label: 'לעסק' },
];

/** icon per category name — emoji for quick rendering */
const CAT_ICON: Record<string, string> = {
  'חתונה': '💍', 'אירוסין': '💒', 'קידוש': '🍷', 'שלום זכר': '👶',
  'ברית': '✡️', 'וואך נאכט': '🕯️', 'פדיון הבן': '🪙', 'חלאקה': '✂️',
  'בר מצווה': '📖', 'חנוכת הבית': '🏠', 'בית כנסת': '🕍', 'תעודות': '📜',
  'שמחת בית השואבה': '💧', 'ברכות': '💌', 'איחולים': '✨', 'מיתוג שמחה': '🎨',
  'ייעוץ משכנתאות': '🏡', 'מיזוג אוויר': '❄️', 'ייעוץ עסקי': '💼',
  'לוגו': '⭐', 'זמני שבת': '🕯️', 'מודעות מבצע': '📢', 'פתיחת עסק': '🎊',
  'פוסטים לרשתות': '📱', 'כרטיסי ביקור': '🪪', 'תפריטים': '🍽️',
  'רפואה פרטית': '🏥', 'עורכי דין': '⚖️', 'נדל"ן ותיווך': '🏘️',
  'ביטוח': '🛡️', 'קוסמטיקה ויופי': '💅', 'כללי': '🌟',
};


/** the one design shown in four looks on the home page: the picture's own hue turned, a first look at what a customer can change */
const STYLE_LOOKS = [
  { label: 'כמו שהוא', filter: 'none' },
  { label: 'בגוון ורדרד', filter: 'hue-rotate(-35deg) saturate(1.05)' },
  { label: 'בגוון ירקרק', filter: 'hue-rotate(70deg) saturate(0.95)' },
  { label: 'בגוון כחלחל', filter: 'hue-rotate(150deg) saturate(0.9)' },
];

/** what the home page promises, in a few words each */
const PROMISES = [
  { title: 'בלי הרשמה', text: 'מתחילים לערוך מיד, בלי לפתוח חשבון.' },
  { title: 'בלי גרפיקאי', text: 'העיצוב מוכן. אתם משנים רק את הטקסט.' },
  { title: 'מוכן בדקות', text: 'מורידים ושולחים לאורחים עוד היום.' },
];

const COPY = {
  private: {
    title: 'עיצוב לכל שמחה',
    lead: 'בוחרים הזמנה או ברכה, ממלאים את הפרטים ומורידים את הכרטיס. בלי הרשמה ובלי גרפיקאי.',
    /** the same, in one line, for a page that keeps the phone's first screen short */
    leadShort: 'בוחרים, ממלאים פרטים ומורידים. בלי הרשמה.',
    closing: 'השמחה הבאה שלכם מתחילה כאן',
    closingLead: 'בוחרים עיצוב, ממלאים שמות ותאריך, ושולחים לאורחים עוד היום.',
    actions: [
      { href: groupHref('invitations'), label: 'לכל ההזמנות ←' },
      { href: groupHref('wishes'), label: 'ברכות ואיחולים' },
    ],
  },
  business: {
    title: 'עיצוב לעסק שלכם',
    lead: 'בחרו קטגוריה, קבלו עיצובים עם המיתוג שלכם, ושלחו בוואטסאפ.',
    leadShort: 'עיצובים עם המיתוג שלכם, לוואטסאפ.',
    closing: 'המודעה הבאה של העסק, מוכנה בדקות',
    closingLead: 'מעלים לוגו ופרטים פעם אחת, וכל עיצוב באתר יוצא עם המיתוג שלכם.',
    actions: [
      { href: '/business/brand', label: 'להוסיף לוגו ופרטי עסק ←' },
      { href: '/business/calendar', label: 'לוח שיווק' },
    ],
  },
} satisfies Record<Audience, unknown>;

/**
 * `doors`: where the door switch leads, when a trial page (/wall) keeps both doors under its own address.
 */
/** a page's own staging of the first screen (the catalogue wall's): when the ring deals (s) and the holiday comes (ms) */
export type Entrance = { ringDelay: number; holidayDelay: number; calmRing?: boolean };

export function Landing({
  audience = 'private',
  doors,
  entrance,
  aboveTitle,
}: {
  audience?: Audience;
  doors?: Record<Audience, string>;
  entrance?: Entrance;
  /** a line over the title, such as the coming holiday's */
  aboveTitle?: ReactNode;
}) {
  const copy = COPY[audience];
  const router = useRouter();
  const [templates, setTemplates] = useState<Published[]>([]);
  const [carousel, setCarousel] = useState<CarouselSetting[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    // the private door's ring is fixed; its designs feed the strip under it
    Promise.all([
      api<Published[]>('/api/templates'),
      api<CarouselSetting[]>('/api/carousel').catch(() => []),
    ])
      .then(([t, c]) => { setTemplates(t); setCarousel(c); setLoaded(true); })
      .catch((e) => setError(e.message));
  }, [audience]);

  /** a few of the private door's real designs, one topic after another so the strip isn't all one kind */
  const showcase = useMemo(() => {
    if (!loaded || audience !== 'private') return [];
    const mine = templates.filter((t) => t.thumbnail && topicAudience(t.topic || GENERAL_TOPIC, carousel) === 'private');
    // the admin's picks (starred in the templates screen), in the order they were starred
    const picked = mine.filter((t) => t.featuredAt).sort((a, b) => a.featuredAt!.localeCompare(b.featuredAt!));
    if (picked.length) return picked.slice(0, 8);
    // none picked: a few of every kind, leaving out what isn't finished
    // cards first, one topic after another; the event pieces (a roll-up reads as a blank form out of context) only fill the end
    const order = PRIVATE_GROUPS.flatMap((g) => g.topics);
    const rank = (topic: string) => (order.includes(topic) ? order.indexOf(topic) : order.length);
    const eventTopics = PRIVATE_GROUPS.find((g) => g.id === 'events')?.topics ?? [];
    const roundRobin = (list: Published[]) => {
      const byTopic = new Map<string, Published[]>();
      for (const t of [...list].sort((a, b) => rank(a.topic || GENERAL_TOPIC) - rank(b.topic || GENERAL_TOPIC)))
        byTopic.set(t.topic || GENERAL_TOPIC, [...(byTopic.get(t.topic || GENERAL_TOPIC) ?? []), t]);
      const out: Published[] = [];
      for (let i = 0; out.length < list.length; i++) for (const l of byTopic.values()) if (l[i]) out.push(l[i]);
      return out;
    };
    const isEvent = (t: Published) => eventTopics.includes(t.topic ?? '');
    const ready = mine.filter((t) => !UNFINISHED.test(t.name));
    return [...roundRobin(ready.filter((t) => !isEvent(t))), ...roundRobin(ready.filter(isEvent))].slice(0, 8);
  }, [loaded, templates, carousel, audience]);

  /** Categories for this door, in admin order, with their image and templates */
  const groups = useMemo(() => {
    if (!loaded || audience !== 'business') return [];
    const cards = applyCarousel(defaultCards(templates), carousel)
      .filter((c) => !c.hidden && topicAudience(c.name, carousel) === audience);
    return cards.map((cat) => ({
      name: cat.name,
      image: cat.image,
      icon: CAT_ICON[cat.name] ?? '📌',
      items: templates
        .filter((t) => (t.topic || GENERAL_TOPIC) === cat.name)
        .slice(0, 8),
    })).filter((g) => g.items.length > 0);
  }, [loaded, templates, carousel, audience]);

  const ringItems = useMemo<RingItem[]>(
    () => audience === 'private'
      ? PRIVATE_GROUPS.map((g) => ({ id: g.id, name: g.name, image: g.image }))
      : groups.map((g) => ({ id: g.name, name: g.name, image: g.image })),
    [audience, groups],
  );

  const handleRingOpen = useCallback((item: RingItem) => {
    if (audience === 'private') {
      router.push(groupHref(item.id));
      return;
    }
    const id = `cat-${encodeURIComponent(item.name)}`;
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [audience, router]);

  return (
    <div className={audience === 'business' ? `${s.root} ${s.business}` : s.root}>

      {/* ── hero ───────────────────────────────────── */}
      <section className={s.landingHero}>
        <div className={s.wrap}>
          <nav className={s.doors} aria-label="בשביל מי העיצוב">
            {DOORS.map((d) => (
              <Link key={d.audience} href={doors?.[d.audience] ?? d.href} className={s.door}
                aria-current={d.audience === audience ? 'page' : undefined} scroll={false}>
                {d.label}
              </Link>
            ))}
          </nav>
          {aboveTitle}
          {/* word by word, so a page can bring the title in one word at a time (the catalogue wall does) */}
          <h1 className={s.title} style={{ marginTop: 20 }}>
            {copy.title.split(' ').map((word, i) => (
              <Fragment key={i}>
                {i > 0 && ' '}
                <span style={{ '--i': i } as CSSProperties}>{word}</span>
              </Fragment>
            ))}
          </h1>
          <p className={s.lead}>
            <span data-lead="full">{copy.lead}</span>
            <span data-lead="short">{copy.leadShort}</span>
          </p>

          {audience === 'business' && (
            <div className={s.bizLinks}>
              <Link className={s.back} href="/business/campaign">✨ קמפיין בלחיצה</Link>
              <Link className={s.back} href="/business/brand">✎ לוגו ופרטי העסק</Link>
              <Link className={s.back} href="/business/messages">✉ הודעות פרסום</Link>
              <Link className={s.back} href="/business/calendar">📅 לוח שיווק</Link>
            </div>
          )}
        </div>

        {ringItems.length > 0 && (
          <MirrorRing
            items={ringItems}
            label={audience === 'private' ? 'הזמנות, איחולים ואירועים' : 'קטגוריות עסקיות'}
            spinKey={audience + '-' + ringItems.map((r) => r.id).join(',')}
            onOpen={handleRingOpen}
            openLabel={audience === 'private' ? 'לכל סוגי הכרטיסים ←' : 'עברו לעיצובים ↓'}
            dealDelay={entrance?.ringDelay}
            calm={entrance?.calmRing}
          />
        )}
      </section>

      {/* ── one design, in the visitor's own style (private door) ── */}
      {showcase.length > 0 && (
        <>
          <section id="cats" className={`${s.wrap} ${s.catSection}`}>
            <h2 className={s.sectionTitle}>אותו עיצוב, הסגנון שלכם</h2>
            <p className={s.styleLead}>בוחרים עיצוב שאוהבים, ומחליפים צבעים, גופנים ורקע עד שהוא שלכם.</p>
            <div className={s.styleRow}>
              {STYLE_LOOKS.map((look) => (
                <Link key={look.label} href={`/t/${showcase[0].id}`} className={s.styleTile}>
                  <span className={s.styleFace}>
                    <img src={showcase[0].thumbnail!} alt="" style={{ filter: look.filter }} loading="lazy" decoding="async" />
                  </span>
                  <span className={s.styleCap}>{look.label}</span>
                </Link>
              ))}
            </div>
            <div className={s.styleCta}>
              <Link className={`${s.btn} ${s.dark}`} href={`/t/${showcase[0].id}`}>
                לעריכת העיצוב הזה ←
              </Link>
              <Link className={s.back} href={groupHref('invitations')}>
                לכל ההזמנות
              </Link>
            </div>
          </section>
          <section className={s.promises} aria-label="מה מקבלים">
            <div className={`${s.wrap} ${s.promisesRow}`}>
              {PROMISES.map((p) => (
                <div key={p.title} className={s.promise}>
                  <strong>{p.title}</strong>
                  <span>{p.text}</span>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
      {audience === 'private' && <HolidayMagic delay={entrance?.holidayDelay} />}
      {audience === 'private' && <HowItWorks images={showcase.map((t) => t.thumbnail!)} />}

      {/* ── category grid ──────────────────────────── */}
      {audience === 'business' && (
        <section className={`${s.wrap} ${s.catGridSection}`}>
          <h2 className={s.sectionTitle}>בחרו קטגוריה</h2>
          {error && <p className={s.error} role="alert">{error}</p>}
          {!loaded && <p className={s.muted}>טוען…</p>}
          <div className={s.catGrid}>
            {groups.map((g) => (
              <a key={g.name} href={`#cat-${encodeURIComponent(g.name)}`} className={s.catTile}>
                {g.image
                  ? <img src={g.image} alt="" className={s.catTileImg} />
                  : <span className={s.catTileIcon}>{g.icon}</span>
                }
                <span className={s.catTileName}>{g.name}</span>
              </a>
            ))}
          </div>
        </section>
      )}

      {/* ── cards grouped by category ─────────────── */}
      {groups.map((g) => (
        <section key={g.name} id={`cat-${encodeURIComponent(g.name)}`} className={`${s.wrap} ${s.catSection}`}>
          <div className={s.catSectionHead}>
            <span className={s.catSectionIcon}>{g.icon}</span>
            <h2 className={s.catSectionTitle}>{g.name}</h2>
            <Link href={categoryHref(g.name, audience)} className={s.catSectionAll}>
              לכל העיצובים ←
            </Link>
          </div>
          <div className={s.cardStrip}>
            {g.items.map((t) => (
              <Link key={t.id} href={categoryHref(g.name, audience)} className={s.cardTile}>
                {t.thumbnail
                  ? <img src={t.thumbnail} alt={t.name} className={s.cardTileImg} loading="lazy" decoding="async" />
                  : <div className={s.cardTilePlaceholder} />
                }
                <div className={s.cardTileMeta}>
                  <span className={s.cardTileName}>{t.name}</span>
                  {t.price != null && t.price > 0 && (
                    <span className={s.cardTilePrice}>₪{t.price}</span>
                  )}
                </div>
              </Link>
            ))}
            <Link href={categoryHref(g.name, audience)} className={`${s.cardTile} ${s.cardTileMore}`}>
              <span>לכל העיצובים</span>
              <span style={{ fontSize: '1.5rem' }}>←</span>
            </Link>
          </div>
        </section>
      ))}

      {audience === 'business' && (
        <div className={s.wrap}>
          <AdHistory />
        </div>
      )}

      {/* ── the closing call ───────────────────────── */}
      <div className={s.wrap}>
        <section className={`${s.cta} ${s.closing}`} aria-labelledby="closing-title">
          <h2 id="closing-title">{copy.closing}</h2>
          <p className={s.closingLead}>{copy.closingLead}</p>
          <div className={s.closingActions}>
            {copy.actions.map((a, i) => (
              <Link key={a.href} href={a.href} className={`${s.btn} ${i === 0 ? s.dark : s.ghost}`}>
                {a.label}
              </Link>
            ))}
          </div>
        </section>
      </div>

      <SiteFooter />
    </div>
  );
}
