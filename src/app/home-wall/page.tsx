'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import type { ImageAsset } from '@/lib/types';
import { useMe } from '@/components/Auth';
import h from './home-wall.module.css';

type Template = { id: string; kind: 'template' | 'design' | 'wording'; status: 'draft' | 'published'; name: string; thumbnail: string | null; featured: boolean };

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'שגיאה לא צפויה');
  return data as T;
}

export default function HomeWallPage() {
  const { me } = useMe();
  if (me?.role !== 'admin') {
    return (
      <main className="page">
        <p className="error" role="alert">העמוד הזה זמין למנהלים בלבד.</p>
      </main>
    );
  }
  return <HomeWallPicker />;
}

/** Choosing what shows on the wall behind the home page's ring, from every template and every background. */
function HomeWallPicker() {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [images, setImages] = useState<ImageAsset[]>([]);
  const [tab, setTab] = useState<'templates' | 'images'>('templates');
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    const [list, lib] = await Promise.all([api<Template[]>('/api/projects'), api<{ images: ImageAsset[] }>('/api/library')]);
    setTemplates(list.filter((t) => t.kind === 'template' && t.thumbnail));
    setImages(lib.images);
    setLoaded(true);
  }, []);
  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [load]);

  async function toggleTemplate(t: Template) {
    setError('');
    setTemplates((l) => l.map((x) => (x.id === t.id ? { ...x, featured: !t.featured } : x)));
    try {
      await api(`/api/projects/${t.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ featured: !t.featured }) });
    } catch (e) {
      setError((e as Error).message);
      load().catch(() => {});
    }
  }
  async function toggleImage(i: ImageAsset) {
    setError('');
    setImages((l) => l.map((x) => (x.id === i.id ? { ...x, homeWall: !i.homeWall } : x)));
    try {
      await api(`/api/images/${i.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ homeWall: !i.homeWall }) });
    } catch (e) {
      setError((e as Error).message);
      load().catch(() => {});
    }
  }

  const q = query.trim();
  const shownTemplates = useMemo(() => templates.filter((t) => !q || t.name.includes(q)), [templates, q]);
  const shownImages = useMemo(() => images.filter((i) => !q || i.name.includes(q)), [images, q]);
  const pickedTemplates = templates.filter((t) => t.featured).length;
  const pickedImages = images.filter((i) => i.homeWall).length;

  return (
    <main className="page">
      <div className={h.head}>
        <div>
          <h1>קיר הבית</h1>
          <p className="sub">
            בוחרים מכל התבניות ומכל הרקעים מה יופיע בקיר שמאחורי הטבעת. לחיצה על פריט מוסיפה אותו או מורידה אותו. כל עוד לא סומן כלום, הקיר מציג את כל התבניות המוכנות.
          </p>
        </div>
        <Link className="btn small" href="/" target="_blank">
          לצפייה בדף הבית
        </Link>
      </div>

      {error && <p className="error" role="alert">{error}</p>}

      <div className={h.tools}>
        <div className={h.tabs} role="group" aria-label="מה לבחור">
          <button type="button" aria-pressed={tab === 'templates'} onClick={() => setTab('templates')}>
            תבניות ({pickedTemplates} מסומנות)
          </button>
          <button type="button" aria-pressed={tab === 'images'} onClick={() => setTab('images')}>
            רקעים ({pickedImages} מסומנים)
          </button>
        </div>
        <input className={h.search} type="search" placeholder="חיפוש לפי שם" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="חיפוש" />
      </div>

      {!loaded ? (
        <p className="status">טוען…</p>
      ) : tab === 'templates' ? (
        shownTemplates.length === 0 ? (
          <p className={h.empty}>אין תבניות להצגה.</p>
        ) : (
          <div className={h.grid}>
            {shownTemplates.map((t) => (
              <button key={t.id} type="button" className={h.tile} aria-pressed={t.featured} onClick={() => toggleTemplate(t)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img className={h.pic} src={t.thumbnail!} alt="" loading="lazy" />
                <span className={h.name}>{t.name}</span>
                <span className={h.star} aria-hidden="true">{t.featured ? '★' : '☆'}</span>
                <span className="status">{t.status === 'published' ? 'פורסמה' : 'טיוטה: לא תוצג בקיר עד שתפורסם'}</span>
              </button>
            ))}
          </div>
        )
      ) : shownImages.length === 0 ? (
        <p className={h.empty}>אין רקעים להצגה.</p>
      ) : (
        <div className={h.grid}>
          {shownImages.map((i) => (
            <button key={i.id} type="button" className={h.tile} aria-pressed={!!i.homeWall} onClick={() => toggleImage(i)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className={h.pic} src={`/api/uploads/${i.file}`} alt="" loading="lazy" />
              <span className={h.name}>{i.name}</span>
              <span className={h.star} aria-hidden="true">{i.homeWall ? '★' : '☆'}</span>
            </button>
          ))}
        </div>
      )}
    </main>
  );
}
