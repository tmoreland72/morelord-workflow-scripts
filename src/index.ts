import { readFile, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { applyEnvironmentOverrides, campaigns, loadConfig } from './config.js';
import { publishToDiscord } from './discord.js';
import { extractAudio } from './ffmpeg.js';
import { GmAssistantClient } from './gm-assistant.js';
import { createDiscordRecap } from './recap.js';
import { createProjectUpdate } from './project-update.js';
import {
  beginSessionRun,
  ensureWorkspace,
  finishSessionRun,
  listPendingRecordings,
  writeArtifact,
  type SessionRun
} from './workspace.js';

function argument(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

async function processRecording(
  config: ReturnType<typeof loadConfig>,
  pending: Awaited<ReturnType<typeof listPendingRecordings>>[number]
): Promise<void> {
  const source = await stat(pending.file);
  const recordingDate = source.birthtimeMs > 0 ? source.birthtime : source.mtime;
  const playedAt = argument('--date') ?? recordingDate.toISOString().slice(0, 10);
  let run: SessionRun | undefined;
  try {
    run = await beginSessionRun(config.SESSION_ROOT, pending.campaign, pending.file, playedAt);
    const requestedAudioPath = path.join(run.directory, `${path.basename(run.recording, path.extname(run.recording))}.m4a`);
    console.log(`Processing ${run.campaign.name}: ${run.title}`);
    console.log('Extracting M4A audio...');
    const audioPath = await extractAudio(config.FFMPEG_PATH, run.recording, requestedAudioPath);
    console.log(`Generated audio: ${path.basename(audioPath)}`);

    const gm = new GmAssistantClient(config.GMA_API_BASE_URL, config.GMA_API_KEY);
    console.log('Creating GM Assistant session...');
    const session = await gm.createSession(run.campaign.id, run.title, run.playedAt);
    await writeArtifact(run, 'state.json', JSON.stringify({ campaignId: run.campaign.id, sessionId: session.id }, null, 2));
    console.log('Uploading audio...');
    await gm.uploadAudio(run.campaign.id, session.id, audioPath);
    console.log(`Starting ${config.GMA_ANALYSIS_LEVEL} analysis...`);
    const analysis = await gm.startAnalysis(run.campaign.id, session.id, config.GMA_ANALYSIS_LEVEL);
    await writeArtifact(run, 'state.json', JSON.stringify({ campaignId: run.campaign.id, sessionId: session.id, analysisId: analysis.id }, null, 2));
    await gm.waitForAnalysis(run.campaign.id, session.id, analysis.id);
    const results = await gm.getResults(run.campaign.id, session.id, analysis.id);
    await writeArtifact(run, 'gm-assistant-results.json', JSON.stringify(results, null, 2));
    await writeArtifact(
      run,
      'chatgpt-project-update.md',
      createProjectUpdate({
        campaign: run.campaign.name,
        session: run.title,
        playedAt: run.playedAt,
        wikiUrl: run.campaign.wikiUrl,
        results
      })
    );

    console.log('Formatting Discord recap...');
    const recap = await createDiscordRecap({
      apiKey: config.OPENAI_API_KEY,
      model: config.OPENAI_MODEL,
      campaign: run.campaign.name,
      session: run.title,
      roleId: config.DISCORD_ADVENTURES_ROLE_ID,
      wikiUrl: run.campaign.wikiUrl,
      results
    });
    await writeArtifact(run, 'discord-preview.md', recap);

    if (config.AUTO_POST_DISCORD) {
      console.log('Publishing campaign image and recap to Discord...');
      await publishToDiscord(
        config.DISCORD_SESSION_WEBHOOK_URL,
        run.campaign.imagePath,
        recap,
        config.DISCORD_ADVENTURES_ROLE_ID,
        config.DISCORD_NOTIFY_ROLE
      );
    } else {
      console.log('Preview created; Discord publishing is disabled.');
    }
    if (!config.KEEP_M4A) await unlink(audioPath);
    const destination = await finishSessionRun(config.SESSION_ROOT, run, 'completed');
    console.log(`Completed artifacts: ${destination}`);
  } catch (cause) {
    const message = cause instanceof Error ? cause.stack ?? cause.message : String(cause);
    if (run) {
      await writeArtifact(run, 'error.txt', message).catch(() => undefined);
      const destination = await finishSessionRun(config.SESSION_ROOT, run, 'failed').catch(() => run?.directory);
      throw new Error(`${message}\nFailed artifacts: ${destination}`);
    }
    throw cause;
  }
}

async function main(): Promise<void> {
  applyEnvironmentOverrides(process.argv.slice(2));
  const config = loadConfig();
  const configuredCampaigns = campaigns(config);
  await ensureWorkspace(config.SESSION_ROOT, configuredCampaigns);

  console.log('Configuration is valid.');
  console.log(`Session workspace: ${config.SESSION_ROOT}`);
  console.log(`GM Assistant analysis: ${config.GMA_ANALYSIS_LEVEL}`);
  console.log(`Discord publishing: ${config.AUTO_POST_DISCORD ? 'automatic' : 'preview only'}`);
  console.log(`Discord role notifications: ${config.DISCORD_NOTIFY_ROLE ? 'enabled' : 'disabled'}`);

  if (process.argv.includes('--check-config')) return;

  if (process.argv.includes('--check-api')) {
    const gm = new GmAssistantClient(config.GMA_API_BASE_URL, config.GMA_API_KEY);
    for (const campaign of configuredCampaigns) {
      await gm.verifyCampaign(campaign.id);
      console.log(`GM Assistant campaign verified: ${campaign.name}`);
    }
    return;
  }

  const previewPath = argument('--publish-preview');
  if (previewPath) {
    const campaignSlug = argument('--campaign');
    const campaign = configuredCampaigns.find((item) => item.slug === campaignSlug);
    if (!campaign) {
      throw new Error(`--publish-preview requires --campaign with one of: ${configuredCampaigns.map((item) => item.slug).join(', ')}`);
    }
    const recap = (await readFile(path.resolve(previewPath), 'utf8')).trim();
    if (!recap.startsWith(`<@&${config.DISCORD_ADVENTURES_ROLE_ID}>`)) {
      throw new Error('Preview does not begin with the configured Discord role mention.');
    }
    console.log(`Publishing saved preview for ${campaign.name}...`);
    await publishToDiscord(
      config.DISCORD_SESSION_WEBHOOK_URL,
      campaign.imagePath,
      recap,
      config.DISCORD_ADVENTURES_ROLE_ID,
      config.DISCORD_NOTIFY_ROLE
    );
    console.log('Saved preview published to Discord.');
    return;
  }

  const pending = await listPendingRecordings(config.SESSION_ROOT, configuredCampaigns);
  if (pending.length === 0) {
    console.log('No MP4 recordings are waiting in a campaign inbox.');
    return;
  }

  if (pending.length > 1 && !process.argv.includes('--all')) {
    console.log('Multiple recordings are pending. Process one at a time or pass --all:');
    for (const item of pending) console.log(`  - ${item.campaign.name}: ${item.file}`);
    return;
  }

  for (const item of pending) await processRecording(config, item);
}

main().catch((cause: unknown) => {
  console.error(cause instanceof Error ? cause.message : cause);
  process.exitCode = 1;
});
