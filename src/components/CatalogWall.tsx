'use client';

import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { Landing, type Entrance } from './Landing';
import s from './wall.module.css';
import { UNFINISHED } from '@/lib/designNames';
import { categoryHref, GENERAL_TOPIC, PRIVATE_GROUPS, topicAudience, type CarouselSetting } from '@/lib/categories';
import { inDays, nextHoliday, type Holiday } from '@/lib/holidays';

type Published = {
  id: string;
  name: string;
  topic: string | null;
  thumbnail: string | null;
  width_mm: number;
  height_mm: number;
  featuredAt: string | null;
};

/**
 * One order for the first screen, so the eye always has one thing to follow: the wall is laid, the title comes down
 * word by word (wall.module.css times that part), the ring's cards set off as the last word settles, and the
 * holiday's moment comes once they have all landed (the ring's drop takes about 2.7 s for its nine cards).
 */
const ENTRANCE: Record<RingId, Entrance> = {
  calm: { ringDelay: 2.8, holidayDelay: 6500, calmRing: true },
  show: { ringDelay: 2.8, holidayDelay: 6500 },
};

/** the ring on trial: the home page's ring with less movement, or as it is today */
const RINGS = [
  { id: 'calm', label: 'רגועה' },
  { id: 'show', label: 'כמו היום' },
] as const;
type RingId = (typeof RINGS)[number]['id'];

/** a plate's footprint with its gap and caption (wall.module.css), to lay just enough of them to cover the screen */
const CELL = { wide: { w: 164, h: 232 }, narrow: { w: 112, h: 162 } };

/** the fonts on trial for the headings, named by how they look; the last is the site's own */
const FONTS = [
  { id: 'bellefair', label: 'דק ואלגנטי' },
  { id: 'noto', label: 'עדין ואוורירי' },
  { id: 'bona', label: 'ספרותי קלאסי' },
  { id: 'frank', label: 'הנוכחי' },
] as const;
type FontId = (typeof FONTS)[number]['id'];

/** the title's colour on trial: plain ink, gold foil on the last word, or a deep tone per word */
const COLORS = [
  { id: 'foil', label: 'זהב במילה אחת' },
  { id: 'jewel', label: 'שלושה גוונים' },
  { id: 'ink', label: 'דיו' },
] as const;
type ColorId = (typeof COLORS)[number]['id'];

/**
 * The home page as chosen on the trial page: over the catalogue wall, headings in the classic font, the gold on the
 * title's last word, the entrance in one order with the holiday's line, and the calm ring. The trial's own pickers
 * stay on /wall.
 */
export function CatalogHome() {
  return (
    <div className={s.page} data-font="bona" data-color="foil">
      <CatalogWall />
      <Landing entrance={ENTRANCE.calm} aboveTitle={<SeasonLine />} />
    </div>
  );
}

/**
 * The trial page: the home page over the catalogue wall, its title coming down word by word,
 * and small pickers to see the headings in each font, the title in each colour and the ring calmer or as it is.
 * A choice plays the entrance again.
 */
export function WallStage() {
  const [font, setFont] = useState<FontId>('bona');
  const [color, setColor] = useState<ColorId>('foil');
  const [ring, setRing] = useState<RingId>('calm');
  return (
    <div className={s.page} data-font={font} data-color={color}>
      <CatalogWall />
      <Landing key={font + color + ring} doors={{ private: '/wall', business: '/wall/business' }} entrance={ENTRANCE[ring]} aboveTitle={<SeasonLine />} />
      <div className={s.pickers}>
        <div className={s.picker} role="group" aria-label="סגנון הקרוסלה, לבדיקה">
          <span>קרוסלה:</span>
          {RINGS.map((x) => (
            <button key={x.id} type="button" aria-pressed={ring === x.id} onClick={() => setRing(x.id)}>
              {x.label}
            </button>
          ))}
        </div>
        <div className={s.picker} role="group" aria-label="צבע הכותרת, לבדיקה">
          <span>צבע:</span>
          {COLORS.map((x) => (
            <button key={x.id} type="button" aria-pressed={color === x.id} onClick={() => setColor(x.id)}>
              {x.label}
            </button>
          ))}
        </div>
        <div className={s.picker} role="group" aria-label="גופן הכותרות, לבדיקה">
          <span>גופן:</span>
          {FONTS.map((x) => (
            <button key={x.id} type="button" aria-pressed={font === x.id} onClick={() => setFont(x.id)}>
              {x.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * The coming holiday, in one gold line over the title, leading to its cards. It shows only when the holiday is
 * within about two months and a half and its category has designs, so it never leads to an empty page.
 */
function SeasonLine() {
  const [next, setNext] = useState<{ holiday: Holiday; days: number } | null>(null);

  useEffect(() => {
    const found = nextHoliday(new Date());
    if (!found) return;
    let alive = true;
    fetch('/api/templates')
      .then((r) => (r.ok ? r.json() : []))
      .then((list: Published[]) => {
        if (alive && list.some((t) => (t.topic || GENERAL_TOPIC) === found.holiday.topic)) setNext(found);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  if (!next) return null;
  return (
    <p className={s.season}>
      <Link href={categoryHref(next.holiday.topic)}>
        <span>
          {next.holiday.name} {inDays(next.days)}
        </span>
        <span className={s.seasonCta}>לכרטיסים לחג ←</span>
      </Link>
    </p>
  );
}

/**
 * A prototype backdrop for the home page: the private door's real designs, each mounted on its own card
 * with a plate number, in even rows like a printer's catalogue, and smaller than the ring's cards so the two
 * never compete. It replaces the bokeh behind the first screen, is laid in row by row on arrival, then lies still,
 * and fades into plain paper under it; a cream veil keeps the title and the ring in front.
 */
export function CatalogWall() {
  const [designs, setDesigns] = useState<Published[]>([]);
  /** the pictures (backgrounds) the admin picked, shown on the wall beside the designs */
  const [pictures, setPictures] = useState<string[]>([]);
  // how many plates cover the wall (it is wider than the screen, and as tall as it)
  const [count, setCount] = useState(0);

  useEffect(() => {
    const fit = () => {
      const narrow = window.innerWidth <= 720;
      const cell = narrow ? CELL.narrow : CELL.wide;
      const wide = Math.max(window.innerWidth * (narrow ? 1.4 : 1.18), narrow ? 560 : 1500);
      setCount((Math.ceil(wide / cell.w) + 1) * (Math.ceil(window.innerHeight / cell.h) + 1));
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  useEffect(() => {
    Promise.all([
      fetch('/api/templates').then((r) => (r.ok ? r.json() : [])),
      fetch('/api/carousel').then((r) => (r.ok ? r.json() : [])).catch(() => []),
      fetch('/api/home-wall').then((r) => (r.ok ? r.json() : [])).catch(() => []),
    ])
      .then(([templates, carousel, picked]: [Published[], CarouselSetting[], { file: string }[]]) => {
        const ratio = (t: Published) => t.width_mm / t.height_mm;
        // what the admin picked is shown as picked; only the fallback (everything) is kept to finished private cards and posts
        const starred = templates.filter((t) => t.thumbnail && t.featuredAt);
        const shown = templates.filter(
          (t) =>
            t.thumbnail &&
            !UNFINISHED.test(t.name) &&
            topicAudience(t.topic || GENERAL_TOPIC, carousel) === 'private' &&
            // cards and posts; a roll-up or a banner reads as a blank strip on a catalogue page
            ratio(t) > 0.55 && ratio(t) < 1.1,
        );
        // what the admin picked for the home page (designs starred, backgrounds picked) makes the catalogue; until there is anything, all the designs do
        setPictures(picked.map((i) => `/api/uploads/${i.file}`));
        setDesigns(starred.length || picked.length ? starred : shown);
      })
      .catch(() => {});
  }, []);

  // one kind after another, so no two neighbours are alike; the picked pictures are spread among them; repeated in whole rounds to fill the wall
  const plates = useMemo(() => {
    if ((!designs.length && !pictures.length) || !count) return [];
    const order = PRIVATE_GROUPS.flatMap((g) => g.topics);
    const rank = (t: Published) => {
      const i = order.indexOf(t.topic || GENERAL_TOPIC);
      return i < 0 ? order.length : i;
    };
    const byTopic = new Map<string, Published[]>();
    for (const t of [...designs].sort((a, b) => rank(a) - rank(b))) {
      const key = t.topic || GENERAL_TOPIC;
      byTopic.set(key, [...(byTopic.get(key) ?? []), t]);
    }
    const kinds: string[] = [];
    for (let i = 0; kinds.length < designs.length; i++) for (const list of byTopic.values()) if (list[i]) kinds.push(list[i].thumbnail!);
    const round: string[] = [];
    for (let i = 0; round.length < kinds.length + pictures.length; i++) {
      if (kinds[i]) round.push(kinds[i]);
      if (pictures[i]) round.push(pictures[i]);
    }
    return Array.from({ length: count }, (_, i) => round[i % round.length]);
  }, [designs, pictures, count]);

  return (
    <>
      {/* plain paper in place of the bokeh, under the whole page */}
      <div className={s.paper} aria-hidden="true" />
      <div className={s.wall} aria-hidden="true">
        <div className={s.plates}>
          {plates.map((src, i) => (
            <figure key={i} className={s.plate} style={{ '--i': i } as CSSProperties}>
              <span className={s.mount}>
                <img src={src} alt="" decoding="async" />
              </span>
              <figcaption>{String(i + 1).padStart(2, '0')}</figcaption>
            </figure>
          ))}
        </div>
      </div>
    </>
  );
}
