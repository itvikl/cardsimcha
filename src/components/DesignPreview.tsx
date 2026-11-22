'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import s from './festive.module.css';

export type PreviewItem = { id: string; name: string; info: string; image: string | null; width_mm: number; height_mm: number };

/**
 * A design shown large over its list, on a dimmed page: its name, what it's good for, the way in, and arrows to the
 * one before and after. Escape, the ✕ or a click outside closes it; the arrow keys step (in Hebrew the next is on the
 * left). While it is open the page under it doesn't scroll, and on closing the focus goes back where it was.
 */
export function DesignPreview({
  items,
  index,
  kind,
  onIndex,
  onClose,
}: {
  items: PreviewItem[];
  index: number;
  kind: string;
  onIndex: (i: number) => void;
  onClose: () => void;
}) {
  const t = items[index];
  const startRef = useRef<HTMLAnchorElement>(null);
  const last = items.length - 1;

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const html = document.documentElement;
    const overflow = html.style.overflow;
    html.style.overflow = 'hidden';
    startRef.current?.focus();
    return () => {
      html.style.overflow = overflow;
      before?.focus();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft' && index < last) onIndex(index + 1);
      else if (e.key === 'ArrowRight' && index > 0) onIndex(index - 1);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, last, onIndex, onClose]);

  return (
    <div className={s.preview} role="dialog" aria-modal="true" aria-label={`${t.name}, תצוגה מקדימה`} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <button type="button" className={s.previewClose} aria-label="סגירה" onClick={onClose}>
        ✕
      </button>
      <div className={s.previewBody} key={t.id}>
        <div className={s.previewFace} style={{ aspectRatio: `${t.width_mm} / ${t.height_mm}` }}>
          {t.image && <img src={t.image} alt={t.name} />}
        </div>
        <div className={s.previewInfo}>
          <span className={s.eyebrow}>{kind}</span>
          <h2 className={s.previewName}>{t.name}</h2>
          <p className={s.previewMeta}>{t.info}</p>
          <Link ref={startRef} className={`${s.btn} ${s.dark}`} href={`/t/${t.id}`}>
            להתחיל לעצב ←
          </Link>
          {items.length > 1 && (
            <span className={s.previewCount}>
              {index + 1} מתוך {items.length}
            </span>
          )}
        </div>
      </div>
      {items.length > 1 && (
        <>
          <button type="button" className={`${s.navBtn} ${s.previewPrev}`} aria-label="הקודם" disabled={index === 0} onClick={() => onIndex(index - 1)}>
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 6l6 6-6 6" />
            </svg>
          </button>
          <button type="button" className={`${s.navBtn} ${s.previewNext}`} aria-label="הבא" disabled={index === last} onClick={() => onIndex(index + 1)}>
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M15 6l-6 6 6 6" />
            </svg>
          </button>
        </>
      )}
    </div>
  );
}
