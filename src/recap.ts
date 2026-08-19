import { readFile } from 'node:fs/promises';
import path from 'node:path';
import OpenAI from 'openai';

type MemorableMoment = {
  context?: string | null;
  description: string;
  is_quote?: boolean | null;
  speaker?: string | null;
  type?: string | null;
};

export function selectMemorableMoment(results: Record<string, unknown>): MemorableMoment | null {
  const moments = Array.isArray(results.memorable_moments)
    ? results.memorable_moments.filter((item): item is Record<string, unknown> =>
        typeof item === 'object' && item !== null && typeof item.description === 'string'
      )
    : [];
  if (moments.length === 0) return null;

  const priority = (moment: Record<string, unknown>): number => {
    if (moment.is_quote === true || moment.type === 'quote') return 0;
    if (moment.type === 'epic') return 1;
    if (moment.type === 'funny') return 2;
    return 3;
  };
  const selected = [...moments].sort((left, right) => priority(left) - priority(right))[0];
  if (!selected) return null;
  return {
    description: selected.description as string,
    context: typeof selected.context === 'string' ? selected.context : null,
    is_quote: selected.is_quote === true,
    speaker: typeof selected.speaker === 'string' ? selected.speaker : null,
    type: typeof selected.type === 'string' ? selected.type : null
  };
}

export async function createDiscordRecap(options: {
  apiKey: string;
  model: string;
  campaign: string;
  session: string;
  roleId: string;
  wikiUrl: string;
  results: Record<string, unknown>;
}): Promise<string> {
  const promptPath = path.resolve('templates', 'discord-session-prompt.md');
  const instructions = await readFile(promptPath, 'utf8');
  const client = new OpenAI({ apiKey: options.apiKey });
  const selectedMemorableMoment = selectMemorableMoment(options.results);
  const response = await client.responses.create({
    model: options.model,
    instructions,
    input: JSON.stringify({
      role_mention: `<@&${options.roleId}>`,
      campaign: options.campaign,
      session: options.session,
      wiki_url: options.wikiUrl,
      selected_memorable_moment: selectedMemorableMoment,
      gm_assistant_results: options.results
    }),
    reasoning: { effort: 'low' },
    text: { verbosity: 'low' },
    max_output_tokens: 1200
  });
  const recap = response.output_text.trim();
  if (!recap) throw new Error('OpenAI returned an empty Discord recap.');
  if (!recap.startsWith(`<@&${options.roleId}>`)) throw new Error('Generated recap is missing the required Discord role mention.');
  if (!recap.endsWith(options.wikiUrl)) throw new Error('Generated recap does not end with the configured campaign wiki URL.');
  if (recap.length > 1200) throw new Error(`Generated recap is ${recap.length} characters; the limit is 1200.`);
  return recap;
}
