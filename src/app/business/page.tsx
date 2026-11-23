import type { Metadata } from 'next';
import { BusinessPro } from '@/components/BusinessPro';

export const metadata: Metadata = { title: 'סטודיו עיצוב לעסקים', description: 'קמפיין מוכן לעסק שלכם ממשפט אחד: מודעות עם הלוגו, הצבעים והטלפון שלכם, בכל הגדלים' };

/** the business door of the home page; `/` is the private-celebrations door */
export default function BusinessPage() {
  return <BusinessPro />;
}
