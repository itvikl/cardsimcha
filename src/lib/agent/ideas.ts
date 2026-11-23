import { createSdkMcpServer, query, tool, type EffortLevel } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import type { Idea } from '@/lib/ideas';

const MODEL = process.env.AGENT_MODEL || 'claude-sonnet-5-5';
const EFFORT = (process.env.COMPOSE_EFFORT || 'low') as EffortLevel;
const TIMEOUT_MS = 60_000;

const PROMPT = `You suggest advertising campaign ideas in Hebrew for a small Israeli business, to help the owner start.
Call submit_ideas once with exactly six ideas, each a different, concrete reason for this trade's customers to call now.
What makes a good idea:
- A real offer or service of this trade that customers need at this time of year in Israel (season, weather, end of the civil year).
- A holiday only when it is within five weeks AND it gives this trade's customers a real reason to act (a holiday sale, getting ready before guests come). At most two holiday ideas. Never tie a far holiday or a forced symbol (seeds, light, trees) to the business.
- The everyday services that always sell: a first meeting, a check, a repair, a package.
Put the most timely ideas first.
How to write them:
- "sentence" is what the owner types into the box to say what to advertise, short and plain, 4 to 10 words, like these:
  "מבצע חנוכה על התקנת מזגן חדש" / "בדיקת מזגן ומצב החימום לפני החורף" / "פגישת ייעוץ ראשונה בחינם לזוגות צעירים" / "סדנה לבעלי עסקים קטנים על תמחור נכון"
  It names the offer, not marketing copy: no questions, no "אנחנו", no "אני", no verbs about the business in first person.
- Never write a price, a percentage, a number of shekels, a date or any other number. Set "add" only when the sentence is a sale, a discount, a price offer or an event that needs its facts, as a few Hebrew words saying what to add ("כמה הנחה ועד מתי", "מתי ואיפה"). Otherwise leave it out.
- Never promise what the owner didn't say: no "free" unless it is a first meeting or a check, no guarantees, years of experience or awards.
- "title" is 2 to 3 Hebrew words for a button, plain ("מבצע חנוכה", "בדיקה לפני החורף").
- Respectful, direct Hebrew for a religious Israeli audience, no slang and no exaggeration.`;

const ideaSchema = z.object({
  title: z.string().max(30),
  sentence: z.string().max(80),
  add: z.string().max(40).optional(),
});

/** six campaign ideas for a trade at this time of year, from the model */
export async function suggestIdeas(trade: string, season: string): Promise<Idea[]> {
  let ideas: Idea[] | null = null;
  const server = createSdkMcpServer({
    name: 'ideas',
    version: '1.0.0',
    alwaysLoad: true,
    tools: [
      tool('submit_ideas', 'Hand over the six ideas.', { ideas: z.array(ideaSchema).length(6) }, async (a) => {
        ideas = a.ideas;
        return { content: [{ type: 'text' as const, text: 'received' }] };
      }),
    ],
  });
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  try {
    const q = query({
      prompt: `The trade: ${trade}`,
      options: {
        model: MODEL,
        effort: EFFORT,
        systemPrompt: `${PROMPT}\n\n${season}`,
        tools: [],
        mcpServers: { ideas: server },
        allowedTools: ['mcp__ideas__submit_ideas'],
        permissionMode: 'dontAsk',
        settingSources: [],
        strictMcpConfig: true,
        persistSession: false,
        maxTurns: 3,
        abortController: abort,
      },
    });
    for await (const m of q) {
      if (m.type === 'result' && (m.subtype !== 'success' || m.is_error)) throw new Error(m.subtype === 'success' ? m.result : m.errors.join('; ') || m.subtype);
    }
  } finally {
    clearTimeout(timer);
  }
  if (!ideas) throw new Error('no ideas came back');
  // a number that slipped through would end up in an ad the owner never backed: drop such an idea
  return (ideas as Idea[]).filter((i) => !/\d/.test(i.sentence + i.title));
}
