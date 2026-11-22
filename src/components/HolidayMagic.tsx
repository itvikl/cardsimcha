'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { categoryHref } from '@/lib/categories';
import { inDays, nextHoliday, type Holiday } from '@/lib/holidays';
import { symbolPicture, symbolPoints } from './holidaySymbols';
import m from './holiday.module.css';

/** sessionStorage: the magic was shown on this visit (then only the bubble comes back), or the bubble was closed */
const PLAYED = 'holiday-magic-played';
const CLOSED = 'holiday-magic-closed';
const store = {
  get: (k: string) => {
    try {
      return sessionStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string) => {
    try {
      sessionStorage.setItem(k, v);
    } catch {
      // private window: it shows again next time
    }
  },
};

/** the moment's timeline, in ms: the dust gathers, holds the shape, then flies into the bubble */
const GATHER = 1500;
const SPREAD = 700;
const HOLD_UNTIL = 3700;
const COLLAPSE = 750;
const COLLAPSE_SPREAD = 350;
/** where the bubble sits: this far from the bottom and the reading side's edge, this big */
const BUBBLE_GAP = 22;
const BUBBLE = 64;

type Stage = 'waiting' | 'magic' | 'bubble' | 'open' | 'gone';

const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeIn = (t: number) => t * t * t;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** a soft round light of this colour, drawn once and stamped for every grain of dust */
function sprite(color: string) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, '#fffaf0');
  g.addColorStop(0.25, color);
  g.addColorStop(0.5, color.replace(/[\d.]+\)$/, '0.3)'));
  g.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'));
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return c;
}

/**
 * The next holiday comes as a little magic on the home page: a few seconds in, the light dims a little, gold dust
 * gathers from all over the screen into the holiday's symbol (a menorah, a crown, a pomegranate), its flames
 * flickering, holds for a moment with the holiday's name, and flies into a bubble at the corner. The bubble opens to
 * the holiday and its cards. Once a visit; after that only the bubble. A tap or a key cuts the moment short; with
 * reduced motion the bubble just appears. Nothing shows when no holiday is within about two months and a half.
 */
export function HolidayMagic({ delay }: { delay?: number } = {}) {
  const [next, setNext] = useState<{ holiday: Holiday; days: number } | null>(null);
  const [stage, setStage] = useState<Stage>('waiting');
  const [caption, setCaption] = useState(false);
  const [veil, setVeil] = useState(false);
  const [icon, setIcon] = useState('');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const skipRef = useRef<() => void>(() => {});

  useEffect(() => {
    if (store.get(CLOSED)) return;
    const found = nextHoliday(new Date());
    if (!found) return;
    setNext(found);
    setIcon(symbolPicture(found.holiday.symbol, 160));
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const played = store.get(PLAYED) === found.holiday.name;
    // `delay` (ms): a page whose own entrance runs longer holds the moment back until it is over
    const timer = setTimeout(() => setStage(still || played ? 'bubble' : 'magic'), delay ?? (played ? 1200 : 2600));
    return () => clearTimeout(timer);
  }, [delay]);

  useEffect(() => {
    if (stage !== 'magic' || !next) return;
    store.set(PLAYED, next.holiday.name);
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = window.innerWidth;
    const H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.scale(dpr, dpr);

    const phone = W < 640;
    const size = Math.min(W * 0.62, H * 0.42, 300);
    const scale = size / 200;
    const cx = W / 2;
    const cy = H * 0.42;
    // the bubble's middle, on the reading side (right, in Hebrew)
    const bx = W - BUBBLE_GAP - BUBBLE / 2;
    const by = H - BUBBLE_GAP - BUBBLE / 2;
    const sprites = { gold: sprite('rgba(240,190,90,1)'), pale: sprite('rgba(255,226,160,1)'), flame: sprite('rgba(255,150,60,1)') };

    const grains = symbolPoints(next.holiday.symbol, phone ? 700 : 1300).map((p) => {
      const sx = Math.random() * W;
      const sy = Math.random() * H;
      // a little off the sampling grid, which would show as rows of dots
      const tx = cx + (p.x - 100 + (Math.random() - 0.5) * 2.4) * scale;
      const ty = cy + (p.y - 100 + (Math.random() - 0.5) * 2.4) * scale;
      const len = Math.hypot(tx - sx, ty - sy) || 1;
      return {
        sx, sy, tx, ty,
        // a sideways swing on the way, across the line it travels
        nx: -(ty - sy) / len, ny: (tx - sx) / len, swing: (Math.random() - 0.5) * 160,
        delay: Math.random() * SPREAD,
        size: (p.flame ? 1.5 : 1) + Math.random() * 0.9,
        phase: Math.random() * Math.PI * 2,
        flame: p.flame,
        sprite: p.flame ? sprites.flame : Math.random() < 0.3 ? sprites.pale : sprites.gold,
        leave: HOLD_UNTIL + Math.random() * COLLAPSE_SPREAD,
        fx: NaN, fy: NaN,
      };
    });
    let end = HOLD_UNTIL + COLLAPSE_SPREAD + COLLAPSE;
    let dimFrom = HOLD_UNTIL;

    const start = performance.now();
    let raf = 0;
    // the page dims and softens while the dust is there (the veil under the canvas), and comes back as it leaves
    const timers = [
      setTimeout(() => setVeil(true), 30),
      setTimeout(() => setCaption(true), GATHER + SPREAD * 0.6),
      setTimeout(() => setCaption(false), HOLD_UNTIL - 150),
      setTimeout(() => setVeil(false), HOLD_UNTIL),
    ];
    skipRef.current = () => {
      const t = performance.now() - start;
      if (t >= dimFrom) return;
      for (const g of grains) g.leave = Math.min(g.leave, t + Math.random() * 200);
      dimFrom = t;
      end = t + 200 + COLLAPSE;
      timers.forEach(clearTimeout);
      setCaption(false);
      setVeil(false);
    };

    const frame = (now: number) => {
      const t = now - start;
      ctx.clearRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'lighter';
      for (const g of grains) {
        const e = easeOut(clamp01((t - g.delay) / GATHER));
        let x = g.sx + (g.tx - g.sx) * e + g.nx * g.swing * Math.sin(e * Math.PI);
        let y = g.sy + (g.ty - g.sy) * e + g.ny * g.swing * Math.sin(e * Math.PI);
        let alpha = clamp01((t - g.delay) / 400) * (0.75 + 0.25 * Math.sin(t * 0.006 + g.phase));
        let s = g.size;
        if (e === 1 && g.flame) {
          // a flame flickers upwards
          y -= Math.abs(Math.sin(t * 0.011 + g.phase)) * 3 * scale;
          x += Math.sin(t * 0.017 + g.phase) * 0.8 * scale;
          alpha *= 0.7 + 0.3 * Math.sin(t * 0.03 + g.phase);
        }
        if (t >= g.leave) {
          if (Number.isNaN(g.fx)) {
            g.fx = x;
            g.fy = y;
          }
          const k = easeIn(clamp01((t - g.leave) / COLLAPSE));
          x = g.fx + (bx - g.fx) * k;
          y = g.fy + (by - g.fy) * k;
          s *= 1 - k * 0.6;
          alpha *= 1 - k * 0.5;
        }
        ctx.globalAlpha = alpha;
        // a small glow round a bright core: larger, the grains blur the symbol's thin arms into one light
        const r = s * 2.4;
        ctx.drawImage(g.sprite, x - r, y - r, r * 2, r * 2);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      if (t < end) raf = requestAnimationFrame(frame);
      else setStage('bubble');
    };
    raf = requestAnimationFrame(frame);

    const skip = () => skipRef.current();
    const keys = (e: KeyboardEvent) => e.key !== 'Tab' && skip();
    window.addEventListener('pointerdown', skip, true);
    window.addEventListener('wheel', skip, { passive: true });
    window.addEventListener('touchmove', skip, { passive: true });
    window.addEventListener('keydown', keys);
    return () => {
      cancelAnimationFrame(raf);
      timers.forEach(clearTimeout);
      window.removeEventListener('pointerdown', skip, true);
      window.removeEventListener('wheel', skip);
      window.removeEventListener('touchmove', skip);
      window.removeEventListener('keydown', keys);
    };
  }, [stage, next]);

  useEffect(() => {
    if (stage !== 'open') return;
    const close = (e: KeyboardEvent) => e.key === 'Escape' && setStage('bubble');
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [stage]);

  if (!next || stage === 'waiting' || stage === 'gone') return null;
  const { holiday, days } = next;
  const when = inDays(days);

  return createPortal(
    <>
      {stage === 'magic' && (
        <div className={m.stage} aria-hidden="true">
          <div className={m.veil} data-on={veil} />
          <canvas ref={canvasRef} className={m.canvas} />
          <div className={m.caption} data-on={caption}>
            <strong>{holiday.name}</strong>
            <span>{days === 0 ? 'חג שמח!' : `${when} · ${holiday.date}`}</span>
          </div>
        </div>
      )}
      {(stage === 'bubble' || stage === 'open') && (
        <div className={m.dock}>
          {stage === 'open' && (
            <div className={m.panel} role="dialog" aria-label={`${holiday.name} ${when}`}>
              <button
                type="button"
                className={m.close}
                aria-label="סגירה"
                onClick={() => {
                  store.set(CLOSED, '1');
                  setStage('gone');
                }}
              >
                ×
              </button>
              <img src={icon} alt="" className={m.panelIcon} />
              <span className={m.eyebrow}>מתקרב בלוח השנה</span>
              <h3 className={m.title}>{holiday.name}</h3>
              <p className={m.when}>{days === 0 ? `היום, ${holiday.date}` : `${when} · ${holiday.date}`}</p>
              <p className={m.tip}>{holiday.tip}</p>
              <Link href={categoryHref(holiday.topic)} className={m.go}>
                לעיצובים לחג ←
              </Link>
            </div>
          )}
          <button
            type="button"
            className={m.bubble}
            aria-expanded={stage === 'open'}
            aria-label={`${holiday.name} ${when}`}
            onClick={() => setStage(stage === 'open' ? 'bubble' : 'open')}
          >
            <img src={icon} alt="" />
            {stage === 'bubble' && <span className={m.dot} />}
          </button>
        </div>
      )}
    </>,
    document.body,
  );
}
