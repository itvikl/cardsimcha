import type { Metadata } from 'next';
import { CampaignStudio } from '@/components/CampaignStudio';

export const metadata: Metadata = {
  title: 'קמפיין בלחיצה · סטודיו עיצוב',
  // the business pilot: reachable from the business door, not offered to search engines yet
  robots: { index: false, follow: false },
};

export default function CampaignPage() {
  return <CampaignStudio />;
}
