import { openAsBlob } from 'node:fs';
import path from 'node:path';

async function assertDiscordResponse(response: Response): Promise<void> {
  if (response.ok) return;
  throw new Error(`Discord webhook failed (${response.status}): ${(await response.text()).slice(0, 2000)}`);
}

export async function publishToDiscord(
  webhookUrl: string,
  imagePath: string,
  content: string,
  roleId: string,
  notifyRole: boolean
): Promise<void> {
  const publishedContent = notifyRole
    ? content
    : content.replaceAll(`<@&${roleId}>`, '@Morelord Adventures');
  const imageForm = new FormData();
  imageForm.append('files[0]', await openAsBlob(imagePath), path.basename(imagePath));
  await assertDiscordResponse(await fetch(`${webhookUrl}?wait=true`, { method: 'POST', body: imageForm }));

  await assertDiscordResponse(await fetch(`${webhookUrl}?wait=true`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      content: publishedContent,
      allowed_mentions: { parse: [], roles: notifyRole ? [roleId] : [] }
    })
  }));
}
