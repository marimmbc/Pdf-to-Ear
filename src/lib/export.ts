import type { ExtractedDocument, SynthesisJobState } from '../shared/types';

function slugFilename(title: string, ext: string): string {
  const base = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `${base || 'pdf-to-ear-study'}.${ext}`;
}

function triggerBlobDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportScriptTxt(doc: ExtractedDocument) {
  const lines: string[] = [doc.title, '='.repeat(Math.min(60, doc.title.length)), ''];
  doc.sections.forEach((sec, idx) => {
    lines.push(`${String(idx + 1).padStart(2, '0')}. ${sec.heading}`);
    lines.push(sec.spokenText);
    lines.push('');
  });
  triggerBlobDownload(lines.join('\n'), slugFilename(doc.title, 'txt'), 'text/plain;charset=utf-8');
}

export function exportScriptMarkdown(doc: ExtractedDocument) {
  const lines: string[] = [
    `# ${doc.title}`,
    '',
    `> ${doc.detectedLanguage} · ${doc.pageCountEstimate} pages · ${doc.wordCount} words`,
    '',
  ];
  doc.sections.forEach((sec, idx) => {
    lines.push(`## ${String(idx + 1).padStart(2, '0')}. ${sec.heading}`);
    lines.push('');
    lines.push(sec.spokenText);
    lines.push('');
  });
  triggerBlobDownload(lines.join('\n'), slugFilename(doc.title, 'md'), 'text/markdown;charset=utf-8');
}

function formatSrtTimestamp(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function exportTimestampsSrt(doc: ExtractedDocument, job: SynthesisJobState) {
  const blocks: string[] = [];
  job.sections.forEach((secState, idx) => {
    const scriptSec = doc.sections[idx];
    if (!scriptSec || secState.status !== 'ready') return;
    const start = secState.startTimeSeconds;
    const end = start + Math.max(0.5, secState.durationSeconds);
    blocks.push(
      [
        String(idx + 1),
        `${formatSrtTimestamp(start)} --> ${formatSrtTimestamp(end)}`,
        `${secState.heading}: ${scriptSec.spokenText}`,
      ].join('\n')
    );
  });
  triggerBlobDownload(
    blocks.join('\n\n'),
    slugFilename(doc.title, 'srt'),
    'application/x-subrip;charset=utf-8'
  );
}

export function exportFullAudioMp3(jobId: string, title: string) {
  const link = document.createElement('a');
  link.href = `/api/jobs/${jobId}/full.mp3?download=1`;
  link.download = slugFilename(title, 'mp3');
  document.body.appendChild(link);
  link.click();
  link.remove();
}
