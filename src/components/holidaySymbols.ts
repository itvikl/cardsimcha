import type { Symbol } from '@/lib/holidays';

/**
 * Each holiday's symbol drawn in a 200 × 200 box, filled in whatever fill the context has. `part` 'flame' draws only
 * its flames (they flicker when the gold dust holds the shape); 'body' all the rest.
 */
type Draw = (c: CanvasRenderingContext2D, part: 'body' | 'flame') => void;

const flame = (c: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number) => {
  c.beginPath();
  c.moveTo(x, y - ry);
  c.bezierCurveTo(x + rx * 1.1, y - ry * 0.2, x + rx, y + ry * 0.75, x, y + ry * 0.8);
  c.bezierCurveTo(x - rx, y + ry * 0.75, x - rx * 1.1, y - ry * 0.2, x, y - ry);
  c.fill();
};

const roundRect = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
};

const SYMBOLS: Record<Symbol, Draw> = {
  menorah(c, part) {
    // eight lights on four arms and the shamash above them in the middle
    const holders = [32, 49, 66, 83, 117, 134, 151, 168];
    if (part === 'flame') {
      for (const x of holders) flame(c, x, 62, 5, 9);
      flame(c, 100, 46, 5.5, 10);
      return;
    }
    c.lineWidth = 6;
    c.lineCap = 'round';
    for (let i = 1; i <= 4; i++) {
      c.beginPath();
      c.arc(100, 96, i * 17, 0, Math.PI);
      c.stroke();
    }
    roundRect(c, 96, 60, 8, 124, 3);
    c.beginPath();
    c.moveTo(62, 192);
    c.lineTo(138, 192);
    c.lineTo(122, 178);
    c.lineTo(78, 178);
    c.fill();
    for (const x of holders) roundRect(c, x - 4, 74, 8, 22, 2);
    roundRect(c, 96, 58, 8, 22, 2);
  },
  pomegranate(c, part) {
    if (part === 'flame') return;
    c.beginPath();
    c.arc(100, 120, 60, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.moveTo(76, 66);
    c.lineTo(80, 40);
    c.lineTo(90, 54);
    c.lineTo(100, 32);
    c.lineTo(110, 54);
    c.lineTo(120, 40);
    c.lineTo(124, 66);
    c.fill();
    c.save();
    c.translate(140, 48);
    c.rotate(-0.6);
    c.beginPath();
    c.ellipse(0, 0, 22, 9, 0, 0, Math.PI * 2);
    c.fill();
    c.restore();
  },
  sukkah(c, part) {
    if (part === 'flame') {
      // a lantern hanging inside
      flame(c, 100, 122, 6, 10);
      return;
    }
    c.lineWidth = 7;
    c.strokeRect(46, 86, 108, 96);
    c.lineWidth = 10;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(34, 82);
    c.lineTo(166, 82);
    c.stroke();
    // the branches of the roof
    for (let i = 0; i < 9; i++) {
      c.save();
      c.translate(40 + i * 15, 72);
      c.rotate((i % 2 ? 1 : -1) * 0.5);
      c.beginPath();
      c.ellipse(0, 0, 14, 6, 0, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(100, 88);
    c.lineTo(100, 106);
    c.stroke();
    roundRect(c, 90, 106, 20, 30, 4);
  },
  tree(c, part) {
    if (part === 'flame') return;
    c.beginPath();
    c.moveTo(90, 192);
    c.lineTo(110, 192);
    c.lineTo(105, 118);
    c.lineTo(95, 118);
    c.fill();
    for (const [x, y, r] of [[100, 78, 42], [66, 100, 30], [134, 100, 30], [80, 56, 28], [122, 58, 28], [100, 112, 26]]) {
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
    }
  },
  crown(c, part) {
    if (part === 'flame') {
      // its jewels sparkle
      for (const [x, y] of [[40, 62], [100, 40], [160, 62]]) {
        c.beginPath();
        c.arc(x, y, 9, 0, Math.PI * 2);
        c.fill();
      }
      return;
    }
    c.beginPath();
    c.moveTo(40, 168);
    c.lineTo(40, 74);
    c.lineTo(70, 116);
    c.lineTo(100, 52);
    c.lineTo(130, 116);
    c.lineTo(160, 74);
    c.lineTo(160, 168);
    c.fill();
    roundRect(c, 34, 160, 132, 18, 4);
  },
  cup(c, part) {
    if (part === 'flame') return;
    c.beginPath();
    c.moveTo(52, 36);
    c.lineTo(148, 36);
    c.quadraticCurveTo(150, 122, 100, 128);
    c.quadraticCurveTo(50, 122, 52, 36);
    c.fill();
    roundRect(c, 94, 124, 12, 46, 3);
    c.beginPath();
    c.ellipse(100, 176, 40, 10, 0, 0, Math.PI * 2);
    c.fill();
  },
  bonfire(c, part) {
    if (part === 'flame') {
      c.beginPath();
      c.moveTo(100, 22);
      c.bezierCurveTo(132, 66, 154, 96, 136, 134);
      c.quadraticCurveTo(100, 160, 64, 134);
      c.bezierCurveTo(46, 96, 72, 68, 100, 22);
      c.fill();
      return;
    }
    c.lineWidth = 15;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(46, 182);
    c.lineTo(154, 150);
    c.moveTo(46, 150);
    c.lineTo(154, 182);
    c.stroke();
  },
  tablets(c, part) {
    if (part === 'flame') return;
    for (const x of [44, 103]) {
      c.beginPath();
      c.moveTo(x, 178);
      c.lineTo(x, 80);
      c.arc(x + 26.5, 80, 26.5, Math.PI, 0);
      c.lineTo(x + 53, 178);
      c.closePath();
      c.fill();
    }
    // the lines of writing, cut out of them
    c.save();
    c.globalCompositeOperation = 'destination-out';
    for (const x of [54, 113]) for (let y = 92; y <= 162; y += 14) c.fillRect(x, y, 33, 4);
    c.restore();
  },
};

/** points sampled inside the symbol's body and its flames, in the 200 box, at most `count` in all */
export function symbolPoints(symbol: Symbol, count: number): { x: number; y: number; flame: boolean }[] {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 200;
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  const take = (part: 'body' | 'flame') => {
    c.clearRect(0, 0, 200, 200);
    c.fillStyle = c.strokeStyle = '#fff';
    SYMBOLS[symbol](c, part);
    const { data } = c.getImageData(0, 0, 200, 200);
    const out: { x: number; y: number }[] = [];
    for (let y = 0; y < 200; y += 2) for (let x = 0; x < 200; x += 2) if (data[(y * 200 + x) * 4 + 3] > 128) out.push({ x, y });
    return out;
  };
  const body = take('body');
  const flames = take('flame');
  const all = [...body.map((p) => ({ ...p, flame: false })), ...flames.map((p) => ({ ...p, flame: true }))];
  // an even spread of them: shuffled, then the first `count`
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [all[i], all[j]] = [all[j], all[i]];
  }
  return all.slice(0, count);
}

/** the symbol in gold, as a picture `size` pixels square (the bubble's icon) */
export function symbolPicture(symbol: Symbol, size: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d')!;
  c.scale(size / 200, size / 200);
  const gold = c.createLinearGradient(0, 0, 200, 200);
  gold.addColorStop(0, '#fff1c4');
  gold.addColorStop(0.5, '#f0c35a');
  gold.addColorStop(1, '#c38a2c');
  c.fillStyle = c.strokeStyle = gold;
  SYMBOLS[symbol](c, 'body');
  c.fillStyle = '#ffd98a';
  SYMBOLS[symbol](c, 'flame');
  return canvas.toDataURL();
}
