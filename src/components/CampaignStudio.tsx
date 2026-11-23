'use client';

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BusinessFooter } from './BusinessPro';
import c from './campaign.module.css';
import { useIdeas } from './useIdeas';
import type { Idea } from '@/lib/ideas';
import { CAMPAIGN_TRADES, fillCampaignAd, logoOf, NO_WORDS, WHEN, whatsappText, type CampaignBrand, type CampaignWords } from '@/lib/campaign';
import { letterLogo } from '@/lib/letterLogo';
import { showcaseOf } from '@/lib/showcase';
import { renderDoc } from '@/lib/renderDoc';
import type { CanvasDoc } from '@/lib/types';

type Size = { id: string; name: string; label: string; width_mm: number; height_mm: number; canvas: CanvasDoc };
type Ad = CampaignWords & { direction: string; family: string; sizes: Size[] };
type Brand = CampaignBrand & { logo?: string; trade?: string };
type Step = 'request' | 'campaign';
type Listed = { id: string; name: string; topic: string | null };

const BRAND_KEY = 'campaign-brand-v1';
/** the catalogue's own colours, so an owner who changes nothing sees the designs as they are */
const EMPTY: Brand = { name: '', phone: '', primary: '#14336b', accent: '#e8a33d', trade: CAMPAIGN_TRADES[0] };
/** the design the live sample is drawn on, per trade (else the trade's first post) */
const SAMPLE: Record<string, string> = { 'מיזוג אוויר': 'התקנה · פוסט', 'ייעוץ משכנתאות': 'דירה ראשונה · פוסט', 'ייעוץ עסקי': 'סדר בעסק · פוסט' };
const STAGES = ['קוראים את הבקשה', 'כותבים שלוש מודעות', 'בוחרים עיצובים מהמאגר', 'מכניסים את הפרטים שלכם'];
const STEPS: { id: Step; label: string }[] = [
  { id: 'request', label: 'כותבים מה מפרסמים' },
  { id: 'campaign', label: 'מקבלים את הקמפיין' },
];

const store = {
  get(): Brand | null {
    try {
      return JSON.parse(localStorage.getItem(BRAND_KEY) ?? 'null');
    } catch {
      return null;
    }
  },
  set(b: Brand) {
    try {
      localStorage.setItem(BRAND_KEY, JSON.stringify(b));
    } catch {}
  },
};

/** a picked logo, made small enough to keep in the browser */
function readLogo(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 400 / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.naturalWidth * scale);
      canvas.height = Math.round(img.naturalHeight * scale);
      canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('הקובץ שנבחר אינו תמונה'));
    };
    img.src = url;
  });
}

const dataBytes = (url: string) => Uint8Array.from(atob(url.split(',')[1]), (ch) => ch.charCodeAt(0));
function save(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/**
 * The business pilot: a whole campaign from one sentence, in three clear steps. The owner gives their details once
 * (kept in this browser) while a real ad from the catalogue takes them on beside the form; writes what they want to
 * advertise; and gets three ads from different angles, each in one of the trade's designs and in every size, drawn
 * with their name, phone, colours and logo, with when to post each, the words as a WhatsApp message, a download of one
 * size or of everything, and a way into the editor.
 */
export function CampaignStudio() {
  const router = useRouter();
  const [brand, setBrand] = useState<Brand>(EMPTY);
  const [step, setStep] = useState<Step>('request');
  const [details, setDetails] = useState(false);
  const [needName, setNeedName] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const [request, setRequest] = useState('');
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState(0);
  const [error, setError] = useState('');
  const [needsLogin, setNeedsLogin] = useState(false);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [asked, setAsked] = useState('');
  const [ads, setAds] = useState<Ad[] | null>(null);
  const [autoStart, setAutoStart] = useState('');
  const [chosen, setChosen] = useState<number[]>([]);
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<Map<string, string> | null>(null);
  const [listed, setListed] = useState<Listed[]>([]);
  const [sample, setSample] = useState<CanvasDoc | null>(null);
  const [sampleUrl, setSampleUrl] = useState('');
  const [working, setWorking] = useState('');
  const [copied, setCopied] = useState(-1);
  const topRef = useRef<HTMLDivElement>(null);
  const trade = brand.trade && CAMPAIGN_TRADES.includes(brand.trade) ? brand.trade : CAMPAIGN_TRADES[0];
  const ideas = useIdeas(trade);
  const [add, setAdd] = useState('');
  const requestRef = useRef<HTMLTextAreaElement>(null);

  /** an idea goes in the box, with the cursor at its end for what the owner adds */
  function pick(idea: Idea) {
    const text = idea.add ? `${idea.sentence}, ` : idea.sentence;
    setRequest(text);
    setAdd(idea.add ?? '');
    requestAnimationFrame(() => {
      const el = requestRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(text.length, text.length);
    });
  }

  useEffect(() => {
    // a trade and a request may come from the business door's own request box
    const q = new URLSearchParams(window.location.search);
    const asked = q.get('trade');
    const wanted = q.get('request')?.slice(0, 400) ?? '';
    const saved = store.get();
    const start = { ...EMPTY, ...saved, ...(asked && CAMPAIGN_TRADES.includes(asked) ? { trade: asked } : {}) };
    setBrand(start);
    if (wanted) setRequest(wanted);
    // a whole sentence from the door starts the campaign at once; a holiday's opening ("מבצע לחנוכה: ") waits for the rest
    if (wanted.trim() && !/[:：]\s*$/.test(wanted)) setAutoStart(wanted.trim());
    fetch('/api/library')
      .then((r) => (r.ok ? r.json() : { images: [] }))
      .then((lib: { images: { id: string; file: string }[] }) => setFiles(new Map(lib.images.map((i) => [i.id, `/api/uploads/${i.file}`]))))
      .catch(() => setFiles(new Map()));
    fetch('/api/templates')
      .then((r) => (r.ok ? r.json() : []))
      .then(setListed)
      .catch(() => {});
  }, []);

  // the live sample: one real ad of the chosen trade
  useEffect(() => {
    const t = listed.find((x) => x.topic === trade && x.name === SAMPLE[trade]) ?? listed.find((x) => x.topic === trade && x.name.endsWith('· פוסט'));
    if (!t) return;
    let alive = true;
    fetch(`/api/projects/${t.id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((p) => alive && p?.canvas && setSample(p.canvas))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [listed, trade]);

  useEffect(() => {
    if (!busy) return;
    setStage(0);
    const t = setInterval(() => setStage((n) => Math.min(n + 1, STAGES.length - 1)), 4000);
    return () => clearInterval(t);
  }, [busy]);

  const drawWith = async (look: Brand, doc: CanvasDoc, width: number, type: 'image/png' | 'image/jpeg') => {
    // the owner's logo; without one, their first letter in their colours (never the catalogue's placeholder mark)
    const mark = look.logo ?? (look.name.trim() ? await letterLogo(look.name, look.primary, look.accent) : null);
    const logo = mark ? logoOf(doc) : null;
    return renderDoc(doc, { files: files ?? new Map(), replace: logo && mark ? new Map([[logo.id, mark]]) : undefined, width, type });
  };
  const draw = (doc: CanvasDoc, width: number, type: 'image/png' | 'image/jpeg') => drawWith(brand, doc, width, type);
  const drawAd = (ad: Ad, size: Size, width: number, type: 'image/png' | 'image/jpeg') => draw(fillCampaignAd(size.canvas, ad, brand), width, type);

  // the sample takes the details as they are typed (a moment after the last key)
  const look = JSON.stringify([brand.name, brand.phone, brand.primary, brand.accent, brand.logo?.length]);
  useEffect(() => {
    if (!sample || !files || step === 'campaign') return;
    let alive = true;
    const t = setTimeout(async () => {
      // before the owner gives their details, the sample wears a made-up business's, never the catalogue's placeholders
      const look: Brand = brand.name.trim() ? brand : { ...showcaseOf(trade).brand, logo: undefined };
      const url = await drawWith(look, fillCampaignAd(sample, NO_WORDS, look), 720, 'image/jpeg').catch(() => '');
      if (alive && url) setSampleUrl(url);
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sample, files, look, step]);

  // the size shown of each ad, drawn again whenever it or the details change
  const shownKeys = useMemo(() => (ads ?? []).map((ad, i) => `${i}:${ad.sizes[chosen[i] ?? 0]?.id}:${look}`), [ads, chosen, look]);
  useEffect(() => {
    if (!ads || !files) return;
    let alive = true;
    (async () => {
      for (const [i, ad] of ads.entries()) {
        const key = shownKeys[i];
        if (previews[key]) continue;
        const url = await drawAd(ad, ad.sizes[chosen[i] ?? 0], 720, 'image/jpeg').catch(() => '');
        if (!alive) return;
        if (url) setPreviews((p) => ({ ...p, [key]: url }));
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownKeys, files]);

  const toTop = () => setTimeout(() => topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);

  // the details are kept as they are typed, once there is a name
  useEffect(() => {
    if (brand.name.trim()) {
      store.set(brand);
      setNeedName(false);
    }
  }, [brand]);

  // the door's sentence: the campaign starts as soon as the page is ready
  useEffect(() => {
    if (!autoStart) return;
    setAutoStart('');
    compose(autoStart);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart]);

  /** a download or the editor needs the business's name on the ads first */
  function named() {
    if (brand.name.trim()) return true;
    setNeedName(true);
    setDetails(true);
    setTimeout(() => {
      nameRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      nameRef.current?.focus({ preventScroll: true });
    }, 60);
    return false;
  }

  async function pickLogo(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const logo = await readLogo(file);
      setBrand((b) => ({ ...b, logo }));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function compose(text: string) {
    setBusy(true);
    setError('');
    setNeedsLogin(false);
    setQuestion('');
    setAds(null);
    setAsked(text);
    toTop();
    try {
      const res = await fetch('/api/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ request: text, trade, brand: { name: brand.name, phone: brand.phone } }),
      });
      const d = await res.json().catch(() => ({}));
      if (res.status === 401) {
        setNeedsLogin(true);
        return;
      }
      if (!res.ok) throw new Error(d.error || 'לא הצלחנו להכין את הקמפיין');
      if (d.question) {
        setQuestion(d.question);
        return;
      }
      setAds(d.ads);
      setChosen(d.ads.map(() => 0));
      setPreviews({});
      setStep('campaign');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (request.trim() && !busy) compose(request.trim());
  }

  function reply(e: FormEvent) {
    e.preventDefault();
    if (!answer.trim()) return;
    const text = `${request.trim()}\n${answer.trim()}`;
    setRequest(text);
    setAnswer('');
    compose(text);
  }

  function again() {
    setAds(null);
    setQuestion('');
    setStep('request');
    toTop();
  }

  async function downloadOne(i: number) {
    if (!ads || !named()) return;
    const ad = ads[i];
    const size = ad.sizes[chosen[i] ?? 0];
    setWorking(`one-${i}`);
    try {
      const url = await drawAd(ad, size, 1600, 'image/png');
      save(new Blob([dataBytes(url)], { type: 'image/png' }), `${ad.family} · ${size.label}.png`);
    } catch {
      setError('ההורדה נכשלה. נסו שוב.');
    } finally {
      setWorking('');
    }
  }

  async function downloadAll() {
    if (!ads || !named()) return;
    setWorking('all');
    try {
      const { zipSync, strToU8 } = await import('fflate');
      const entries: Record<string, Uint8Array> = {};
      for (const [i, ad] of ads.entries()) {
        for (const size of ad.sizes) entries[`מודעה ${i + 1} · ${ad.family}/${size.label}.png`] = dataBytes(await drawAd(ad, size, 1400, 'image/png'));
        entries[`מודעה ${i + 1} · ${ad.family}/הודעה לוואטסאפ.txt`] = strToU8(whatsappText(ad, brand));
      }
      save(new Blob([zipSync(entries, { level: 0 })], { type: 'application/zip' }), `קמפיין · ${brand.name || 'העסק'}.zip`);
    } catch {
      setError('לא הצלחנו להכין את הקובץ. נסו שוב.');
    } finally {
      setWorking('');
    }
  }

  async function edit(i: number) {
    if (!ads || !named()) return;
    const ad = ads[i];
    setWorking(`edit-${i}`);
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ templateId: ad.sizes[chosen[i] ?? 0].id, campaign: { words: ad, brand } }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || 'לא הצלחנו לפתוח את המודעה');
      router.push(`/editor/${d.id}`);
    } catch (err) {
      setError((err as Error).message);
      setWorking('');
    }
  }

  async function copyMessage(i: number) {
    if (!ads) return;
    try {
      await navigator.clipboard.writeText(whatsappText(ads[i], brand));
      setCopied(i);
      setTimeout(() => setCopied(-1), 2000);
    } catch {
      setError('לא הצלחנו להעתיק. אפשר לנסות שוב.');
    }
  }

  const at = STEPS.findIndex((x) => x.id === step);

  /** the business's details, put on the ads as they are typed */
  const detailsPanel = (
    <section className={`${c.panel} ${c.details}`} data-need={needName || !brand.name.trim()} aria-labelledby="details-title">
      <div className={c.panelHead}>
        <h2 id="details-title">{brand.name.trim() ? 'פרטי העסק על המודעות' : 'עכשיו שימו את העסק שלכם על המודעות'}</h2>
        <p>{needName ? 'רגע לפני ההורדה: איך קוראים לעסק?' : 'השם, הטלפון, הצבעים והלוגו נכנסים מיד לכל המודעות ולכל הגדלים.'}</p>
      </div>
      <div className={c.detailsGrid}>
        <label className={c.field}>
          <span>שם העסק</span>
          <input ref={nameRef} value={brand.name} onChange={(e) => setBrand({ ...brand, name: e.target.value })} maxLength={60} placeholder="כפי שיופיע במודעות" />
        </label>
        <label className={c.field}>
          <span>טלפון</span>
          <input value={brand.phone} onChange={(e) => setBrand({ ...brand, phone: e.target.value })} maxLength={30} inputMode="tel" dir="ltr" placeholder="050-0000000" />
        </label>
        <div className={c.field}>
          <span>צבעי העסק</span>
          <span className={c.colors}>
            <label className={c.color}>
              <input type="color" value={brand.primary} onChange={(e) => setBrand({ ...brand, primary: e.target.value })} />
              <span>ראשי</span>
            </label>
            <label className={c.color}>
              <input type="color" value={brand.accent} onChange={(e) => setBrand({ ...brand, accent: e.target.value })} />
              <span>משני</span>
            </label>
          </span>
        </div>
        <div className={c.field}>
          <span>לוגו</span>
          <span className={c.logoRow}>
            {brand.logo && <img src={brand.logo} alt="הלוגו שנבחר" className={c.logo} />}
            <label className={c.secondary}>
              {brand.logo ? 'החלפה' : 'העלאת לוגו'}
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={pickLogo} className={c.fileInput} />
            </label>
            {brand.logo && (
              <button type="button" className={c.text} onClick={() => setBrand({ ...brand, logo: undefined })}>
                הסרה
              </button>
            )}
          </span>
        </div>
      </div>
      {brand.name.trim() && (
        <button type="button" className={`${c.text} ${c.close}`} onClick={() => setDetails(false)}>
          סגירה
        </button>
      )}
    </section>
  );

  return (
    <div className={c.page}>
      <div className={c.backdrop} aria-hidden="true" />
      <div className={c.wrap} ref={topRef}>
        <header className={c.header}>
          <Link className={c.back} href="/business">
            → לעסק
          </Link>
          <h1 className={c.title}>{step === 'campaign' ? 'הקמפיין שלכם מוכן' : 'מה תרצו לפרסם?'}</h1>
          <ol className={c.steps} aria-label="שלבים">
            {STEPS.map((x, i) => (
              <li key={x.id} data-state={i < at ? 'done' : i === at ? 'now' : 'next'} aria-current={i === at ? 'step' : undefined}>
                <span className={c.stepNum}>{i < at ? '✓' : i + 1}</span>
                {x.label}
              </li>
            ))}
          </ol>
        </header>

        {step !== 'campaign' && (
          <div className={c.workspace}>
            <div className={c.column}>
              <form className={c.panel} onSubmit={submit}>
                <div className={c.trades} role="radiogroup" aria-label="התחום">
                  {CAMPAIGN_TRADES.map((t) => (
                    <button key={t} type="button" role="radio" aria-checked={t === trade} onClick={() => setBrand({ ...brand, trade: t })} disabled={busy}>
                      {t}
                    </button>
                  ))}
                </div>
                <label htmlFor="campaign-request" className={c.srOnly}>
                  מה תרצו לפרסם?
                </label>
                <textarea
                  ref={requestRef}
                  id="campaign-request"
                  className={c.request}
                  value={request}
                  onChange={(e) => {
                    setRequest(e.target.value);
                    if (!e.target.value.trim()) setAdd('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) submit(e);
                  }}
                  rows={3}
                  maxLength={400}
                  placeholder="משפט אחד, כמו שמספרים לחבר. למשל: מבצע חנוכה, 20% הנחה על התקנת מזגן עד סוף החודש"
                  disabled={busy}
                />
                {add && (
                  <p className={c.addHint} aria-live="polite">
                    כדאי להוסיף: {add}
                  </p>
                )}
                <div className={c.examples}>
                  <span>רעיונות לקמפיין עכשיו:</span>
                  {ideas.map((idea) => (
                    <button key={idea.title} type="button" className={c.chip} title={idea.sentence} onClick={() => pick(idea)} disabled={busy}>
                      {idea.title}
                    </button>
                  ))}
                </div>
                <button type="submit" className={c.primary} disabled={busy || !request.trim()}>
                  {busy ? 'מכינים את הקמפיין…' : 'הכינו לי קמפיין ←'}
                </button>
                <p className={c.hint}>במודעות יופיעו רק פרטים ומספרים שכתבתם. את השם, הטלפון והלוגו מוסיפים אחרי שרואים את המודעות.</p>
              </form>
              {question && (
                <form className={`${c.panel} ${c.question}`} onSubmit={reply}>
                  <div className={c.panelHead}>
                    <h2>שאלה אחת לפני שמתחילים</h2>
                    <p>{question}</p>
                  </div>
                  <input className={c.input} value={answer} onChange={(e) => setAnswer(e.target.value)} maxLength={200} aria-label="התשובה" autoFocus />
                  <button type="submit" className={c.primary} disabled={busy || !answer.trim()}>
                    המשך ←
                  </button>
                </form>
              )}
              {needsLogin && (
                <p className={c.alert} role="alert">
                  כדי להכין קמפיין צריך להתחבר. <Link href={`/login?next=${encodeURIComponent('/business/campaign')}`}>להתחברות ←</Link>
                </p>
              )}
              {error && (
                <p className={c.alert} role="alert">
                  {error}
                </p>
              )}
            </div>

            {/* beside the form: what comes out; while the campaign is made, its progress */}
            <aside className={c.stage} aria-live="polite">
              {busy ? (
                <div className={c.making}>
                  <strong className={c.makingTitle}>מכינים לכם שלוש מודעות</strong>
                  <div className={c.skeletons} aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </div>
                  <ol className={c.progress}>
                    {STAGES.map((x, i) => (
                      <li key={x} data-state={i < stage ? 'done' : i === stage ? 'now' : 'next'}>
                        <span>{i < stage ? '✓' : ''}</span>
                        {x}
                      </li>
                    ))}
                  </ol>
                </div>
              ) : (
                <figure className={c.sample}>
                  <div className={c.sampleFace}>{sampleUrl ? <img src={sampleUrl} alt="מודעה לדוגמה מהמאגר" /> : <span className={c.loading} />}</div>
                  <figcaption>
                    <strong>תקבלו שלוש מודעות כאלה</strong>
                    <span>כל אחת בעיצוב אחר מהמאגר, בחמישה גדלים, עם טקסט לוואטסאפ.</span>
                  </figcaption>
                </figure>
              )}
            </aside>
          </div>
        )}

        {step === 'campaign' && ads && (
          <section className={c.results} aria-label="הקמפיין">
            <div className={c.summary}>
              <p>
                הבקשה: <q>{asked}</q>
                <br />
                שלוש מודעות, כל אחת בחמישה גדלים. בוחרים גודל, מורידים ומפרסמים.
              </p>
              <div className={c.summaryActions}>
                <button type="button" className={c.primary} onClick={downloadAll} disabled={!!working}>
                  {working === 'all' ? 'מכינים את הקבצים…' : 'הורדת כל הקמפיין'}
                </button>
                <button type="button" className={c.secondary} onClick={again}>
                  בקשה חדשה
                </button>
              </div>
            </div>

            {!brand.name.trim() || details ? (
              detailsPanel
            ) : (
              <div className={c.businessLine}>
                {brand.logo && <img src={brand.logo} alt="" className={c.logoSmall} />}
                <span>
                  <strong>{brand.name}</strong>
                  <small>
                    {trade}
                    {brand.phone && <> · <bdi dir="ltr">{brand.phone}</bdi></>}
                  </small>
                </span>
                <span className={c.swatches} aria-hidden="true">
                  <i style={{ background: brand.primary }} />
                  <i style={{ background: brand.accent }} />
                </span>
                <button type="button" className={c.text} onClick={() => setDetails(true)}>
                  שינוי פרטים
                </button>
              </div>
            )}
            {error && (
              <p className={c.alert} role="alert">
                {error}
              </p>
            )}

            <div className={c.ads}>
              {ads.map((ad, i) => {
                const size = ad.sizes[chosen[i] ?? 0];
                const preview = previews[shownKeys[i]];
                return (
                  <article key={i} className={c.ad}>
                    <header className={c.adHead}>
                      <span className={c.when}>
                        {i + 1} · {WHEN[i] ?? 'כשנוח לכם'}
                      </span>
                      <h3>{ad.direction}</h3>
                    </header>
                    <div className={c.face} style={{ aspectRatio: `${size.width_mm} / ${size.height_mm}` }} aria-busy={!preview}>
                      {preview ? <img src={preview} alt={`${ad.headline}, ${size.label}`} /> : <span className={c.loading} />}
                    </div>
                    <div className={c.sizes} role="radiogroup" aria-label="גודל">
                      {ad.sizes.map((sz, k) => (
                        <button
                          key={sz.id}
                          type="button"
                          role="radio"
                          aria-checked={k === (chosen[i] ?? 0)}
                          onClick={() => setChosen((ch) => ch.map((v, j) => (j === i ? k : v)))}
                        >
                          {sz.label}
                        </button>
                      ))}
                    </div>
                    <div className={c.adActions}>
                      <button type="button" className={c.primary} onClick={() => downloadOne(i)} disabled={!!working}>
                        {working === `one-${i}` ? 'מכינים…' : `הורדה (${size.label})`}
                      </button>
                      <button type="button" className={c.secondary} onClick={() => copyMessage(i)}>
                        {copied === i ? 'הטקסט הועתק ✓' : 'טקסט לוואטסאפ'}
                      </button>
                      <button type="button" className={c.text} onClick={() => edit(i)} disabled={!!working}>
                        {working === `edit-${i}` ? 'פותחים…' : 'עריכה'}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
            <p className={c.footnote}>מודעה שנפתחת לעריכה מקבלת את הטקסטים והצבעים. הלוגו מופיע בהורדות מהעמוד הזה.</p>
          </section>
        )}
      </div>
      <BusinessFooter />
    </div>
  );
}
