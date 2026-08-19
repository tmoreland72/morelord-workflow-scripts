import { spawn } from 'node:child_process';
import { stat, unlink } from 'node:fs/promises';
import path from 'node:path';

async function runFfmpeg(ffmpegPath: string, args: string[]): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const process = spawn(ffmpegPath, ['-nostdin', '-hide_banner', '-y', ...args], {
      stdio: ['ignore', 'ignore', 'pipe']
    });
    let stderr = '';
    process.stderr.setEncoding('utf8');
    process.stderr.on('data', (chunk: string) => {
      stderr = `${stderr}${chunk}`.slice(-12_000);
    });
    process.once('error', reject);
    process.once('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`FFmpeg exited with code ${code ?? 'unknown'}:\n${stderr}`));
    });
  });
}

const minimumUploadBytes = 1_048_576;
const maximumUploadBytes = 4_294_967_296;

export async function extractAudio(ffmpegPath: string, input: string, m4aOutput: string): Promise<string> {
  await runFfmpeg(ffmpegPath, ['-i', input, '-vn', '-c:a', 'copy', m4aOutput]);
  let audioPath = m4aOutput;
  let size = (await stat(audioPath)).size;

  // Very quiet or silent AAC can be smaller than GM Assistant's 1 MiB minimum.
  // PCM WAV has predictable size and is also an officially supported input format.
  if (size < minimumUploadBytes) {
    await unlink(m4aOutput);
    audioPath = path.join(path.dirname(m4aOutput), `${path.basename(m4aOutput, path.extname(m4aOutput))}.wav`);
    await runFfmpeg(ffmpegPath, ['-i', input, '-vn', '-c:a', 'pcm_s16le', audioPath]);
    size = (await stat(audioPath)).size;
  }

  if (size < minimumUploadBytes || size > maximumUploadBytes) {
    throw new Error(`Generated audio is ${size} bytes; GM Assistant requires between ${minimumUploadBytes} and ${maximumUploadBytes} bytes.`);
  }
  return audioPath;
}
