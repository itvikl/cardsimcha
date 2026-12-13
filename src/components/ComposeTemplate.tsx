'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import type { ImageAsset } from '@/lib/types';
import type { Wording } from '@/lib/data/wordings';
import type { TreeNode } from '@/lib/data/tree';
import { PlaceChips, PlacePicker, type TreeData } from '@/components/PlacePicker';
import { WordingPage } from '@/components/WordingPage';
import { composeTemplate } from '@/lib/composeTemplate';
import { renderDoc } from '@/lib/renderDoc';
import { emptyDoc } from '@/lib/canvas';
import { fitScore, fitWords, GOOD_FIT, MIN_FIT, shapeOf } from '@/lib/wordingShape';
import { ShapeGlyph } from '@/components/ShapeGlyph';

/**
 * A new template from the library: the admin picks a background, a wording (נוסח) of the same page shape, and stickers,
 * sees the card as it will be (the wording set in the background's text areas, in its colours), names it and files it
 * on the tree. It is saved as a draft and opens in the editor, to adjust and publish.
 */

const sameShape = (a: number | undefined, b: number | undefined) => a === undefined || b === undefined || Math.abs(a - b) / b < 0.015;
const urlOf = (i: ImageAsset) => `/api/uploads/${i.file}`;

export function ComposeTemplate({
  images,
  wordings,
  tree,
  nodes,
  background: first,
  assetPlaces,
  places: startPlaces,
  onClose,
}: {
  images: ImageAsset[];
  wordings: Wording[];
  tree: TreeData | null;
  nodes: TreeNode[];
  /** the background to start from (the library card it was opened on) */
  background?: ImageAsset | null;
  /** asset id → the tree places it is filed on (a new template starts on its background's) */
  assetPlaces: Record<string, string[]>;
  /** the tree places to file it on, when it was opened from one */
  places?: string[];
  onClose: () => void;
}) {
  const router = useRouter();
  const backgrounds = useMemo(() => images.filter((i) => i.role === 'background'), [images]);
  const stickers = useMemo(() => images.filter((i) => i.role === 'sticker'), [images]);
  const decor = useMemo(() => new Set(images.filter((i) => i.role === 'decor').map((i) => i.id)), [images]);
  const files = useMemo(() => new Map(images.map((i) => [i.id, urlOf(i)])), [images]);

  const [bgId, setBgId] = useState(first?.id ?? '');
  const bg = backgrounds.find((b) => b.id === bgId) ?? null;
  // the wordings of the background's shape, best fit first: the size each comes out at in its text areas
  const fits = useMemo(() => {
    if (!bg) return [];
    return wordings
      .filter((w) => sameShape(bg.aspect, w.aspect))
      .map((w) => ({ ...w, fit: fitScore(emptyDoc(w.page.width_mm, w.page.height_mm), w, bg), shape: shapeOf(w.elements, w.areas) }))
      .sort((a, b) => b.fit - a.fit);
  }, [bg, wordings]);
  const [wordingId, setWordingId] = useState('');
  const wording = fits.find((w) => w.id === wordingId) ?? null;
  const [stickerIds, setStickerIds] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [places, setPlaces] = useState<string[]>(startPlaces ?? []);
  const [choosing, setChoosing] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // a new background: its own places to start with, and a wording only if it still fits
  useEffect(() => {
    if (!bg) return;
    if (wordingId && !fits.some((w) => w.id === wordingId)) setWordingId('');
    if (!places.length) setPlaces(assetPlaces[bg.id] ?? []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bgId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !choosing && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, choosing]);

  // the card as it will be saved, drawn
  const doc = useMemo(() => {
    if (!bg || !wording) return null;
    const picked = stickerIds.map((id) => stickers.find((s) => s.id === id)).filter((s): s is ImageAsset => !!s);
    return composeTemplate({ background: bg, wording, stickers: picked, isDecor: (a) => decor.has(a) });
  }, [bg, wording, stickerIds, stickers, decor]);
  useEffect(() => {
    let live = true;
    setPreview(null);
    setProblem('');
    if (!doc) return;
    if ('error' in doc) {
      setProblem(doc.error);
      return;
    }
    renderDoc(doc, { files, width: 560, type: 'image/jpeg' })
      .then((url) => live && setPreview(url))
      .catch(() => live && setProblem('לא הצלחנו לצייר את התצוגה'));
    return () => {
      live = false;
    };
  }, [doc, files]);

  const save = async () => {
    setError('');
    if (!bg || !wording) return setError('בחרו רקע ונוסח');
    if (!name.trim()) return setError('תנו שם לתבנית');
    if (!places.length) return setError('בחרו מקום בעץ');
    setSaving(true);
    try {
      const res = await fetch('/api/templates/compose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), backgroundId: bg.id, wordingId: wording.id, stickerIds, places }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'שגיאה לא צפויה');
      router.push(`/editor/${data.id}`);
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  };

  const toggleSticker = (id: string) => setStickerIds((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));

  return (
    <div className="ta-dialog" role="dialog" aria-modal="true" aria-label="תבנית חדשה מהספרייה" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="ta-panel ct-panel">
        <header className="ta-head">
          <h2>תבנית חדשה מהספרייה</h2>
          <p>בוחרים רקע, נוסח באותה צורת דף ומדבקות. הנוסח נכנס לאזור הטקסט של הרקע ומקבל את צבעי הטקסט שלו. התבנית נשמרת כטיוטה ונפתחת בעורך, לסידור ולפרסום.</p>
        </header>
        <div className="ct-body">
          <div className="ct-preview">
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="תצוגה של התבנית" />
            ) : (
              <span className="status">{problem || (!bg ? 'בחרו רקע' : !wording ? 'בחרו נוסח' : 'מצייר…')}</span>
            )}
          </div>
          <div className="ct-steps">
            <section>
              <h3>1. רקע</h3>
              <div className="ct-strip">
                {backgrounds.map((b) => (
                  <button key={b.id} type="button" className={'ct-pick' + (b.id === bgId ? ' on' : '')} aria-pressed={b.id === bgId} title={b.name} onClick={() => setBgId(b.id)}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={urlOf(b)} alt={b.name} loading="lazy" />
                    {!b.textAreas?.length && <span className="ct-warn">בלי אזור טקסט</span>}
                  </button>
                ))}
              </div>
              {bg && !bg.textAreas?.length && <p className="status">לרקע הזה אין אזור טקסט: הנוסח יישב במקום שבו עוצב. אפשר לסמן אזור בספרייה.</p>}
            </section>
            <section>
              <h3>2. נוסח</h3>
              {!bg ? (
                <p className="status">קודם בוחרים רקע.</p>
              ) : fits.length === 0 ? (
                <p className="status">אין בספרייה נוסח בצורת הדף של הרקע הזה.</p>
              ) : (
                <>
                <p className="status">מסודרים לפי ההתאמה: הגודל שבו הנוסח ייצא באזורי הטקסט של הרקע, לעומת הגודל שהמעצב קבע לו. נוסח מתחת ל־{Math.round(MIN_FIT * 100)}% יוצא קטן מדי.</p>
                <div className="ct-strip">
                  {fits.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      className={'ct-pick ct-wording' + (w.id === wordingId ? ' on' : '') + (w.fit < MIN_FIT ? ' ct-small' : '')}
                      aria-pressed={w.id === wordingId}
                      title={`${w.name} · ${w.shape.label}`}
                      onClick={() => setWordingId(w.id)}
                    >
                      <WordingPage wording={w} files={files} className="ct-wording-face" crop />
                      <span className="ct-name">{w.name}</span>
                      <span className="ct-fit" data-fit={w.fit >= GOOD_FIT ? 'good' : w.fit >= MIN_FIT ? 'ok' : 'small'}>
                        <ShapeGlyph shape={w.shape} size={16} />
                        {Math.round(w.fit * 100)}% · {fitWords(w.fit)}
                      </span>
                    </button>
                  ))}
                </div>
                </>
              )}
            </section>
            <section>
              <h3>3. מדבקות (לא חובה)</h3>
              {stickers.length === 0 ? (
                <p className="status">אין מדבקות בספרייה.</p>
              ) : (
                <div className="ct-strip">
                  {stickers.map((s) => (
                    <button key={s.id} type="button" className={'ct-pick ct-sticker' + (stickerIds.includes(s.id) ? ' on' : '')} aria-pressed={stickerIds.includes(s.id)} title={s.name} onClick={() => toggleSticker(s.id)}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={urlOf(s)} alt={s.name} loading="lazy" />
                    </button>
                  ))}
                </div>
              )}
            </section>
            <section className="ct-meta">
              <h3>4. שם ומקום</h3>
              <label className="field">
                שם התבנית
                <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} placeholder="למשל: חנוכת הבית · כינור" />
              </label>
              <div className="field">
                מקום בעץ
                <span className="row">
                  <PlaceChips nodes={nodes} ids={places} />
                  <button type="button" className="btn small" onClick={() => setChoosing(true)} disabled={!tree}>
                    {places.length ? 'שינוי שיוך' : 'שיוך לעץ'}
                  </button>
                </span>
              </div>
            </section>
          </div>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <footer className="row ta-foot">
          <span className="status">נשמרת כטיוטה: לקוחות לא רואים אותה עד שמפרסמים.</span>
          <span className="spacer" />
          <button type="button" className="btn small" onClick={onClose}>
            ביטול
          </button>
          <button type="button" className="btn small primary" onClick={save} disabled={saving || !preview}>
            {saving ? 'יוצר…' : 'יצירת התבנית'}
          </button>
        </footer>
      </div>
      {tree && choosing && (
        <PlacePicker
          title="איפה התבנית מופיעה"
          note="הלקוח רואה את התבנית במקום הזה בעץ, ויכול להחליף בה רקעים ונוסחים שמשויכים לאותו מקום."
          data={tree}
          door="private"
          value={places}
          onClose={() => setChoosing(false)}
          onSave={(ids) => {
            if (ids) setPlaces(ids);
            setChoosing(false);
          }}
        />
      )}
    </div>
  );
}
