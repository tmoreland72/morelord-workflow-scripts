# Morelord Workflow Scripts

Local automation for turning OBS session recordings into GM Assistant analyses and Discord recaps.

## Setup

1. Copy `.env.example` to `.env`.
2. Fill in the GM Assistant, OpenAI, campaign, and Discord values.
3. Install dependencies with `npm install`.
4. Run `npm run check:config`.

To verify the API key and configured campaign IDs without creating or changing remote
data, run `npm run session:publish -- --check-api`.

The configuration check creates this workspace beneath `SESSION_ROOT`:

```text
inbox/
  lost-mine-of-phandelver-1/
  rise-of-the-drow-1/
  drakkenheim-1/
processing/
completed/
failed/
```

Place one recording in the appropriate campaign inbox using a name such as:

```text
Session 10 - The Castle.mp4
```

Run the workflow with:

```powershell
npm run session:publish
```

Override any `.env` setting for one invocation with repeatable `--set NAME=VALUE`
arguments. Overrides are applied after `.env` loads and pass through the same validation:

```powershell
npm run session:publish -- --set GMA_ANALYSIS_LEVEL=brief --set AUTO_POST_DISCORD=false
```

To publish while explicitly suppressing role notifications:

```powershell
npm run session:publish -- --set AUTO_POST_DISCORD=true --set DISCORD_NOTIFY_ROLE=false
```

For a one-off campaign wiki link:

```powershell
npm run session:publish -- --set CAMPAIGN_WIKI_LOST_MINE=https://example.com/campaign
```

Keep API keys and webhook URLs in `.env`; command-line arguments may be retained in shell
history or visible to other local processes.

The session date defaults to the recording's filesystem creation date. Override it when needed:

```powershell
npm run session:publish -- --date 2026-08-18
```

If more than one recording is waiting, the command lists them without processing. Use
`--all` to process every pending recording sequentially.

With `AUTO_POST_DISCORD=false`, review the generated `discord-preview.md`, edit it if
needed, and publish that saved preview without reprocessing the recording:

```powershell
npm run session:publish -- --publish-preview "E:\obs-studio-videos\sessions\completed\rise-of-the-drow-1\RUN\discord-preview.md" --campaign rise-of-the-drow-1
```

Valid campaign slugs are `lost-mine-of-phandelver-1`, `rise-of-the-drow-1`, and
`drakkenheim-1`. This command posts the campaign image first and the recap second.

Each run is moved into `processing`, then into a campaign-specific folder beneath
`completed` or `failed`. Completed runs contain the original MP4, optional M4A,
GM Assistant result JSON, Discord preview, and remote IDs in `state.json`. Exceptionally
small AAC tracks automatically fall back to PCM WAV to meet GM Assistant's 1 MiB upload
minimum. Failed
runs contain the files, last saved state, and `error.txt` for diagnosis.

Successful runs also contain `chatgpt-project-update.md`, a deterministic campaign-planning
source containing the long GM Assistant summary, scenes and key events, NPCs, locations,
items, spells, and memorable moments. Upload this file to the matching ChatGPT Project's
sources so future planning chats can use the completed session as context.

Secrets belong only in `.env`, which is excluded from Git.

`GMA_ANALYSIS_LEVEL=test` exercises session creation, audio upload, analysis polling,
result retrieval, OpenAI formatting, and preview generation without consuming GM Assistant
credits. Test mode returns fixed sample results and does not transcribe or analyze the
uploaded recording. Change it to `brief` for real concise session notes after validating
the workflow.

Set `DISCORD_ADVENTURES_ROLE_ID` to the numeric ID of the Morelord Adventures
role. The publisher renders it as `<@&ROLE_ID>` but only allows Discord to notify
members when `DISCORD_NOTIFY_ROLE=true`. Keep it `false` during testing so the role
is rendered as plain `@Morelord Adventures` text that cannot trigger a notification.
Configure one local campaign image path per campaign; the image
is posted as a separate message immediately before the announcement.
Configure one `CAMPAIGN_WIKI_*` URL per campaign. The generated announcement is
validated to ensure its final line is the exact configured campaign wiki URL.
When GM Assistant supplies memorable moments, the announcement selects one direct quote,
epic moment, or funny moment (in that order) and uses it as a callout in place of the
third highlight.

## Safety defaults

- Discord posting defaults to preview-only.
- Original MP4 files are retained.
- Generated M4A files are retained by default.
- Files are moved to `failed` with diagnostic output when processing cannot complete.
