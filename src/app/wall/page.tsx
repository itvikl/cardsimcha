import type { Metadata } from 'next';
import { WallStage } from '@/components/CatalogWall';

export const metadata: Metadata = {
  title: 'קיר הקטלוג · סטודיו עיצוב',
  // a prototype: reachable by its address only, until it's chosen for the home page
  robots: { index: false, follow: false },
};

/** the home page as it is, with the catalogue wall behind it in place of the bokeh, and fonts to compare */
export default function WallPage() {
  return (
    <>
      {/* the fonts on trial; only this page loads them */}
      <link
        rel="stylesheet"
        precedence="default"
        href="https://fonts.googleapis.com/css2?family=Bellefair&family=Noto+Serif+Hebrew:wght@300;500;700&family=Bona+Nova:wght@400;700&display=swap"
      />
      <WallStage />
    </>
  );
}
