import { mkdir, readdir, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { CampaignConfig } from './config.js';

const lifecycleFolders = ['processing', 'completed', 'failed'] as const;

export async function ensureWorkspace(root: string, campaigns: CampaignConfig[]): Promise<void> {
  await Promise.all([
    ...lifecycleFolders.map((folder) => mkdir(path.join(root, folder), { recursive: true })),
    ...campaigns.map((campaign) =>
      mkdir(path.join(root, 'inbox', campaign.slug), { recursive: true })
    )
  ]);
}

export async function listPendingRecordings(
  root: string,
  campaigns: CampaignConfig[]
): Promise<Array<{ campaign: CampaignConfig; file: string }>> {
  const pending: Array<{ campaign: CampaignConfig; file: string }> = [];

  for (const campaign of campaigns) {
    const inbox = path.join(root, 'inbox', campaign.slug);
    const entries = await readdir(inbox, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isFile() && path.extname(entry.name).toLowerCase() === '.mp4') {
        pending.push({ campaign, file: path.join(inbox, entry.name) });
      }
    }
  }

  return pending;
}

export type SessionRun = {
  campaign: CampaignConfig;
  directory: string;
  recording: string;
  title: string;
  playedAt: string;
};

function safeName(value: string): string {
  return value
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '') || 'session';
}

export function titleFromRecording(file: string): string {
  return path.basename(file, path.extname(file)).trim();
}

export async function beginSessionRun(
  root: string,
  campaign: CampaignConfig,
  file: string,
  playedAt: string
): Promise<SessionRun> {
  const title = titleFromRecording(file);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const directory = path.join(root, 'processing', campaign.slug, `${safeName(title)}--${stamp}`);
  await mkdir(directory, { recursive: true });
  const recording = path.join(directory, path.basename(file));
  await rename(file, recording);
  return { campaign, directory, recording, title, playedAt };
}

export async function writeArtifact(
  run: SessionRun,
  name: string,
  content: string
): Promise<string> {
  const destination = path.join(run.directory, name);
  await writeFile(destination, content, 'utf8');
  return destination;
}

export async function finishSessionRun(
  root: string,
  run: SessionRun,
  outcome: 'completed' | 'failed'
): Promise<string> {
  const campaignFolder = path.join(root, outcome, run.campaign.slug);
  await mkdir(campaignFolder, { recursive: true });
  const destination = path.join(campaignFolder, path.basename(run.directory));
  await rename(run.directory, destination);
  return destination;
}
