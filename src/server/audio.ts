import { spawn } from 'child_process';

export interface ParsedWav {
  sampleRate: number;
  numChannels: number;
  bitsPerSample: number;
  pcm: Buffer;
}

export interface StitchedPcm {
  pcm: Buffer;
  sampleRate: number;
  numChannels: number;
  bitsPerSample: number;
  durationSeconds: number;
}

export function extractPcmFromWav(wavBuffer: Buffer): ParsedWav {
  if (wavBuffer.length < 44 || wavBuffer.toString('ascii', 0, 4) !== 'RIFF') {
    throw new Error('Invalid WAV audio buffer returned from speech engine.');
  }

  let sampleRate = 24000;
  let numChannels = 1;
  let bitsPerSample = 16;
  let pcm: Buffer | null = null;

  let offset = 12; // Skip RIFF + size + WAVE
  while (offset + 8 <= wavBuffer.length) {
    const chunkId = wavBuffer.toString('ascii', offset, offset + 4);
    const chunkSize = wavBuffer.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    const dataEnd = Math.min(dataStart + chunkSize, wavBuffer.length);

    if (chunkId === 'fmt ' && chunkSize >= 16) {
      numChannels = wavBuffer.readUInt16LE(dataStart + 2);
      sampleRate = wavBuffer.readUInt32LE(dataStart + 4);
      bitsPerSample = wavBuffer.readUInt16LE(dataStart + 14);
    } else if (chunkId === 'data') {
      pcm = wavBuffer.subarray(dataStart, dataEnd);
      break;
    }

    offset = dataStart + chunkSize + (chunkSize % 2);
  }

  if (!pcm) {
    pcm = wavBuffer.subarray(44);
  }

  return { sampleRate, numChannels, bitsPerSample, pcm };
}

export function getWavDurationSeconds(wavBuffer: Buffer): number {
  const { sampleRate, numChannels, bitsPerSample, pcm } = extractPcmFromWav(wavBuffer);
  const bytesPerSecond = sampleRate * numChannels * (bitsPerSample / 8);
  if (bytesPerSecond <= 0) return 0;
  return Number((pcm.length / bytesPerSecond).toFixed(2));
}

export function stitchPcmFromWavBuffers(
  wavBuffers: Buffer[],
  pauseMsBetweenSections = 650
): StitchedPcm {
  if (wavBuffers.length === 0) {
    throw new Error('Cannot stitch empty audio list.');
  }

  const parsedClips = wavBuffers.map(extractPcmFromWav);
  const { sampleRate, numChannels, bitsPerSample } = parsedClips[0];
  const bytesPerSampleFrame = numChannels * (bitsPerSample / 8);
  const bytesPerSecond = sampleRate * bytesPerSampleFrame;

  const silenceFrames = Math.max(0, Math.round((sampleRate * pauseMsBetweenSections) / 1000));
  const silenceBuffer = Buffer.alloc(silenceFrames * bytesPerSampleFrame, 0);

  const chunks: Buffer[] = [];
  for (let i = 0; i < parsedClips.length; i++) {
    const clip = parsedClips[i];
    if (
      clip.sampleRate !== sampleRate ||
      clip.numChannels !== numChannels ||
      clip.bitsPerSample !== bitsPerSample
    ) {
      throw new Error(
        `Incompatible audio format in section ${i + 1}: expected ${sampleRate}Hz/${numChannels}ch/${bitsPerSample}bit, got ${clip.sampleRate}Hz/${clip.numChannels}ch/${clip.bitsPerSample}bit.`
      );
    }
    const rawPcm = clip.pcm;
    const alignedLen = rawPcm.length - (rawPcm.length % bytesPerSampleFrame);
    chunks.push(rawPcm.subarray(0, alignedLen));
    if (i < parsedClips.length - 1 && silenceBuffer.length > 0) {
      chunks.push(silenceBuffer);
    }
  }

  const pcm = Buffer.concat(chunks);
  const durationSeconds = bytesPerSecond > 0 ? Number((pcm.length / bytesPerSecond).toFixed(2)) : 0;

  return { pcm, sampleRate, numChannels, bitsPerSample, durationSeconds };
}

export function stitchWavBuffers(wavBuffers: Buffer[], pauseMsBetweenSections = 650): Buffer {
  const { pcm, sampleRate, numChannels, bitsPerSample } = stitchPcmFromWavBuffers(
    wavBuffers,
    pauseMsBetweenSections
  );
  const bytesPerSampleFrame = numChannels * (bitsPerSample / 8);
  const bytesPerSecond = sampleRate * bytesPerSampleFrame;
  const header = Buffer.alloc(44);

  header.write('RIFF', 0, 4, 'ascii');
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8, 4, 'ascii');
  header.write('fmt ', 12, 4, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(bytesPerSecond, 28);
  header.writeUInt16LE(bytesPerSampleFrame, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 4, 'ascii');
  header.writeUInt32LE(pcm.length, 40);

  return Buffer.concat([header, pcm]);
}

function encodeWithFfmpeg(params: {
  pcm: Buffer;
  sampleRate: number;
  numChannels: number;
  kbps: number;
}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const proc = spawn(
      'ffmpeg',
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        's16le',
        '-ar',
        String(params.sampleRate),
        '-ac',
        String(params.numChannels),
        '-i',
        'pipe:0',
        '-codec:a',
        'libmp3lame',
        '-b:a',
        `${params.kbps}k`,
        '-f',
        'mp3',
        'pipe:1',
      ],
      { stdio: ['pipe', 'pipe', 'pipe'] }
    );

    const outChunks: Buffer[] = [];
    const errChunks: Buffer[] = [];

    proc.stdout.on('data', (chunk: Buffer) => outChunks.push(chunk));
    proc.stderr.on('data', (chunk: Buffer) => errChunks.push(chunk));
    proc.on('error', (err) => reject(err));
    proc.on('close', (code) => {
      if (code === 0 && outChunks.length > 0) {
        resolve(Buffer.concat(outChunks));
      } else {
        const stderr = Buffer.concat(errChunks).toString('utf8').trim();
        reject(new Error(stderr || `ffmpeg exited with code ${code}`));
      }
    });

    proc.stdin.on('error', () => {
      // Handled by close/error listeners
    });
    proc.stdin.end(params.pcm);
  });
}

async function encodeWithLameJs(params: {
  pcm: Buffer;
  sampleRate: number;
  numChannels: number;
  kbps: number;
}): Promise<Buffer> {
  const { Mp3Encoder } = await import('@breezystack/lamejs');
  const { pcm, sampleRate, numChannels, kbps } = params;
  const alignedBytes = pcm.length - (pcm.length % (2 * numChannels));
  const totalInt16 = alignedBytes / 2;
  const int16 = new Int16Array(totalInt16);
  for (let i = 0; i < totalInt16; i++) {
    int16[i] = pcm.readInt16LE(i * 2);
  }

  const encoder = new Mp3Encoder(numChannels, sampleRate, kbps);
  const mp3Parts: Buffer[] = [];
  const blockSize = 1152;

  if (numChannels === 1) {
    for (let i = 0; i < int16.length; i += blockSize) {
      const slice = int16.subarray(i, i + blockSize);
      const encoded = encoder.encodeBuffer(slice);
      if (encoded.length > 0) mp3Parts.push(Buffer.from(encoded));
    }
  } else {
    const frames = Math.floor(int16.length / 2);
    const left = new Int16Array(frames);
    const right = new Int16Array(frames);
    for (let i = 0; i < frames; i++) {
      left[i] = int16[i * 2];
      right[i] = int16[i * 2 + 1];
    }
    for (let i = 0; i < frames; i += blockSize) {
      const encoded = encoder.encodeBuffer(
        left.subarray(i, i + blockSize),
        right.subarray(i, i + blockSize)
      );
      if (encoded.length > 0) mp3Parts.push(Buffer.from(encoded));
    }
  }

  const flushed = encoder.flush();
  if (flushed.length > 0) {
    mp3Parts.push(Buffer.from(flushed));
  }

  return Buffer.concat(mp3Parts);
}

export async function encodePcmToMp3(params: {
  pcm: Buffer;
  sampleRate: number;
  numChannels: number;
  kbps?: number;
}): Promise<Buffer> {
  const kbps = params.kbps ?? 64;
  try {
    return await encodeWithFfmpeg({
      pcm: params.pcm,
      sampleRate: params.sampleRate,
      numChannels: params.numChannels,
      kbps,
    });
  } catch {
    return encodeWithLameJs({
      pcm: params.pcm,
      sampleRate: params.sampleRate,
      numChannels: params.numChannels,
      kbps,
    });
  }
}

export async function convertWavToMp3(wavBuffer: Buffer, kbps = 64): Promise<Buffer> {
  const { pcm, sampleRate, numChannels } = extractPcmFromWav(wavBuffer);
  return encodePcmToMp3({ pcm, sampleRate, numChannels, kbps });
}

export async function stitchWavBuffersToMp3(
  wavBuffers: Buffer[],
  pauseMsBetweenSections = 650,
  kbps = 64
): Promise<{ mp3Buffer: Buffer; durationSeconds: number }> {
  const stitched = stitchPcmFromWavBuffers(wavBuffers, pauseMsBetweenSections);
  const mp3Buffer = await encodePcmToMp3({
    pcm: stitched.pcm,
    sampleRate: stitched.sampleRate,
    numChannels: stitched.numChannels,
    kbps,
  });
  return {
    mp3Buffer,
    durationSeconds: stitched.durationSeconds,
  };
}
