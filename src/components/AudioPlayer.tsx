import {
  Download,
  Pause,
  Play,
  Share2,
  SkipBack,
  SkipForward,
  Volume2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatDuration } from '../lib/format';
import { getCopy } from '../lib/i18n';
import type { ExtractedDocument, SynthesisJobState, UiLanguage } from '../shared/types';
import { ExportMenu } from './ExportMenu';

interface AudioPlayerProps {
  document: ExtractedDocument;
  job: SynthesisJobState;
  activeSectionIndex: number;
  seekTrigger: number;
  onActiveSectionChange: (index: number) => void;
  voiceLabel: string;
  accentLabel: string;
  uiLang: UiLanguage;
}

const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];

export function AudioPlayer({
  document: doc,
  job,
  activeSectionIndex,
  seekTrigger,
  onActiveSectionChange,
  voiceLabel,
  accentLabel,
  uiLang,
}: AudioPlayerProps) {
  const t = getCopy(uiLang);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [sharingStatus, setSharingStatus] = useState<string | null>(null);
  const [streamingSectionMode, setStreamingSectionMode] = useState(false);

  const isCompleted = job.status === 'completed';
  const readySections = job.sections.filter((s) => s.status === 'ready');
  const pendingResumeRef = useRef<{ time: number; shouldPlay: boolean } | null>(null);
  const prevCompletedRef = useRef(isCompleted);

  const currentSourceUrl = isCompleted
    ? `/api/jobs/${job.jobId}/full.mp3`
    : readySections.some((s) => s.index === activeSectionIndex)
      ? `/api/jobs/${job.jobId}/section/${activeSectionIndex}.mp3`
      : null;

  useEffect(() => {
    if (!prevCompletedRef.current && isCompleted) {
      const audio = audioRef.current;
      if (audio && (audio.currentTime > 0 || !audio.paused)) {
        const baseStart = job.sections[activeSectionIndex]?.startTimeSeconds ?? 0;
        pendingResumeRef.current = {
          time: baseStart + audio.currentTime,
          shouldPlay: !audio.paused,
        };
      }
    }
    prevCompletedRef.current = isCompleted;
    setStreamingSectionMode(!isCompleted);
  }, [isCompleted, activeSectionIndex, job.sections]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = playbackRate;
  }, [playbackRate]);

  useEffect(() => {
    if (seekTrigger === 0) return;
    const targetSec = job.sections[activeSectionIndex];
    const audio = audioRef.current;
    if (!audio || !targetSec || targetSec.status !== 'ready') return;

    if (isCompleted) {
      audio.currentTime = targetSec.startTimeSeconds;
      setCurrentTime(targetSec.startTimeSeconds);
      audio.play().then(() => setIsPlaying(true)).catch(() => {});
    } else {
      const timer = setTimeout(() => {
        audioRef.current?.play().then(() => setIsPlaying(true)).catch(() => {});
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [seekTrigger, activeSectionIndex, isCompleted, job.sections]);

  useEffect(() => {
    if (!isCompleted || job.sections.length === 0) return;
    let matchedIdx = 0;
    for (let i = 0; i < job.sections.length; i++) {
      if (currentTime >= job.sections[i].startTimeSeconds - 0.15) {
        matchedIdx = i;
      }
    }
    if (matchedIdx !== activeSectionIndex) {
      onActiveSectionChange(matchedIdx);
    }
  }, [currentTime, isCompleted, job.sections, activeSectionIndex, onActiveSectionChange]);

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio || !currentSourceUrl) return;
    try {
      if (audio.paused) {
        await audio.play();
        setIsPlaying(true);
      } else {
        audio.pause();
        setIsPlaying(false);
      }
    } catch {
      setIsPlaying(false);
    }
  };

  const handleSeek = (nextTime: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  const jumpToSection = async (targetIdx: number) => {
    const clamped = Math.max(0, Math.min(job.sections.length - 1, targetIdx));
    const targetSec = job.sections[clamped];
    if (!targetSec || targetSec.status !== 'ready') return;

    onActiveSectionChange(clamped);
    const audio = audioRef.current;
    if (!audio) return;

    if (isCompleted) {
      audio.currentTime = targetSec.startTimeSeconds;
      setCurrentTime(targetSec.startTimeSeconds);
      if (audio.paused) {
        await audio.play().catch(() => {});
        setIsPlaying(true);
      }
    } else {
      setTimeout(() => {
        audioRef.current?.play().then(() => setIsPlaying(true)).catch(() => {});
      }, 60);
    }
  };

  const handleEnded = () => {
    if (!isCompleted && streamingSectionMode) {
      const nextIdx = activeSectionIndex + 1;
      const nextSec = job.sections[nextIdx];
      if (nextSec && nextSec.status === 'ready') {
        void jumpToSection(nextIdx);
        return;
      }
    }
    setIsPlaying(false);
  };

  const handleShareWhatsApp = async () => {
    if (!isCompleted) return;
    setSharingStatus(t.player.preparingFile);
    try {
      const res = await fetch(`/api/jobs/${job.jobId}/full.mp3`);
      if (!res.ok) throw new Error('Audio not ready');
      const blob = await res.blob();
      const safeFileName = `${job.title.replace(/[^a-zA-Z0-9._-]+/g, '_') || 'pdf-to-ear-study'}.mp3`;
      const file = new File([blob], safeFileName, { type: 'audio/mpeg' });

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: job.title,
          text: `${job.title} (${voiceLabel} · ${accentLabel})`,
          files: [file],
        });
        setSharingStatus(t.player.sharedFile);
        setTimeout(() => setSharingStatus(null), 2500);
        return;
      }

      const dlLink = document.createElement('a');
      dlLink.href = `/api/jobs/${job.jobId}/full.mp3?download=1`;
      dlLink.download = safeFileName;
      document.body.appendChild(dlLink);
      dlLink.click();
      dlLink.remove();
      setSharingStatus(t.player.downloadedHint);
      setTimeout(() => setSharingStatus(null), 4000);
    } catch {
      setSharingStatus(null);
    }
  };

  const activeSecHeading =
    job.sections[activeSectionIndex]?.heading || `Section ${activeSectionIndex + 1}`;
  const effectiveDuration = duration || (isCompleted ? job.totalDurationSeconds : 0);
  const progressPercent =
    effectiveDuration > 0 ? Math.min(100, (currentTime / effectiveDuration) * 100) : 0;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6">
      {currentSourceUrl && (
        <audio
          ref={audioRef}
          src={currentSourceUrl}
          preload="metadata"
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => {
            const el = e.currentTarget;
            setDuration(el.duration);
            el.playbackRate = playbackRate;
            if (pendingResumeRef.current) {
              const { time, shouldPlay } = pendingResumeRef.current;
              pendingResumeRef.current = null;
              const clampedTime = el.duration ? Math.min(time, el.duration) : time;
              el.currentTime = clampedTime;
              setCurrentTime(clampedTime);
              if (shouldPlay) {
                el.play().then(() => setIsPlaying(true)).catch(() => {});
              }
            }
          }}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={handleEnded}
        />
      )}

      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-blue-700">
            {isCompleted
              ? t.player.fullReady
              : `${t.player.synthesizing} (${job.completedSections} ${t.player.sectionsOf} ${job.totalSections} ${t.player.sectionsWord})`}
          </p>
          <h3 className="mt-1 truncate text-base font-semibold text-slate-900">
            {activeSecHeading}
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            <span>{voiceLabel}</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span>{accentLabel}</span>
            {job.totalDurationSeconds > 0 && (
              <>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {formatDuration(job.totalDurationSeconds)} {t.player.totalWord}
                </span>
              </>
            )}
          </p>
        </div>

        <Volume2 className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
      </div>

      {!isCompleted && (
        <div className="mt-4">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full bg-blue-600 transition-all duration-300"
              style={{
                width: `${Math.max(4, (job.completedSections / Math.max(1, job.totalSections)) * 100)}%`,
              }}
            />
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            {readySections.length > 0 ? t.player.listenNowHint : t.player.generatingHint}
          </p>
        </div>
      )}

      <div className="mt-5">
        <div className="relative flex items-center">
          <input
            type="range"
            min={0}
            max={effectiveDuration || 100}
            step={0.1}
            value={Math.min(currentTime, effectiveDuration || 100)}
            disabled={!currentSourceUrl || effectiveDuration === 0}
            onChange={(e) => handleSeek(parseFloat(e.target.value))}
            aria-label="Audio playback position"
            className="h-2 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            style={{
              background: `linear-gradient(to right, #1d4ed8 ${progressPercent}%, #e2e8f0 ${progressPercent}%)`,
            }}
          />
        </div>
        <div className="mt-1.5 flex items-center justify-between font-mono text-xs tabular-nums text-slate-500">
          <span>{formatDuration(currentTime)}</span>
          <span>{formatDuration(effectiveDuration)}</span>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void jumpToSection(activeSectionIndex - 1)}
            disabled={activeSectionIndex <= 0}
            aria-label="Previous section"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40"
          >
            <SkipBack className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => void togglePlay()}
            disabled={!currentSourceUrl}
            aria-label={isPlaying ? t.player.pause : t.player.play}
            className="inline-flex h-11 min-w-[104px] items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:bg-slate-300 whitespace-nowrap shrink-0"
          >
            {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            <span>{isPlaying ? t.player.pause : t.player.play}</span>
          </button>

          <button
            type="button"
            onClick={() => void jumpToSection(activeSectionIndex + 1)}
            disabled={
              activeSectionIndex >= job.sections.length - 1 ||
              job.sections[activeSectionIndex + 1]?.status !== 'ready'
            }
            aria-label="Next section"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40"
          >
            <SkipForward className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
          {SPEEDS.map((speed) => (
            <button
              key={speed}
              type="button"
              onClick={() => setPlaybackRate(speed)}
              className={`rounded-md px-2 py-1 font-mono text-xs tabular-nums transition-colors whitespace-nowrap shrink-0 ${
                playbackRate === speed
                  ? 'bg-white font-semibold text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {speed}x
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-5">
        <a
          href={isCompleted ? `/api/jobs/${job.jobId}/full.mp3?download=1` : undefined}
          download
          aria-disabled={!isCompleted}
          onClick={(e) => {
            if (!isCompleted) e.preventDefault();
          }}
          className={`inline-flex flex-1 items-center justify-center gap-2 rounded-lg border px-4 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[44px] ${
            isCompleted
              ? 'border-slate-300 bg-white text-slate-900 hover:bg-slate-50'
              : 'cursor-not-allowed border-slate-200 bg-slate-50 text-slate-400'
          }`}
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>{t.player.downloadWav}</span>
        </a>

        <button
          type="button"
          onClick={() => void handleShareWhatsApp()}
          disabled={!isCompleted}
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-emerald-700/20 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-900 transition-colors hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0 min-h-[44px]"
        >
          <Share2 className="h-4 w-4" aria-hidden="true" />
          <span>{t.player.sendWhatsApp}</span>
        </button>

        <ExportMenu document={doc} job={job} uiLang={uiLang} variant="secondary" />
      </div>

      {sharingStatus && (
        <p className="mt-2.5 text-xs text-slate-600">{sharingStatus}</p>
      )}
    </div>
  );
}
