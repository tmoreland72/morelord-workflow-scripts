import { openAsBlob } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';

type JsonObject = Record<string, unknown>;

type Session = { id: string };
type AudioManifest = {
  upload_complete: boolean;
  tracks: Array<{ segments: Array<{ file_id: string; upload_complete: boolean }> }>;
};
type UploadPolicies = {
  post_policies: Array<{ file_id: string; url: string; fields: Record<string, string> }>;
};
type Analysis = {
  id: string;
  phase: string;
  progress: number;
  error?: { code: string; message: string } | null;
};

export class GmAssistantClient {
  constructor(private readonly baseUrl: string, private readonly apiKey: string) {}

  private async request<T>(pathname: string, init: RequestInit = {}): Promise<T> {
    const response = await fetch(`${this.baseUrl}${pathname}`, {
      ...init,
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
        ...init.headers
      }
    });
    if (!response.ok) {
      const body = (await response.text()).slice(0, 4000);
      throw new Error(`GM Assistant ${init.method ?? 'GET'} ${pathname} failed (${response.status}): ${body}`);
    }
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  }

  async verifyCampaign(campaignId: string): Promise<void> {
    await this.request(`/campaigns/${campaignId}?fields=id`);
  }

  async createSession(campaignId: string, title: string, playedAt: string): Promise<Session> {
    return this.request(`/campaigns/${campaignId}/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, played_at: playedAt, input_type: 'audio_analysis' })
    });
  }

  async uploadAudio(campaignId: string, sessionId: string, audioPath: string): Promise<void> {
    const file = await stat(audioPath);
    const manifest = await this.request<AudioManifest>(`/campaigns/${campaignId}/sessions/${sessionId}/audio`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tracks: [{
          name: 'Session audio',
          order: 0,
          segments: [{ order: 0, file_size: file.size, original_filename: path.basename(audioPath) }]
        }]
      })
    });
    const segment = manifest.tracks[0]?.segments[0];
    if (!segment) throw new Error('GM Assistant returned an empty audio manifest.');
    if (segment.upload_complete) return;

    const policies = await this.request<UploadPolicies>(
      `/campaigns/${campaignId}/sessions/${sessionId}/audio/post-policies`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ file_ids: [segment.file_id] })
      }
    );
    const policy = policies.post_policies.find((item) => item.file_id === segment.file_id);
    if (!policy) throw new Error('GM Assistant did not return an upload policy for the audio file.');

    const form = new FormData();
    for (const [key, value] of Object.entries(policy.fields)) form.append(key, value);
    form.append('file', await openAsBlob(audioPath), path.basename(audioPath));
    const upload = await fetch(policy.url, { method: 'POST', body: form });
    if (!upload.ok) throw new Error(`GM Assistant storage upload failed (${upload.status}): ${(await upload.text()).slice(0, 2000)}`);

    const completed = await this.request<AudioManifest>(
      `/campaigns/${campaignId}/sessions/${sessionId}/audio/files/${segment.file_id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/merge-patch+json' },
        body: JSON.stringify({ upload_complete: true })
      }
    );
    if (!completed.upload_complete) throw new Error('GM Assistant did not mark the audio manifest complete.');
  }

  async startAnalysis(campaignId: string, sessionId: string, mode: 'brief' | 'comprehensive' | 'test'): Promise<Analysis> {
    return this.request(`/campaigns/${campaignId}/sessions/${sessionId}/analyses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode, populate_session: true })
    });
  }

  async waitForAnalysis(campaignId: string, sessionId: string, analysisId: string): Promise<Analysis> {
    for (;;) {
      const analysis = await this.request<Analysis>(
        `/campaigns/${campaignId}/sessions/${sessionId}/analyses/${analysisId}`
      );
      console.log(`GM Assistant analysis: ${analysis.phase} (${analysis.progress}%)`);
      if (analysis.phase === 'completed') return analysis;
      if (analysis.phase === 'failed' || analysis.phase === 'aborted') {
        throw new Error(`GM Assistant analysis ${analysis.phase}: ${analysis.error?.code ?? 'unknown'}: ${analysis.error?.message ?? 'No details supplied.'}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 15_000));
    }
  }

  async getResults(campaignId: string, sessionId: string, analysisId: string): Promise<JsonObject> {
    return this.request(`/campaigns/${campaignId}/sessions/${sessionId}/analyses/${analysisId}/results`);
  }
}
