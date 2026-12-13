import type { WordingShape } from '@/lib/wordingShape';
import { areaPart } from '@/components/TextAreasEditor';

/**
 * A small drawing of a wording's shape: a bar per part (header, body, footer), as wide as the part runs against the
 * widest and as tall as its share of the height, in the parts' colours (as the text-area editor marks them).
 */
export function ShapeGlyph({ shape, size = 48 }: { shape: WordingShape; size?: number }) {
  const inner = size * 1.42 - 12;
  return (
    <span className="shape-glyph" aria-hidden="true" style={{ width: size, height: size * 1.42 }}>
      {shape.parts.map((p) => (
        <span key={p.part} style={{ width: `${Math.max(12, p.w * 100)}%`, height: Math.max(4, p.h * inner), background: areaPart(p.part).color }} />
      ))}
    </span>
  );
}
