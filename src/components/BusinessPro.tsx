'use client';

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CAMPAIGN_TRADES, fillCampaignAd, logoOf, WHEN, type CampaignBrand } from '@/lib/campaign';
import { inDays, nextHolidays, type Holiday } from '@/lib/holidays';
import type { Idea } from '@/lib/ideas';
import { letterLogo } from '@/lib/letterLogo';
import { renderDoc } from '@/lib/renderDoc';
import { BRAND_SWAP, SHOWCASES, showcaseOf } from '@/lib/showcase';
import type { CanvasDoc } from '@/lib/types';
import b from './businessPro.module.css';
import { useIdeas } from './useIdeas';

/** the campaign page; with a request it starts making the campaign at once (CampaignStudio reads both) */
const campaignHref = (o: { trade?: string; request?: string } = {}) => {
  const q = new URLSearchParams();
  if (o.trade) q.set('trade', o.trade);
  if (o.request) q.set('request', o.request);
  const s = q.toString();
  return `/business/campaign${s ? `?${s}` : ''}`;
};

/* ---------------------------------------------------------- line icons, 24 × 24, drawn in the text's colour */
const Icon = ({ children, size = 24 }: { children: ReactNode; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);
const ICONS: Record<string, ReactNode> = {
  arrow: <path d="M19 12H5m6-6-6 6 6 6" />,
  printer: <><path d="M6 9V3h12v6" /><rect x="3" y="9" width="18" height="8" rx="2" /><path d="M6 14h12v7H6z" /></>,
  shield: <><path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6l-8-3Z" /><path d="m9 12 2 2 4-4" /></>,
  send: <><path d="m22 2-7 20-4-9-9-4Z" /><path d="M22 2 11 13" /></>,
  lock: <><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>,
  pen: <><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></>,
  pause: <><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></>,
  play: <path d="M7 4v16l13-8Z" />,
  download: <><path d="M12 4v11" /><path d="m7 10 5 5 5-5" /><path d="M5 20h14" /></>,
  check: <path d="m5 12 5 5L20 7" />,
  plus: <path d="M12 5v14M5 12h14" />,
};
/** the real marks of the places the ads go, in their own colours */
const Mark = ({ name, size = 20 }: { name: 'whatsapp' | 'instagram' | 'facebook'; size?: number }) => (
  <img src={`/business/icons/${name}.svg`} alt={{ whatsapp: 'WhatsApp', instagram: 'Instagram', facebook: 'Facebook' }[name]} width={size} height={size} className={b.mark} data-ink={name === 'instagram' || undefined} />
);

/* ---------------------------------------------------------- the showcase, drawn live from the catalogue */
type ShowData = { ads: { family: string; sizes: Record<string, CanvasDoc> }[]; designs: number; files: Record<string, string> };
const shows = new Map<string, Promise<ShowData>>();
const renders = new Map<string, Promise<string>>();

function loadShow(trade: string) {
  if (!shows.has(trade)) {
    const p = fetch(`/api/campaigns/showcase?trade=${encodeURIComponent(trade)}`).then((r) => {
      if (!r.ok) throw new Error('showcase');
      return r.json() as Promise<ShowData>;
    });
    p.catch(() => shows.delete(trade));
    shows.set(trade, p);
  }
  return shows.get(trade)!;
}

/** one showcase ad in one size, in its own business's details or another's, drawn once per visit */
function drawShowAd(trade: string, i: number, size: string, width: number, brand?: CampaignBrand) {
  const show = showcaseOf(trade);
  const look = brand ?? show.brand;
  const key = `${trade}|${i}|${size}|${width}|${look.name}`;
  if (!renders.has(key)) {
    const p = (async () => {
      const data = await loadShow(trade);
      const sizes = data.ads[i]?.sizes ?? {};
      const doc = sizes[size] ?? Object.values(sizes)[0];
      if (!doc) throw new Error('no design');
      const logo = logoOf(doc);
      return renderDoc(fillCampaignAd(doc, show.ads[i], look), {
        files: new Map(Object.entries(data.files)),
        replace: logo ? new Map([[logo.id, await letterLogo(look.name, look.primary, look.accent)]]) : undefined,
        width,
        type: 'image/jpeg',
      });
    })();
    p.catch(() => renders.delete(key));
    renders.set(key, p);
  }
  return renders.get(key)!;
}

/** the pictures of a trade's showcase ads, as they come; nothing is drawn until `on` */
function useShowAds(trade: string, wanted: [number, string][], width: number, on = true, brands?: CampaignBrand[]) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const list = JSON.stringify([wanted, brands?.map((x) => x.name)]);
  useEffect(() => {
    if (!on) return;
    let alive = true;
    wanted.forEach(([i, size], n) =>
      drawShowAd(trade, i, size, width, brands?.[n])
        .then((url) => alive && setUrls((u) => ({ ...u, [`${trade}|${n}`]: url })))
        .catch(() => {}),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trade, list, width, on]);
  /** the picture of the n-th wanted ad */
  return (n: number) => urls[`${trade}|${n}`];
}

/** true once the element has come near the screen */
function useNear<T extends Element>(margin = '300px 0px') {
  const ref = useRef<T>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || near) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setNear(true), { rootMargin: margin });
    io.observe(el);
    return () => io.disconnect();
  }, [near, margin]);
  return [ref, near] as const;
}

const useReducedMotion = () => {
  const [reduced, setReduced] = useState(false);
  useEffect(() => setReduced(window.matchMedia('(prefers-reduced-motion: reduce)').matches), []);
  return reduced;
};

/**
 * The business door (/business). Built like a product site: a first screen that says what is sold and to whom, takes the
 * request at once and shows the finished thing (a made-up business's campaign, live from the catalogue, on the channels
 * it goes to); then the product working (a sentence typed, three ads out), one design in three businesses' details,
 * what every campaign holds, why it can be trusted, and the next holiday as the reason to start now.
 */
export function BusinessPro() {
  const router = useRouter();
  const [trade, setTrade] = useState(CAMPAIGN_TRADES[0]);
  const [request, setRequest] = useState('');
  const [add, setAdd] = useState('');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const show = showcaseOf(trade);
  const ideas = useIdeas(trade);

  function start(e: FormEvent) {
    e.preventDefault();
    const text = request.trim();
    if (!text) {
      inputRef.current?.focus();
      return;
    }
    router.push(campaignHref({ trade, request: text }));
  }

  /** an idea goes in the box, with the cursor at its end for what the owner adds */
  function pick(idea: Idea) {
    const text = idea.add ? `${idea.sentence}, ` : idea.sentence;
    setRequest(text);
    setAdd(idea.add ?? '');
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(text.length, text.length);
    });
  }

  const toForm = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 450);
  };

  return (
    <div className={b.page}>
      <div className={b.light} aria-hidden="true" />

      {/* ── 1. what it is, the request, and what comes out ── */}
      <section className={`${b.screen} ${b.hero}`}>
        <div className={`${b.wrap} ${b.heroGrid}`}>
          <div className={b.heroText}>
            <nav className={b.doors} aria-label="בשביל מי העיצוב">
              <Link href="/">לשמחה</Link>
              <Link href="/business" aria-current="page">לעסק</Link>
            </nav>
            <h1 className={b.title}>
              קמפיין פרסום לעסק,
              <br />
              <span className={b.titleSoft}>ממשפט אחד.</span>
            </h1>
            <p className={b.lead}>כותבים מה רוצים לפרסם. מקבלים שלוש מודעות מעוצבות עם השם, הטלפון, הצבעים והלוגו שלכם, מוכנות לכל גודל.</p>

            <form id="start" className={b.ask} onSubmit={start}>
              <div className={b.askTrades} role="radiogroup" aria-label="התחום שלכם">
                {CAMPAIGN_TRADES.map((t) => (
                  <button key={t} type="button" role="radio" aria-checked={t === trade} onClick={() => setTrade(t)}>
                    {t}
                  </button>
                ))}
              </div>
              <label className={b.askText}>
                <span className={b.srOnly}>מה תרצו לפרסם?</span>
                <textarea
                  ref={inputRef}
                  value={request}
                  onChange={(e) => {
                    setRequest(e.target.value);
                    if (!e.target.value.trim()) setAdd('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) start(e);
                  }}
                  rows={2}
                  maxLength={400}
                  placeholder={`מה תרצו לפרסם? למשל: ${show.request}`}
                />
              </label>
              <div className={b.ideas} aria-label="רעיונות לקמפיין">
                <span>רעיונות:</span>
                {ideas.slice(0, 4).map((idea) => (
                  <button key={idea.title} type="button" title={idea.sentence} onClick={() => pick(idea)}>
                    {idea.title}
                  </button>
                ))}
              </div>
              <div className={b.askFoot}>
                <span className={b.addHint} aria-live="polite">
                  {add && <>כדאי להוסיף: {add}</>}
                </span>
                <button type="submit" className={b.primary}>
                  להכין קמפיין
                  <Icon size={18}>{ICONS.arrow}</Icon>
                </button>
              </div>
            </form>

            <ul className={b.facts} aria-label="מה מקבלים">
              <li><strong>3</strong> מודעות</li>
              <li><strong>5</strong> גדלים לכל אחת</li>
              <li><strong>~20</strong> שניות</li>
              <li className={b.factMarks}>
                <Mark name="whatsapp" size={18} />
                <Mark name="instagram" size={18} />
                <Mark name="facebook" size={18} />
                <Icon size={18}>{ICONS.printer}</Icon>
              </li>
            </ul>
          </div>

          <Kit trade={trade} />
        </div>
      </section>

      <Demo />
      <BrandSwap />
      <Gets />
      <Trust />
      <Closing trade={trade} onStart={toForm} />
      <BusinessFooter />
    </div>
  );
}

/* ================================================================ 1. the finished campaign */

/** the sizes of the first screen's campaign: the status on a phone, the post, the printed page */
const KIT: [number, string][] = [
  [0, 'סטטוס'],
  [1, 'פוסט'],
  [2, 'A4'],
];

/** a made-up business's finished campaign for the chosen trade, each ad on the channel it goes to */
function Kit({ trade }: { trade: string }) {
  const show = showcaseOf(trade);
  const url = useShowAds(trade, KIT, 640);
  const pic = (n: number) => {
    const u = url(n);
    return u ? <img key={u} src={u} alt="" /> : <span className={b.shimmer} />;
  };
  return (
    <div className={b.kit} role="img" aria-label={`קמפיין לדוגמה של ${show.brand.name}: סטטוס, פוסט ודף לדפוס`}>
      <div className={`${b.sheet} ${b.sheetPrint}`}>
        {pic(2)}
        <span className={b.tag}>
          <Icon size={15}>{ICONS.printer}</Icon>
          דף A4 לדפוס
        </span>
      </div>
      <div className={`${b.sheet} ${b.sheetPost}`}>
        {pic(1)}
        <span className={b.tag}>
          <Mark name="instagram" size={15} />
          <Mark name="facebook" size={15} />
          פוסט
        </span>
      </div>
      <div className={b.phone}>
        <div className={b.screenIn}>
          {pic(0)}
          <span className={b.statusBar} aria-hidden="true">
            <i />
            <span>{show.brand.name}</span>
            <small>עכשיו</small>
          </span>
        </div>
        <span className={`${b.tag} ${b.tagPhone}`}>
          <Mark name="whatsapp" size={15} />
          סטטוס בוואטסאפ
        </span>
      </div>
    </div>
  );
}

/* ================================================================ 2. the product working */

const POSTS: [number, string][] = [
  [0, 'פוסט'],
  [1, 'פוסט'],
  [2, 'פוסט'],
];
const DEMO_STEPS = [
  { title: 'כותבים משפט אחד', text: 'מה מפרסמים, כמו שמספרים לחבר. אפשר לבחור רעיון מוכן.' },
  { title: 'המערכת כותבת ומעצבת', text: 'שלוש מודעות מזוויות שונות, כל אחת בעיצוב אחר מהמאגר.' },
  { title: 'מורידים ומפרסמים', text: 'עם השם, הטלפון והלוגו שלכם, בכל הגדלים ועם טקסט לוואטסאפ.' },
];
type Phase = 'type' | 'make' | 'show';

/** the campaign page in a window, playing on its own: a sentence typed, the campaign made, three ads out */
function Demo() {
  const [ref, near] = useNear<HTMLElement>('0px 0px');
  const reduced = useReducedMotion();
  const [k, setK] = useState(0);
  const [phase, setPhase] = useState<Phase>('type');
  const [typed, setTyped] = useState(0);
  const [paused, setPaused] = useState(false);
  const show = SHOWCASES[k];
  const url = useShowAds(show.trade, POSTS, 520, near);
  useShowAds(SHOWCASES[(k + 1) % SHOWCASES.length].trade, POSTS, 520, near);

  useEffect(() => {
    if (!near || paused || reduced) return;
    let t: ReturnType<typeof setTimeout>;
    if (phase === 'type') t = typed < show.request.length ? setTimeout(() => setTyped((n) => n + 1), 42) : setTimeout(() => setPhase('make'), 600);
    else if (phase === 'make') t = setTimeout(() => setPhase('show'), 1800);
    else
      t = setTimeout(() => {
        setK((x) => (x + 1) % SHOWCASES.length);
        setTyped(0);
        setPhase('type');
      }, 5200);
    return () => clearTimeout(t);
  }, [near, paused, reduced, phase, typed, show.request.length]);

  const stage: Phase = reduced ? 'show' : phase;
  const text = reduced ? show.request : show.request.slice(0, typed);
  const at = stage === 'type' ? 0 : stage === 'make' ? 1 : 2;

  return (
    <section ref={ref} className={b.screen} aria-labelledby="demo-title">
      <div className={`${b.wrap} ${b.demoGrid}`}>
        <div className={b.demoText}>
          <h2 id="demo-title" className={b.h2}>ממשפט לקמפיין, בשלושה צעדים</h2>
          <ol className={b.demoSteps}>
            {DEMO_STEPS.map((s, i) => (
              <li key={s.title} data-on={i === at}>
                <span className={b.demoNum}>{i + 1}</span>
                <span>
                  <strong>{s.title}</strong>
                  <small>{s.text}</small>
                </span>
              </li>
            ))}
          </ol>
          {!reduced && (
            <button type="button" className={b.pause} onClick={() => setPaused((p) => !p)} aria-pressed={paused}>
              <Icon size={14}>{paused ? ICONS.play : ICONS.pause}</Icon>
              {paused ? 'להמשיך את ההדגמה' : 'לעצור את ההדגמה'}
            </button>
          )}
        </div>

        <div className={b.window} data-phase={stage}>
          <div className={b.windowBar} aria-hidden="true">
            <span className={b.windowDots}>
              <i />
              <i />
              <i />
            </span>
            <span className={b.windowTitle}>
              <Icon size={13}>{ICONS.lock}</Icon>
              קמפיין בלחיצה
            </span>
            <span className={b.windowTrade}>{show.trade}</span>
          </div>
          <div className={b.windowBody}>
            <div className={b.demoAsk}>
              <p className={b.demoInput} aria-label="הבקשה">
                {text}
                {stage === 'type' && <span className={b.caret} aria-hidden="true" />}
              </p>
              <span className={b.demoButton} data-busy={stage === 'make'}>
                {stage === 'make' ? 'מכינים…' : 'להכין קמפיין'}
              </span>
            </div>
            <div className={b.demoProgress} aria-hidden="true">
              <i />
            </div>
            <div className={b.demoAds}>
              {show.ads.map((ad, i) => (
                <div key={`${show.trade}-${i}`} className={b.demoAd} style={{ animationDelay: `${i * 140}ms` }}>
                  <span className={b.demoFace}>
                    {stage === 'show' && url(i) ? <img src={url(i)} alt={ad.headline} /> : <span className={stage === 'make' ? b.shimmer : b.empty} />}
                  </span>
                  <span className={b.demoWhen}>{stage === 'show' ? WHEN[i] : ' '}</span>
                </div>
              ))}
            </div>
            <div className={b.demoFoot} aria-hidden={stage !== 'show'}>
              <span className={b.demoChecks}>
                <span><Icon size={14}>{ICONS.check}</Icon>5 גדלים</span>
                <span><Mark name="whatsapp" size={14} />טקסט לוואטסאפ</span>
              </span>
              <span className={b.demoDownload}>
                <Icon size={15}>{ICONS.download}</Icon>
                הורדת כל הקמפיין
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ================================================================ 3. one design, three businesses */

const ONE: [number, string][] = [
  [BRAND_SWAP.ad, 'פוסט'],
  [BRAND_SWAP.ad, 'פוסט'],
  [BRAND_SWAP.ad, 'פוסט'],
];

function BrandSwap() {
  const [ref, near] = useNear<HTMLElement>();
  const url = useShowAds(BRAND_SWAP.trade, ONE, 560, near, BRAND_SWAP.brands);
  return (
    <section ref={ref} className={b.screen} aria-labelledby="brand-title">
      <div className={b.wrap}>
        <div className={b.head}>
          <h2 id="brand-title" className={b.h2}>אותו עיצוב, במיתוג של כל עסק</h2>
          <p className={b.sub}>מכניסים פעם אחת שם, טלפון, שני צבעים ולוגו, וכל מודעה יוצאת במיתוג שלכם. אין לוגו? מכינים אחד מהאות הראשונה של שם העסק.</p>
        </div>
        <div className={b.brands}>
          {BRAND_SWAP.brands.map((brand, n) => (
            <article key={brand.name} className={b.brandCard}>
              <header className={b.brandHead}>
                <span className={b.swatch} style={{ background: brand.primary }} aria-hidden="true" />
                <span className={b.swatch} style={{ background: brand.accent }} aria-hidden="true" />
                <strong>{brand.name}</strong>
              </header>
              <span className={b.brandFace}>{url(n) ? <img src={url(n)} alt={`המודעה בצבעים של ${brand.name}`} /> : <span className={b.shimmer} />}</span>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ================================================================ 4. what every campaign holds */

function Gets() {
  const [ref, near] = useNear<HTMLElement>();
  const show = SHOWCASES[0];
  const url = useShowAds(show.trade, POSTS, 360, near);
  return (
    <section ref={ref} className={b.screen} aria-labelledby="gets-title">
      <div className={b.wrap}>
        <div className={b.head}>
          <h2 id="gets-title" className={b.h2}>מה מקבלים בכל קמפיין</h2>
          <p className={b.sub}>הכל מוכן לפרסום, בלי גרפיקאי ובלי לחכות.</p>
        </div>
        <div className={b.gets}>
          <article className={b.get}>
            <div className={b.getVisual}>
              <span className={b.fan}>
                {[0, 1, 2].map((i) => (
                  <span key={i}>{url(i) ? <img src={url(i)} alt="" /> : <span className={b.shimmer} />}</span>
                ))}
              </span>
            </div>
            <h3>שלוש מודעות מוכנות</h3>
            <p>כל אחת מזווית אחרת ובעיצוב אחר, כתובות לפי המשפט שלכם.</p>
          </article>
          <article className={b.get}>
            <div className={b.getVisual}>
              <span className={b.shapes} aria-hidden="true">
                <i data-s="status" />
                <i data-s="post" />
                <i data-s="a4" />
                <i data-s="a5" />
                <i data-s="quarter" />
              </span>
            </div>
            <h3>חמישה גדלים לכל מודעה</h3>
            <p>סטטוס, פוסט, דף A4, חצי דף ורבע עמוד לעיתון. הכל בהורדה אחת.</p>
          </article>
          <article className={b.get}>
            <div className={b.getVisual}>
              <span className={b.chat}>
                <span className={b.chatHead}>
                  <Mark name="whatsapp" size={18} />
                  {show.brand.name}
                </span>
                <span className={b.chatBubble}>
                  <b>{show.ads[0].headline}</b>
                  {show.ads[0].sub}
                  <br />✓ {show.ads[0].points[0]}
                  <br />✓ {show.ads[0].points[1]}
                </span>
              </span>
            </div>
            <h3>טקסט מוכן לוואטסאפ</h3>
            <p>לכל מודעה הודעה משלה עם הטלפון שלכם, להעתקה בלחיצה.</p>
          </article>
          <article className={b.get}>
            <div className={b.getVisual}>
              <ol className={b.plan}>
                {WHEN.map((w, i) => (
                  <li key={w}>
                    <span>{i + 1}</span>
                    {w}
                  </li>
                ))}
              </ol>
            </div>
            <h3>מתי לפרסם כל אחת</h3>
            <p>סדר פרסום פשוט, כדי שהקמפיין יחזיק עד סוף המבצע.</p>
          </article>
        </div>
      </div>
    </section>
  );
}

/* ================================================================ 5. why it can be trusted */

const PROMISES = [
  { icon: 'shield', title: 'רק מה שכתבתם', text: 'מחירים, אחוזים ותאריכים מופיעים במודעה רק אם אתם כתבתם אותם.' },
  { icon: 'send', title: 'אתם מפרסמים, לא אנחנו', text: 'המערכת לא שולחת ולא מפרסמת דבר בשמכם. מורידים ושולחים למי שרוצים.' },
  { icon: 'lock', title: 'הפרטים נשארים אצלכם', text: 'שם, טלפון ולוגו נשמרים בדפדפן שלכם בלבד.' },
  { icon: 'pen', title: 'עריכה מלאה כשצריך', text: 'כל מודעה נפתחת בעורך לשינוי טקסט, צבע ותמונה.' },
];
const QUESTIONS = [
  { q: 'כמה זמן זה לוקח?', a: 'בדרך כלל 10 עד 20 שניות מהרגע שכותבים את המשפט ועד ששלוש המודעות מוכנות.' },
  { q: 'צריך לדעת לעצב?', a: 'לא. בוחרים תחום וכותבים משפט אחד. העיצובים מגיעים מוכנים מהמאגר שלנו, והמערכת מכניסה אליהם את הטקסט והפרטים שלכם.' },
  { q: 'באילו גדלים מקבלים את המודעות?', a: 'פוסט מרובע, סטטוס לוואטסאפ, דף A4, חצי דף (A5) ורבע עמוד לעיתון. מורידים מודעה אחת או את כל הקמפיין בקובץ אחד.' },
  { q: 'אפשר לשנות את הטקסט?', a: 'כן. אפשר לפתוח כל מודעה בעורך, או לכתוב בקשה חדשה ולקבל קמפיין אחר.' },
  { q: 'לאילו תחומים זה מתאים?', a: 'כרגע למיזוג אוויר, לייעוץ משכנתאות ולייעוץ עסקי. תחומים נוספים מתווספים למאגר.' },
];

function Trust() {
  const [open, setOpen] = useState(0);
  return (
    <section className={b.screen} aria-labelledby="trust-title">
      <div className={`${b.wrap} ${b.trustGrid}`}>
        <div>
          <h2 id="trust-title" className={b.h2}>פרסום שאפשר לסמוך עליו</h2>
          <ul className={b.promises}>
            {PROMISES.map((p) => (
              <li key={p.title}>
                <span className={b.promiseIcon}>
                  <Icon size={20}>{ICONS[p.icon]}</Icon>
                </span>
                <span>
                  <strong>{p.title}</strong>
                  <small>{p.text}</small>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className={b.faq}>
          <h3 className={b.faqTitle}>שאלות נפוצות</h3>
          {QUESTIONS.map((x, i) => (
            <div key={x.q} className={b.faqItem} data-open={open === i}>
              <button type="button" aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)}>
                {x.q}
                <Icon size={18}>{ICONS.plus}</Icon>
              </button>
              <div className={b.faqAnswer} hidden={open !== i}>
                <p>{x.a}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ================================================================ 6. the next holiday, and the way in */

const BUSINESS_TIP: Record<string, string> = {
  'ראש השנה': 'ברכת שנה טובה ללקוחות ומבצע לפתיחת השנה.',
  'סוכות': 'שעות פתיחה בחול המועד ומבצעי חג.',
  'חנוכה': 'עונת המבצעים והמתנות. הלקוחות כבר מחפשים.',
  'ט״ו בשבט': 'מבצע עונתי ופוסט ברכה קליל.',
  'פורים': 'מבצעים לפני החג ושעות פתיחה מיוחדות.',
  'פסח': 'מבצעים לפני החג ושעות הפעילות בחג עצמו.',
  'ל״ג בעומר': 'אירועים בחוץ: ציוד, אוכל ופעילויות.',
  'שבועות': 'מבצע חג קצר וברכה ללקוחות.',
};

function Closing({ trade, onStart }: { trade: string; onStart: () => void }) {
  const [next, setNext] = useState<{ holiday: Holiday; days: number } | null>(null);
  useEffect(() => setNext(nextHolidays(new Date(), 1, 60)[0] ?? null), []);
  return (
    <section className={`${b.screen} ${b.closingScreen}`} aria-labelledby="closing-title">
      <div className={b.wrap}>
        <div className={b.closing}>
          {next && (
            <span className={b.season}>
              {next.holiday.name} {inDays(next.days)} · {BUSINESS_TIP[next.holiday.name] ?? 'זה הזמן לפרסם.'}
            </span>
          )}
          <h2 id="closing-title">{next ? `הקמפיין ל${next.holiday.name} מוכן בעוד דקה` : 'הקמפיין הבא של העסק מוכן בעוד דקה'}</h2>
          <p>כותבים משפט אחד ומקבלים שלוש מודעות במיתוג שלכם.</p>
          <div className={b.actions}>
            {next && (
              <Link href={campaignHref({ trade, request: `מבצע ל${next.holiday.name}: ` })} className={b.primary}>
                להכין קמפיין ל{next.holiday.name}
                <Icon size={18}>{ICONS.arrow}</Icon>
              </Link>
            )}
            <button type="button" className={next ? b.secondary : b.primary} onClick={onStart}>
              לכתוב בקשה אחרת
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

/** the business pages' own footer, on their near-black (the site's footer belongs to the private door's paper) */
export function BusinessFooter() {
  return (
    <footer className={`${b.wrap} ${b.footer}`}>
      <span>© {new Date().getFullYear()} סטודיו עיצוב · מודעות לעסקים</span>
      <nav aria-label="האתר">
        <Link href="/">לשמחה</Link>
        <Link href="/business">לעסק</Link>
        <Link href={campaignHref()}>קמפיין בלחיצה</Link>
        <Link href="/accessibility">הצהרת נגישות</Link>
      </nav>
      <small className={b.trademarks}>WhatsApp,‏ Instagram ו־Facebook הם סימני מסחר של בעליהם.</small>
    </footer>
  );
}
