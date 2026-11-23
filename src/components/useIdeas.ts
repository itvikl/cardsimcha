'use client';

import { useEffect, useState } from 'react';
import { fallbackIdeas, type Idea } from '@/lib/ideas';

const asked = new Map<string, Promise<Idea[]>>();

/** the campaign ideas for a trade: the fixed ones at once, today's from the model when they come */
export function useIdeas(trade: string) {
  const [ideas, setIdeas] = useState<{ trade: string; list: Idea[] }>({ trade, list: fallbackIdeas(trade) });
  useEffect(() => {
    let alive = true;
    if (!asked.has(trade)) {
      const p = fetch(`/api/campaigns/ideas?trade=${encodeURIComponent(trade)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { ideas: Idea[]; fresh: boolean } | null) => {
          if (!d?.fresh) asked.delete(trade);
          return d?.ideas?.length ? d.ideas : fallbackIdeas(trade);
        })
        .catch(() => {
          asked.delete(trade);
          return fallbackIdeas(trade);
        });
      asked.set(trade, p);
    }
    asked.get(trade)!.then((list) => alive && setIdeas({ trade, list }));
    return () => {
      alive = false;
    };
  }, [trade]);
  return ideas.trade === trade ? ideas.list : fallbackIdeas(trade);
}
