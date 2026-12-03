'use client';

import { useEffect, useState } from 'react';
import type { CanvasDoc, CanvasElement } from '@/lib/types';
import type { Box } from '@/lib/wordingFit';
import { renderDoc } from '@/lib/renderDoc';

/** what drawing a wording needs: its page, the box its texts were set in, and its elements in place */
export type WordingLook = { name: string; page: { width_mm: number; height_mm: number }; area: Box; elements: CanvasElement[] };

/**
 * A wording (נוסח) drawn on a blank page of its own size, with its text area marked: on the admin's library page and
 * in the customer's wording panel. `files` maps an asset id to the address of its picture (the wording's decoration).
 */
export function WordingPage({ wording: w, files, className = 'img lib-page', crop }: { wording: WordingLook; files: Map<string, string>; className?: string; crop?: boolean }) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    const doc: CanvasDoc = {
      schema_version: 2,
      page: w.page,
      layers: {
        background: { fill: { type: 'solid', color: '#FFFFFF' }, locks: { content: true, transform: true, delete: true, style: true } },
        content: w.elements,
        overlay: [],
      },
    };
    queue(() => renderDoc(doc, { files, width: 480, type: 'image/png' }))
      .then((url) => live && setSrc(url))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [w, files]);
  const a = w.area;
  // cropped: only the text area (with a little room), large enough to read in a narrow panel
  const pad = crop ? Math.min(a.w_mm, a.h_mm) * 0.08 : 0;
  const box = crop
    ? { x: Math.max(0, a.x_mm - pad), y: Math.max(0, a.y_mm - pad), w: Math.min(w.page.width_mm, a.w_mm + 2 * pad), h: Math.min(w.page.height_mm, a.h_mm + 2 * pad) }
    : { x: 0, y: 0, w: w.page.width_mm, h: w.page.height_mm };
  const pct = (v: number, of: number) => `${(v / of) * 100}%`;
  return (
    <div className={className} style={{ aspectRatio: `${box.w} / ${box.h}`, position: 'relative', overflow: 'hidden' }}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={w.name}
          style={{ position: 'absolute', left: pct(-box.x, box.w), top: pct(-box.y, box.h), width: pct(w.page.width_mm, box.w), height: pct(w.page.height_mm, box.h), maxWidth: 'none', maxHeight: 'none' }}
        />
      ) : (
        <span className="status">{failed ? 'לא הצלחנו לצייר' : 'מצייר…'}</span>
      )}
      {!crop && (
        <span
          className="lib-area"
          aria-hidden
          style={{ left: pct(a.x_mm, w.page.width_mm), top: pct(a.y_mm, w.page.height_mm), width: pct(a.w_mm, w.page.width_mm), height: pct(a.h_mm, w.page.height_mm) }}
        />
      )}
    </div>
  );
}

/** wordings are drawn one at a time, so a long list doesn't load every font and picture at once */
let tail: Promise<unknown> = Promise.resolve();
function queue<T>(job: () => Promise<T>): Promise<T> {
  const run = tail.then(job, job);
  tail = run.catch(() => {});
  return run;
}
