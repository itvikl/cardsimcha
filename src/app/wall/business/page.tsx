import type { Metadata } from 'next';
import { BusinessPro } from '@/components/BusinessPro';

export const metadata: Metadata = {
  title: 'מודעות לעסקים · סטודיו עיצוב',
  // a trial of the business door: reachable by its address (and from /wall's door switch) only
  robots: { index: false, follow: false },
};

/** the business door as it might become, beside /wall's trial of the private one; /business is untouched */
export default function WallBusinessPage() {
  return <BusinessPro />;
}
