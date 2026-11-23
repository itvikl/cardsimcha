/**
 * A plain logo for a business that has none: the first letter of its name on its main colour, with a dot of its
 * second colour, drawn in the site's font. Used on the business door's showcase and on campaign ads, so an owner
 * without a logo never sees the catalogue's placeholder mark on their ads. Browser only.
 */
const made = new Map<string, Promise<string>>();

export function letterLogo(name: string, primary: string, accent: string): Promise<string> {
  const letter = name.trim().charAt(0);
  const key = [letter, primary, accent].join('|');
  if (!made.has(key)) {
    made.set(
      key,
      (async () => {
        await document.fonts.load('800 200px Heebo').catch(() => {});
        const c = document.createElement('canvas');
        c.width = c.height = 400;
        const g = c.getContext('2d')!;
        g.fillStyle = primary;
        g.beginPath();
        g.roundRect(20, 20, 360, 360, 96);
        g.fill();
        g.fillStyle = accent;
        g.beginPath();
        g.arc(300, 100, 34, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#ffffff';
        g.font = '800 220px Heebo, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.direction = 'rtl';
        g.fillText(letter, 200, 214);
        return c.toDataURL('image/png');
      })(),
    );
  }
  return made.get(key)!;
}
