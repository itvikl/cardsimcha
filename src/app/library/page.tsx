'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Category, ImageAsset } from '@/lib/types';
import type { Wording } from '@/lib/data/wordings';
import type { TreeNode } from '@/lib/data/tree';
import { useMe } from '@/components/Auth';
import { PlaceChips, PlacePicker, sameIds, useTreeData } from '@/components/PlacePicker';
import { STAGE_FOLDER } from '@/lib/stage';
import { WordingPage } from '@/components/WordingPage';
import { TextAreasEditor } from '@/components/TextAreasEditor';
import { ComposeTemplate } from '@/components/ComposeTemplate';
import { ShapeGlyph } from '@/components/ShapeGlyph';
import { areaPart } from '@/components/TextAreasEditor';
import { shapeOf, type ShapeKind, type WordingShape } from '@/lib/wordingShape';
import { DARK_TEXT, LIGHT_TEXT } from '@/lib/wordingFit';
import { PART_NAMES } from '@/lib/wordingParts';
import type { WordingPart } from '@/lib/types';

/**
 * The library a template is built from, in three parts: רקעים (a clean page picture with a text area), נוסחים (the
 * texts as one group, drawn on a blank page) and מדבקות (transparent pictures: props a customer adds). Each part is
 * filed on the occasion tree and made for a page shape; a customer swaps only within the same shape, among the parts
 * filed on the card's places. A fourth tab sorts the pictures from before the parts (the old folders) into the first two.
 */

type Tab = 'backgrounds' | 'wordings' | 'stickers' | 'unsorted';
const TABS: { id: Tab; label: string }[] = [
  { id: 'backgrounds', label: 'רקעים' },
  { id: 'wordings', label: 'נוסחים' },
  { id: 'stickers', label: 'מדבקות' },
  { id: 'unsorted', label: 'לא ממוינות' },
];
/** the folders new uploads go in (the ones an import uses too) */
const FOLDER: Record<'background' | 'sticker', string> = { background: 'רקעים', sticker: 'מדבקות' };
/** the tree filter's "filed nowhere" */
const NOWHERE = '__nowhere__';
/** the shape filter's "made for any shape" */
const ANY_SHAPE = 'any';

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'שגיאה לא צפויה');
  return data as T;
}

function readSize(file: File): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('אינו תמונה תקינה'));
    };
    img.src = url;
  });
}

/** a page shape in words: "A לאורך", "ריבוע", "לרוחב 16:9"... */
function shapeName(aspect: number): string {
  const near = (v: number) => Math.abs(aspect - v) / v < 0.015;
  if (near(1)) return 'ריבוע';
  if (near(Math.SQRT1_2)) return 'A לאורך (A4, A5…)';
  if (near(Math.SQRT2)) return 'A לרוחב (A4, A5…)';
  for (const [w, h] of [[2, 3], [3, 4], [4, 5], [9, 16], [1, 2], [5, 7]]) {
    if (near(w / h)) return `לאורך ${w}:${h}`;
    if (near(h / w)) return `לרוחב ${h}:${w}`;
  }
  return `${aspect < 1 ? 'לאורך' : 'לרוחב'} ${aspect.toFixed(2)}`;
}
/** the shape a filter groups by: shapes within 1.5% are one */
const shapeKey = (aspect: number | undefined) => (aspect === undefined ? ANY_SHAPE : shapeName(aspect));

export default function LibraryPage() {
  const { me } = useMe();
  if (me?.role !== 'admin') {
    return (
      <main className="page">
        <p className="error" role="alert">העמוד הזה זמין למנהלים בלבד.</p>
      </main>
    );
  }
  return <Library />;
}

function Library() {
  const [tab, setTab] = useState<Tab>('backgrounds');
  const [categories, setCategories] = useState<Category[]>([]);
  const [images, setImages] = useState<ImageAsset[]>([]);
  const [wordings, setWordings] = useState<Wording[]>([]);
  const [places, setPlaces] = useState<Record<string, string[]>>({});
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [node, setNode] = useState('');
  const [shape, setShape] = useState('');
  /** the wordings tab's filter by the wording's shape */
  const [kind, setKind] = useState<ShapeKind | ''>('');
  const [uploading, setUploading] = useState(0);
  /** files chosen for upload, waiting for where they are filed */
  const [pending, setPending] = useState<{ role: 'background' | 'sticker'; files: File[] } | null>(null);
  /** what the tree picker is open for */
  /** the background whose text areas are being drawn */
  const [areasFor, setAreasFor] = useState<ImageAsset | null>(null);
  /** a new template being put together (from this background, or from none yet) */
  const [composing, setComposing] = useState<{ background: ImageAsset | null; places?: string[] } | null>(null);
  // opened from the templates page's "תבנית חדשה": straight into a new template (on the place it was opened in)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get('compose')) setComposing({ background: null, places: q.get('place') ? [q.get('place')!] : undefined });
  }, []);
  const [placing, setPlacing] = useState<{ kind: 'image'; items: ImageAsset[] } | { kind: 'wording'; items: Wording[] } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const { data: tree } = useTreeData();
  const nodes = useMemo<TreeNode[]>(() => tree?.nodes ?? [], [tree]);

  const load = useCallback(async () => {
    const [lib, ws, pl] = await Promise.all([
      api<{ categories: Category[]; images: ImageAsset[] }>('/api/library'),
      api<Wording[]>('/api/wordings'),
      api<Record<string, string[]>>('/api/tree/assets'),
    ]);
    setCategories(lib.categories);
    setImages(lib.images);
    setWordings(ws);
    setPlaces(pl);
    setLoaded(true);
  }, []);
  useEffect(() => {
    load().catch((e) => setError((e as Error).message));
  }, [load]);

  const stageFolder = categories.find((c) => c.name === STAGE_FOLDER)?.id;
  const folderName = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);
  const backgrounds = images.filter((i) => i.role === 'background');
  const stickers = images.filter((i) => i.role === 'sticker');
  // the surfaces round the card in the editor have their own page; decoration belongs to its wording
  const unsorted = images.filter((i) => !i.role && i.categoryId !== stageFolder);

  // the tree, as the filter lists it: every node under its parent, indented
  const treeOptions = useMemo(() => {
    const kids = new Map<string | null, TreeNode[]>();
    for (const n of nodes) {
      if (n.parentId === null && n.level !== 'category') continue;
      kids.set(n.parentId, [...(kids.get(n.parentId) ?? []), n]);
    }
    for (const list of kids.values()) list.sort((a, b) => a.position - b.position);
    const out: { id: string; label: string }[] = [];
    const walk = (parent: string | null, depth: number) => {
      for (const n of kids.get(parent) ?? []) {
        out.push({ id: n.id, label: `${'   '.repeat(depth)}${n.name}${parent === null && n.audience === 'business' ? ' (עסקים)' : ''}` });
        walk(n.id, depth + 1);
      }
    };
    walk(null, 0);
    return out;
  }, [nodes]);
  /** a node and everything under it */
  const under = useMemo(() => {
    if (!node || node === NOWHERE) return null;
    const set = new Set([node]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const n of nodes) if (n.parentId && set.has(n.parentId) && !set.has(n.id)) set.add(n.id), (grew = true);
    }
    return set;
  }, [node, nodes]);
  const onTree = useMemo(() => new Set(nodes.map((n) => n.id)), [nodes]);
  const passes = (ids: string[], aspect: number | undefined) => {
    if (node === NOWHERE && ids.some((p) => onTree.has(p))) return false;
    if (under && !ids.some((p) => under.has(p))) return false;
    if (shape && shapeKey(aspect) !== shape) return false;
    return true;
  };
  const placesOf = (i: ImageAsset) => places[i.id] ?? [];
  /** each wording's shape, from its texts */
  const shapes_ = useMemo(() => new Map<string, WordingShape>(wordings.map((w) => [w.id, shapeOf(w.elements, w.areas)])), [wordings]);

  const shown = {
    backgrounds: backgrounds.filter((i) => passes(placesOf(i), i.aspect)),
    stickers: stickers.filter((i) => passes(placesOf(i), i.aspect)),
    wordings: wordings.filter((w) => passes(w.places, w.aspect) && (!kind || shapes_.get(w.id)?.kind === kind)),
    unsorted: unsorted.filter((i) => passes(placesOf(i), undefined)),
  };
  const counts: Record<Tab, number> = { backgrounds: backgrounds.length, wordings: wordings.length, stickers: stickers.length, unsorted: unsorted.length };
  // the shapes there are in this tab, for its filter
  const shapes = useMemo(() => {
    const list: (number | undefined)[] =
      tab === 'wordings' ? wordings.map((w) => w.aspect) : (tab === 'backgrounds' ? backgrounds : tab === 'stickers' ? stickers : []).map((i) => i.aspect);
    return [...new Set(list.map(shapeKey))].sort();
  }, [tab, wordings, backgrounds, stickers]);

  async function folderFor(role: 'background' | 'sticker'): Promise<string> {
    const had = categories.find((c) => c.name === FOLDER[role]);
    if (had) return had.id;
    const made = await api<Category>('/api/categories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: FOLDER[role], description: role === 'background' ? 'רקעים נקיים, בלי טקסט' : 'מדבקות שקופות שהלקוח מוסיף' }),
    });
    return made.id;
  }

  async function upload(role: 'background' | 'sticker', list: File[], ids: string[]) {
    setError('');
    const errors: string[] = [];
    setUploading((n) => n + list.length);
    try {
      const folder = await folderFor(role);
      for (const file of list) {
        try {
          if (role === 'sticker' && file.type !== 'image/png' && file.type !== 'image/webp') throw new Error('מדבקה צריכה להיות PNG (או WebP) שקוף');
          const { width, height } = await readSize(file);
          const form = new FormData();
          form.append('file', file);
          form.append('width', String(width));
          form.append('height', String(height));
          form.append('role', role);
          form.append('places', JSON.stringify(ids));
          await api(`/api/categories/${folder}/images`, { method: 'POST', body: form });
        } catch (err) {
          errors.push(`${file.name}: ${(err as Error).message}`);
        } finally {
          setUploading((n) => n - 1);
        }
      }
    } catch (err) {
      errors.push((err as Error).message);
      setUploading(0);
    }
    await load();
    if (errors.length) setError(errors.join(' | '));
  }

  const act = async (fn: () => Promise<unknown>) => {
    setError('');
    try {
      await fn();
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  };
  const json = (method: string, body?: unknown): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });

  const renameImage = (img: ImageAsset, name: string) => name.trim() && name !== img.name && act(() => api(`/api/images/${img.id}`, json('PATCH', { name })));
  const setRole = (img: ImageAsset, role: 'background' | 'sticker') => act(() => api(`/api/images/${img.id}`, json('PATCH', { role })));
  const deleteImage = (img: ImageAsset) =>
    confirm(`למחוק את "${img.name}"? כרטיסים שמשתמשים בתמונה יציגו מקום ריק. אי אפשר לבטל.`) && act(() => api(`/api/images/${img.id}`, { method: 'DELETE' }));
  const renameWording = (w: Wording, name: string) => name.trim() && name !== w.name && act(() => api(`/api/wordings/${w.id}`, json('PATCH', { name })));
  const deleteWording = (w: Wording) =>
    confirm(`להוציא את הנוסח "${w.name}" מהספרייה? כרטיסים שכבר נעשו איתו שומרים את הטקסטים שלהם.`) && act(() => api(`/api/wordings/${w.id}`, { method: 'DELETE' }));

  const urlOf = (i: ImageAsset) => `/api/uploads/${i.file}`;
  const files = useMemo(() => new Map(images.map((i) => [i.id, `/api/uploads/${i.file}`])), [images]);

  const imageCard = (img: ImageAsset) => (
    <figure key={img.id} className="thumb lib-item">
      <div className={'img' + (img.role === 'background' ? ' lib-bg' : '')} style={img.role === 'background' && img.aspect ? { aspectRatio: String(img.aspect) } : undefined}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={urlOf(img)} alt={img.name} loading="lazy" />
        {img.role === 'background' &&
          (img.textAreas ?? []).map((a, i) => (
            <span key={i} className="lib-area lib-area-frost" aria-hidden style={{ left: `${a.x * 100}%`, top: `${a.y * 100}%`, width: `${a.w * 100}%`, height: `${a.h * 100}%` }}>
              {a.part && (
                <span className="lib-area-part" style={{ background: areaPart(a.part).color }}>
                  {areaPart(a.part).name}
                </span>
              )}
            </span>
          ))}
      </div>
      <figcaption className="meta">
        <input type="text" defaultValue={img.name} aria-label="שם" maxLength={100} style={{ minHeight: 32, padding: '4px 8px' }} onBlur={(e) => renameImage(img, e.target.value)} />
        <span className="lib-tags">
          {img.role === 'background' && <span className="lib-tag">{img.aspect ? shapeName(img.aspect) : 'כל צורה'}</span>}
          {img.role === 'background' &&
            (img.textAreas?.length ? (
              <span className="lib-tag ok">{img.textAreas.length === 1 ? 'אזור טקסט אחד' : `${img.textAreas.length} אזורי טקסט`}</span>
            ) : (
              <span className="lib-tag warn">בלי אזור טקסט</span>
            ))}
          {typeof img.tone === 'number' && <span className="lib-tag">{img.tone > 0.4 ? 'בהיר' : 'כהה'} מתחת לטקסט</span>}
          {tab === 'unsorted' && <span className="lib-tag">תיקייה: {folderName.get(img.categoryId) ?? '—'}</span>}
          <span className="count">
            {img.width}×{img.height}
          </span>
        </span>
        {img.role === 'background' && (
          <button type="button" className="btn small" onClick={() => setAreasFor(img)}>
            {img.textAreas?.length ? 'עריכת אזורי הטקסט' : 'סימון אזורי טקסט'}
          </button>
        )}
        {img.role === 'background' && (
          <button type="button" className="btn small primary" onClick={() => setComposing({ background: img })}>
            תבנית מהרקע הזה
          </button>
        )}
        {img.role === 'background' && <TextColorsEditor img={img} onSave={(textColors) => act(() => api(`/api/images/${img.id}`, json('PATCH', { textColors })))} />}
        {tree && <PlaceChips nodes={tree.nodes} ids={placesOf(img)} />}
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {tab === 'unsorted' ? (
            <>
              <button className="btn small primary" onClick={() => setRole(img, 'background')}>
                זה רקע
              </button>
              <button className="btn small primary" onClick={() => setRole(img, 'sticker')}>
                זו מדבקה
              </button>
            </>
          ) : (
            <button className="btn small" onClick={() => setPlacing({ kind: 'image', items: [img] })} disabled={!tree}>
              {placesOf(img).length ? 'שינוי שיוך' : 'שיוך לעץ'}
            </button>
          )}
          {tab === 'stickers' && (
            <button className="btn small" onClick={() => setRole(img, 'background')} title="להעביר לרקעים">
              לרקעים
            </button>
          )}
          {tab === 'backgrounds' && !img.textArea && (
            <button className="btn small" onClick={() => setRole(img, 'sticker')} title="להעביר למדבקות">
              למדבקות
            </button>
          )}
          <button className="btn danger small" style={{ marginInlineStart: 'auto' }} onClick={() => deleteImage(img)}>
            מחיקה
          </button>
        </div>
      </figcaption>
    </figure>
  );

  const wordingCard = (w: Wording) => (
    <figure key={w.id} className="thumb lib-item">
      <WordingPage wording={w} files={files} />
      <figcaption className="meta">
        <input type="text" defaultValue={w.name} aria-label="שם הנוסח" maxLength={100} style={{ minHeight: 32, padding: '4px 8px' }} onBlur={(e) => renameWording(w, e.target.value)} />
        <span className="lib-tags">
          <span className="lib-tag">{shapeName(w.aspect)}</span>
          <span className="lib-tag">{w.elements.filter((e) => e.type === 'text').length} טקסטים</span>
          <span className="count">
            {w.page.width_mm}×{w.page.height_mm} מ״מ
          </span>
        </span>
        {shapes_.get(w.id) && <WordingShapeLine shape={shapes_.get(w.id)!} />}
        {tree && <PlaceChips nodes={tree.nodes} ids={w.places} />}
        <div className="row" style={{ gap: 6 }}>
          <button className="btn small" onClick={() => setPlacing({ kind: 'wording', items: [w] })} disabled={!tree}>
            {w.places.length ? 'שינוי שיוך' : 'שיוך לעץ'}
          </button>
          {w.templateId && (
            <Link className="btn small" href={`/editor/${w.templateId}`}>
              התבנית
            </Link>
          )}
          <button className="btn danger small" style={{ marginInlineStart: 'auto' }} onClick={() => deleteWording(w)}>
            מחיקה
          </button>
        </div>
      </figcaption>
    </figure>
  );

  const role: 'background' | 'sticker' | null = tab === 'backgrounds' ? 'background' : tab === 'stickers' ? 'sticker' : null;
  const list = shown[tab];

  return (
    <main className="page">
      <h1>ספרייה</h1>
      <p className="sub">
        החלקים שמהם בנויה תבנית: רקע נקי עם אזור טקסט, נוסח (כל הטקסטים כקבוצה אחת), ומדבקות. כל חלק משויך למקומות בעץ ולצורת דף, והלקוח מחליף רק בין חלקים
        באותה צורה שמשויכים למקום של הכרטיס או מעליו. תבנית שלמה נכנסת רק מייבוא InDesign (בעמוד התבניות).
      </p>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <div className="view-switch" role="tablist" aria-label="חלקי הספרייה">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            aria-pressed={tab === t.id}
            onClick={() => {
              setTab(t.id);
              setShape('');
            }}
          >
            {t.label} <span className="count">{loaded ? counts[t.id] : ''}</span>
          </button>
        ))}
      </div>

      <div className="row lib-bar">
        <label className="lib-filter">
          מקום בעץ
          <select value={node} onChange={(e) => setNode(e.target.value)}>
            <option value="">הכול</option>
            <option value={NOWHERE}>לא משויכים לעץ</option>
            {treeOptions.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        {tab !== 'unsorted' && (
          <label className="lib-filter">
            צורת דף
            <select value={shape} onChange={(e) => setShape(e.target.value)}>
              <option value="">כל הצורות</option>
              {shapes.map((k) => (
                <option key={k} value={k}>
                  {k === ANY_SHAPE ? 'מתאים לכל צורה' : k}
                </option>
              ))}
            </select>
          </label>
        )}
        {tab === 'wordings' && (
          <label className="lib-filter">
            מבנה הנוסח
            <select value={kind} onChange={(e) => setKind(e.target.value as ShapeKind | '')}>
              <option value="">כל המבנים</option>
              <option value="hourglass">ראש וסיום רחבים, גוף צר</option>
              <option value="column">עמודה אחידה</option>
              <option value="wide-head">ראש רחב</option>
              <option value="single">חלק אחד</option>
              <option value="other">אחר</option>
            </select>
          </label>
        )}
        <span className="spacer" />
        <button className="btn" onClick={() => setComposing({ background: null })} disabled={!loaded}>
          תבנית חדשה
        </button>
        {role && (
          <>
            <button className="btn primary" onClick={() => fileInput.current?.click()} disabled={!tree || uploading > 0}>
              {uploading > 0 ? `מעלה ${uploading}…` : role === 'background' ? 'העלאת רקעים' : 'העלאת מדבקות'}
            </button>
            <input
              ref={fileInput}
              type="file"
              accept={role === 'sticker' ? 'image/png,image/webp' : 'image/png,image/jpeg,image/webp'}
              multiple
              hidden
              onChange={(e) => {
                const chosen = Array.from(e.target.files ?? []);
                e.target.value = '';
                if (chosen.length) setPending({ role, files: chosen });
              }}
            />
          </>
        )}
      </div>

      <p className="status" style={{ margin: '0 0 12px' }}>
        {tab === 'backgrounds' &&
          'רקע שהועלה כאן מתאים לצורה של התמונה עצמה, ואין לו אזור טקסט עד שמייבאים אותו בתבנית: בהחלפה לרקע כזה הנוסח נשאר במקומו. רקע עם אזור טקסט בא מייבוא InDesign.'}
        {tab === 'wordings' && 'כל נוסח מוצג על דף ריק, במקום שבו המעצב שם אותו. המסגרת המקווקוות היא אזור הטקסט. נוסח נוצר מייבוא InDesign של תבנית.'}
        {tab === 'stickers' && 'מדבקות הן PNG שקוף: חפצים (נרות, בלונים, כבשה, מטריה…), לא קישוטים. הלקוח מוסיף מהמדבקות שמשויכות למקום של הכרטיס או מעליו.'}
        {tab === 'unsorted' && (
          <>
            תמונות מהתיקיות הישנות, שעוד לא ידוע מה הן. מסמנים כל אחת כרקע או כמדבקה, או מוחקים. את התיקיות עצמן עדיין אפשר לראות ב
            <Link href="/categories" style={{ textDecoration: 'underline' }}>
              עמוד התיקיות הישן
            </Link>
            .
          </>
        )}
      </p>

      {!loaded ? (
        <p className="status">טוען…</p>
      ) : list.length === 0 ? (
        <div className="empty">{counts[tab] === 0 ? 'אין כאן עדיין כלום.' : 'אין כאן כלום שמתאים לסינון.'}</div>
      ) : (
        <div className={'thumb-grid lib-grid' + (tab === 'wordings' || tab === 'backgrounds' ? ' lib-wide' : '')}>
          {tab === 'wordings' ? shown.wordings.map(wordingCard) : (list as ImageAsset[]).map(imageCard)}
        </div>
      )}

      {tree && pending && (
        <PlacePicker
          title={`איפה לשייך ${pending.files.length === 1 ? `את "${pending.files[0].name}"` : `את ${pending.files.length} הקבצים`}`}
          note="חובה לבחור לפחות מקום אחד בעץ: הלקוח רואה רק חלקים שמשויכים למקום של הכרטיס."
          data={tree}
          value={under ? [node] : []}
          onClose={() => setPending(null)}
          onSave={async (ids) => {
            if (!ids?.length) throw new Error('בחרו לפחות מקום אחד בעץ');
            const p = pending;
            setPending(null);
            void upload(p.role, p.files, ids);
          }}
        />
      )}

      {areasFor && (
        <TextAreasEditor
          src={urlOf(areasFor)}
          name={areasFor.name}
          aspect={areasFor.aspect ?? areasFor.width / areasFor.height}
          value={areasFor.textAreas ?? []}
          onClose={() => setAreasFor(null)}
          onSave={async (textAreas) => {
            await api(`/api/images/${areasFor.id}`, json('PATCH', { textAreas }));
            await load();
          }}
        />
      )}

      {composing && (
        <ComposeTemplate images={images} wordings={wordings} tree={tree ?? null} nodes={nodes} assetPlaces={places} background={composing.background} places={composing.places} onClose={() => setComposing(null)} />
      )}

      {tree && placing && (
        <PlacePicker
          title={`איפה מוצע "${placing.items[0].name || 'החלק'}"`}
          data={tree}
          value={placing.kind === 'image' ? placesOf(placing.items[0]) : placing.items[0].places}
          mixedPlaces={placing.kind === 'image' ? !sameIds(placing.items.map(placesOf)) : false}
          onClose={() => setPlacing(null)}
          onSave={async (ids) => {
            if (!ids) return;
            if (placing.kind === 'image') await api('/api/tree/assets', json('PUT', { assetIds: placing.items.map((i) => i.id), topicIds: ids }));
            else for (const w of placing.items) await api(`/api/wordings/${w.id}`, json('PATCH', { places: ids }));
            await load();
          }}
        />
      )}
    </main>
  );
}

type TextColors = NonNullable<ImageAsset['textColors']>;
const PARTS: WordingPart[] = ['header', 'body', 'footer'];

/**
 * A background's text colours, one per part of the wording: a card's texts take them when the background is swapped in
 * (the customer may still change them). Shown as the words on the background itself, so the admin sees they read.
 */
function TextColorsEditor({ img, onSave }: { img: ImageAsset; onSave: (c: TextColors) => void }) {
  const saved = useMemo(() => img.textColors ?? {}, [img.textColors]);
  const [colors, setColors] = useState<TextColors>(saved);
  useEffect(() => setColors(saved), [saved]);
  const dirty = JSON.stringify(colors) !== JSON.stringify(saved);
  const none = !PARTS.some((p) => colors[p]);
  // a part left empty takes the nearest one's colour, as the swap does
  const shown = (p: WordingPart) => colors[p] ?? (p === 'header' ? colors.body ?? colors.footer : p === 'footer' ? colors.body ?? colors.header : colors.header ?? colors.footer);
  const fallback = typeof img.tone === 'number' && img.tone < 0.4 ? LIGHT_TEXT : DARK_TEXT;
  return (
    <div className="text-colors">
      <span className="field-label">צבעי טקסט לרקע הזה</span>
      <div className="text-colors-sample" style={{ backgroundImage: `url(/api/uploads/${img.file})` }}>
        {PARTS.map((p) => (
          <span key={p} className={`tc-${p}`} style={{ color: shown(p) ?? fallback }}>
            {p === 'header' ? 'מזל טוב' : p === 'body' ? 'שורות הברכה עצמה' : 'באהבה, המשפחה'}
          </span>
        ))}
      </div>
      {PARTS.map((p) => (
        <label key={p} className="tc-row">
          <span>{PART_NAMES[p]}</span>
          <input type="color" value={colors[p] ?? shown(p) ?? fallback} onChange={(e) => setColors((c) => ({ ...c, [p]: e.target.value.toUpperCase() }))} aria-label={`צבע ה${PART_NAMES[p]}`} />
          <code>{colors[p] ?? (shown(p) ? 'כמו חלק אחר' : 'לא נקבע')}</code>
          {colors[p] && (
            <button
              type="button"
              className="btn small"
              aria-label={`ניקוי צבע ה${PART_NAMES[p]}`}
              onClick={() =>
                setColors((c) => {
                  const next = { ...c };
                  delete next[p];
                  return next;
                })
              }
            >
              ×
            </button>
          )}
        </label>
      ))}
      {none && <span className="status">לא נקבעו צבעים: הטקסט יהיה כהה או לבן, מה שנקרא על הרקע.</span>}
      {dirty && (
        <div className="row" style={{ gap: 6 }}>
          <button type="button" className="btn small primary" onClick={() => onSave(colors)}>
            שמירת הצבעים
          </button>
          <button type="button" className="btn small" onClick={() => setColors(saved)}>
            ביטול
          </button>
        </div>
      )}
    </div>
  );
}

/** a wording's shape, drawn and in words: how wide each part runs, and how much of the height it takes */
function WordingShapeLine({ shape }: { shape: WordingShape }) {
  return (
    <span className="lib-shape" title={shape.parts.map((p) => `${PART_NAMES[p.part]}: רוחב ${Math.round(p.w * 100)}%, גובה ${Math.round(p.h * 100)}%, ${p.lines} שורות`).join(' · ')}>
      <ShapeGlyph shape={shape} size={30} />
      <span>
        <strong>{shape.label}</strong>
        <span className="status">{shape.parts.map((p) => `${PART_NAMES[p.part]} ${p.lines}`).join(' · ')} שורות</span>
      </span>
    </span>
  );
}
