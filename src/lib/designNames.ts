import { formatOfPage } from './adFormats';

/** names an admin works with that a customer shouldn't see: a blank new one, an import's mark */
export const UNFINISHED = /תבנית חדשה|ייבוא/;

/** a design's name for customers: without the import's mark or the paper size it was made in ("· A5", "· סטטוס") */
export const shownName = (name: string) =>
  name.replace(/\s*\(ייבוא\)\s*/g, ' ').replace(/(\s*[·\-]\s*(A\d|רבע עמוד|חצי עמוד|סטטוס|פוסט))+\s*$/, '').trim();

/** what a design is good for, from its page size, in one short line under it ("להדפסה ולוואטסאפ · A5") */
export function formatLine(width_mm: number, height_mm: number) {
  const known = formatOfPage(width_mm, height_mm);
  if (known?.medium === 'print') return `להדפסה ולוואטסאפ · ${known.label}`;
  if (known) return `לוואטסאפ · ${known.label}`;
  const ratio = width_mm / height_mm;
  return ratio < 0.65 || (ratio > 0.9 && ratio < 1.1) ? 'לוואטסאפ' : 'להדפסה ולוואטסאפ';
}
