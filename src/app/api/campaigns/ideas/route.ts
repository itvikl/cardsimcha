import { NextResponse } from 'next/server';
import { suggestIdeas } from '@/lib/agent/ideas';
import { CAMPAIGN_TRADES } from '@/lib/campaign';
import { AGENT_ENABLED } from '@/lib/config';
import { inDays, nextHolidays } from '@/lib/holidays';
import { fallbackIdeas, type Idea } from '@/lib/ideas';

export const dynamic = 'force-dynamic';

/**
 * Campaign ideas for a trade: GET ?trade=… → { ideas, fresh }.
 * The model is asked once a day per trade and the answer is kept for everyone, so the door can show ideas to every
 * visitor without a call each; until it answers (or if it fails) the fixed ideas are sent, with fresh: false.
 */
const kept = new Map<string, Idea[]>();
const asking = new Map<string, Promise<Idea[]>>();

/** today in Israel, and what is coming: what the model plans the ideas round */
function seasonNow() {
  const now = new Date();
  const day = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  const month = now.toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem', month: 'long' });
  const coming = nextHolidays(now, 3, 120).map(({ holiday, days }) => `${holiday.name} (${holiday.date}), ${inDays(days)}`);
  return { day, text: `Today is ${day} (${month}).\nThe coming holidays:\n${coming.join('\n') || 'none in the next four months'}` };
}

export async function GET(req: Request) {
  const trade = new URL(req.url).searchParams.get('trade') ?? '';
  if (!CAMPAIGN_TRADES.includes(trade)) return NextResponse.json({ error: 'לתחום הזה עוד אין קמפיינים' }, { status: 400 });
  // no model on this server: the fixed ideas, without trying (and waiting) every time
  if (!AGENT_ENABLED) return NextResponse.json({ ideas: fallbackIdeas(trade), fresh: false });
  const season = seasonNow();
  const key = `${trade}|${season.day}|2`;
  const have = kept.get(key);
  if (have) return NextResponse.json({ ideas: have, fresh: true });

  if (!asking.has(key)) {
    const p = suggestIdeas(trade, season.text)
      .then((ideas) => {
        if (ideas.length >= 3) kept.set(key, ideas);
        return ideas;
      })
      .catch((e) => {
        console.error('campaign ideas failed', e);
        return [] as Idea[];
      })
      .finally(() => asking.delete(key));
    asking.set(key, p);
  }
  const ideas = await asking.get(key)!;
  return ideas.length >= 3 ? NextResponse.json({ ideas, fresh: true }) : NextResponse.json({ ideas: fallbackIdeas(trade), fresh: false });
}
