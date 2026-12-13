'use client';

import { useEffect, useRef, useState } from 'react';
import type { Frac } from '@/lib/wordingFit';
import type { WordingPart } from '@/lib/types';

/** an area's part, as the editor names and colours it (none: all of the wording) */
export const AREA_PARTS: { id: WordingPart | null; name: string; color: string }[] = [
  { id: 'header', name: 'כותרת', color: '#9C6B2F' },
  { id: 'body', name: 'גוף', color: '#2F5D8A' },
  { id: 'footer', name: 'סיום', color: '#6B4E8A' },
  { id: null, name: 'כל הנוסח', color: '#4A4036' },
];
export const areaPart = (part: WordingPart | undefined) => AREA_PARTS.find((p) => p.id === (part ?? null))!;

/**
 * Drawing a background's text areas: where a wording moved onto it goes. The background is shown large with its areas
 * over it (frosted, as the texts will sit there); dragging on the picture draws a new area, dragging an area moves it,
 * its corner resizes it, and its × removes it. A wording set in several places (a title on top, the rest below) wants an
 * area for each; areas are matched to the card's top to bottom. Saved as shares of the picture, so they fit any page of
 * its shape.
 */
export function TextAreasEditor({ src, name, aspect, value, onSave, onClose }: { src: string; name: string; aspect: number; value: Frac[]; onSave: (areas: Frac[]) => Promise<void> | void; onClose: () => void }) {
  const [boxes, setBoxes] = useState<Frac[]>(value);
  /** the area whose part is being chosen */
  const [selected, setSelected] = useState<number | null>(value.length ? 0 : null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ i: number; mode: 'move' | 'resize' | 'draw'; x: number; y: number; start: Frac } | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const r4 = (v: number) => Math.round(v * 10000) / 10000;
  /** where the pointer is on the picture, as shares of it */
  const at = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: clamp((e.clientX - r.left) / r.width, 0, 1), y: clamp((e.clientY - r.top) / r.height, 0, 1) };
  };

  const start = (e: React.PointerEvent, i: number, mode: 'move' | 'resize' | 'draw') => {
    e.preventDefault();
    e.stopPropagation();
    ref.current?.setPointerCapture(e.pointerId);
    const p = at(e);
    if (mode === 'draw') {
      const box = { x: p.x, y: p.y, w: 0, h: 0 };
      setBoxes((b) => [...b, box]);
      setSelected(boxes.length);
      drag.current = { i: boxes.length, mode, x: p.x, y: p.y, start: box };
    } else {
      setSelected(i);
      drag.current = { i, mode, x: p.x, y: p.y, start: boxes[i] };
    }
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = at(e);
    const s = d.start;
    let next: Frac;
    if (d.mode === 'move') next = { ...s, x: clamp(s.x + p.x - d.x, 0, 1 - s.w), y: clamp(s.y + p.y - d.y, 0, 1 - s.h) };
    else if (d.mode === 'resize') next = { ...s, w: clamp(s.w + p.x - d.x, 0.03, 1 - s.x), h: clamp(s.h + p.y - d.y, 0.03, 1 - s.y) };
    else next = { x: Math.min(d.x, p.x), y: Math.min(d.y, p.y), w: Math.abs(p.x - d.x), h: Math.abs(p.y - d.y) };
    setBoxes((b) => b.map((x, i) => (i === d.i ? next : x)));
  };
  const end = () => {
    const d = drag.current;
    drag.current = null;
    // a click on the picture without a drag draws nothing
    if (d?.mode === 'draw') {
      const kept = boxes.filter((x, i) => i !== d.i || (x.w > 0.03 && x.h > 0.03));
      if (kept.length < boxes.length) setSelected(null);
      setBoxes(kept);
    }
  };

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      await onSave(boxes.map((b) => ({ x: r4(b.x), y: r4(b.y), w: r4(b.w), h: r4(b.h), ...(b.part && { part: b.part }) })));
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  };

  const pct = (v: number) => `${v * 100}%`;
  return (
    <div className="ta-dialog" role="dialog" aria-modal="true" aria-label={`אזורי טקסט: ${name}`} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="ta-panel">
        <header className="ta-head">
          <h2>אזורי טקסט · {name}</h2>
          <p>
            גוררים על התמונה כדי לסמן אזור שבו יכול לשבת טקסט. גוררים אזור כדי להזיז אותו, ואת הפינה שלו כדי לשנות גודל. נוסח שיושב בכמה מקומות (כותרת למעלה
            והשאר למטה) צריך אזור לכל מקום: בהחלפת רקע האזורים מתאימים זה לזה מלמעלה למטה. לחיצה על אזור בוחרת אותו, ומתחת לתמונה קובעים
            לאיזה חלק בנוסח הוא: כותרת, גוף, סיום, או כל הנוסח.
          </p>
        </header>
        <div className="ta-stage">
          <div ref={ref} className="ta-picture" style={{ aspectRatio: String(aspect) }} onPointerDown={(e) => start(e, -1, 'draw')} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt="" draggable={false} />
            {boxes.map((b, i) => (
              <div
                key={i}
                className={'ta-box' + (selected === i ? ' on' : '')}
                style={{ left: pct(b.x), top: pct(b.y), width: pct(b.w), height: pct(b.h), ['--part' as string]: areaPart(b.part).color }}
                onPointerDown={(e) => start(e, i, 'move')}
              >
                <span className="ta-num">{i + 1}</span>
                <span className="ta-part">{areaPart(b.part).name}</span>
                <button
                  type="button"
                  className="ta-remove"
                  aria-label={`הסרת אזור ${i + 1}`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => {
                    setBoxes((list) => list.filter((_, j) => j !== i));
                    setSelected(null);
                  }}
                >
                  ×
                </button>
                <span className="ta-resize" aria-hidden onPointerDown={(e) => start(e, i, 'resize')} />
              </div>
            ))}
          </div>
        </div>
        {selected !== null && boxes[selected] && (
          <div className="row ta-parts" role="group" aria-label={`התפקיד של אזור ${selected + 1}`}>
            <span className="ta-parts-label">אזור {selected + 1} הוא:</span>
            {AREA_PARTS.map((p) => {
              const on = (boxes[selected].part ?? null) === p.id;
              return (
                <button
                  key={p.name}
                  type="button"
                  className={'btn small' + (on ? ' primary' : '')}
                  aria-pressed={on}
                  style={on ? { background: p.color, borderColor: p.color } : undefined}
                  onClick={() =>
                    setBoxes((list) =>
                      list.map((b, j) => {
                        if (j !== selected) return b;
                        const { part: _old, ...rest } = b;
                        return p.id ? { ...rest, part: p.id } : rest;
                      }),
                    )
                  }
                >
                  {p.name}
                </button>
              );
            })}
          </div>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <footer className="row ta-foot">
          <span className="status">{boxes.length === 0 ? 'אין אזורים: בהחלפה לרקע הזה הנוסח נשאר במקומו.' : boxes.length === 1 ? 'אזור אחד' : `${boxes.length} אזורים`}</span>
          <span className="spacer" />
          <button type="button" className="btn small" onClick={() => {
              setSelected(boxes.length);
              setBoxes((b) => [...b, { x: 0.2, y: 0.3, w: 0.6, h: 0.3 }]);
            }}>
            הוספת אזור
          </button>
          <button type="button" className="btn small" onClick={onClose}>
            ביטול
          </button>
          <button type="button" className="btn small primary" onClick={save} disabled={saving}>
            {saving ? 'שומר…' : 'שמירה'}
          </button>
        </footer>
      </div>
    </div>
  );
}
