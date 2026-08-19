import 'dotenv/config';
import { z } from 'zod';

const booleanValue = (defaultValue: boolean) =>
  z
    .enum(['true', 'false'])
    .default(defaultValue ? 'true' : 'false')
    .transform((value) => value === 'true');

const environmentSchema = z.object({
  SESSION_ROOT: z.string().min(1).default('E:\\obs-studio-videos\\sessions'),
  FFMPEG_PATH: z.string().min(1).default('ffmpeg'),
  GMA_API_KEY: z.string().startsWith('gma_'),
  GMA_API_BASE_URL: z.url().default('https://backend.gmassistant.app/v1'),
  GMA_ANALYSIS_LEVEL: z.enum(['test', 'brief', 'comprehensive']).default('test'),
  GMA_CAMPAIGN_LOST_MINE_ID: z.string().min(1),
  GMA_CAMPAIGN_RISE_OF_THE_DROW_ID: z.string().min(1),
  GMA_CAMPAIGN_DRAKKENHEIM_ID: z.string().min(1),
  OPENAI_API_KEY: z.string().startsWith('sk-'),
  OPENAI_MODEL: z.string().min(1).default('gpt-5.6-luna'),
  DISCORD_SESSION_WEBHOOK_URL: z.url().refine((value) => {
    if (!URL.canParse(value)) return false;
    return new URL(value).hostname === 'discord.com';
  }, 'must be a discord.com webhook URL'),
  DISCORD_ADVENTURES_ROLE_ID: z.string().regex(/^\d+$/, 'must be a Discord role ID'),
  DISCORD_NOTIFY_ROLE: booleanValue(false),
  CAMPAIGN_IMAGE_LOST_MINE: z.string().min(1),
  CAMPAIGN_IMAGE_RISE_OF_THE_DROW: z.string().min(1),
  CAMPAIGN_IMAGE_DRAKKENHEIM: z.string().min(1),
  CAMPAIGN_WIKI_LOST_MINE: z.url(),
  CAMPAIGN_WIKI_RISE_OF_THE_DROW: z.url(),
  CAMPAIGN_WIKI_DRAKKENHEIM: z.url(),
  AUTO_POST_DISCORD: booleanValue(false),
  KEEP_M4A: booleanValue(true)
});

const configurationKeys = new Set(Object.keys(environmentSchema.shape));

export type AppConfig = z.infer<typeof environmentSchema>;

export type CampaignConfig = {
  slug: string;
  name: string;
  id: string;
  imagePath: string;
  wikiUrl: string;
};

export function applyEnvironmentOverrides(args: string[]): void {
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] !== '--set') continue;
    const assignment = args[index + 1];
    if (!assignment) throw new Error('--set requires NAME=VALUE.');
    const separator = assignment.indexOf('=');
    if (separator <= 0) throw new Error(`Invalid --set value "${assignment}"; expected NAME=VALUE.`);
    const key = assignment.slice(0, separator);
    const value = assignment.slice(separator + 1);
    if (!configurationKeys.has(key)) {
      throw new Error(`Unknown configuration key in --set: ${key}`);
    }
    process.env[key] = value;
    index += 1;
  }
}

export function loadConfig(): AppConfig {
  const result = environmentSchema.safeParse(process.env);
  if (result.success) return result.data;

  const details = result.error.issues
    .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
    .join('\n');
  throw new Error(`Invalid or incomplete .env configuration:\n${details}`);
}

export function campaigns(config: AppConfig): CampaignConfig[] {
  return [
    {
      slug: 'lost-mine-of-phandelver-1',
      name: 'Lost Mine of Phandelver - Tuesdays',
      id: config.GMA_CAMPAIGN_LOST_MINE_ID,
      imagePath: config.CAMPAIGN_IMAGE_LOST_MINE,
      wikiUrl: config.CAMPAIGN_WIKI_LOST_MINE
    },
    {
      slug: 'rise-of-the-drow-1',
      name: 'Rise of the Drow - Fridays',
      id: config.GMA_CAMPAIGN_RISE_OF_THE_DROW_ID,
      imagePath: config.CAMPAIGN_IMAGE_RISE_OF_THE_DROW,
      wikiUrl: config.CAMPAIGN_WIKI_RISE_OF_THE_DROW
    },
    {
      slug: 'drakkenheim-1',
      name: 'Drakkenheim Thursdays',
      id: config.GMA_CAMPAIGN_DRAKKENHEIM_ID,
      imagePath: config.CAMPAIGN_IMAGE_DRAKKENHEIM,
      wikiUrl: config.CAMPAIGN_WIKI_DRAKKENHEIM
    }
  ];
}
