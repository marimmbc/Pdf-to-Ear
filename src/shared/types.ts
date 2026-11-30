export type UiLanguage = 'en' | 'pt-BR';

export type TtsEngineMode = 'expressive' | 'standard';

export interface NarratorProfile {
  id: string;
  voiceName: 'Kore' | 'Charon' | 'Zephyr' | 'Fenrir' | 'Puck';
  name: string;
  role: string;
  rolePt: string;
  character: string;
  characterPt: string;
  toneDescription: string;
  toneDescriptionPt: string;
}

export interface AccentOption {
  id: string;
  label: string;
  labelPt: string;
  region: string;
  regionPt: string;
  direction: string;
}

export interface CadenceOption {
  id: string;
  label: string;
  labelPt: string;
  description: string;
  descriptionPt: string;
  direction: string;
  pauseMs: number;
}

export interface BotConfig {
  defaultVoiceId: string;
  defaultAccentId: string;
  defaultCadenceId: string;
  ttsEngine: TtsEngineMode;
  skipPageNumbers: boolean;
  skipReferences: boolean;
  includeHeadings: boolean;
  replyLanguage: UiLanguage;
  updatedAt: string;
}

export interface ExtractedSection {
  id: string;
  index: number;
  heading: string;
  spokenText: string;
  wordCount: number;
  estimatedSeconds: number;
}

export interface ExtractedDocument {
  title: string;
  filename: string;
  detectedLanguage: string;
  pageCountEstimate: number;
  wordCount: number;
  estimatedSeconds: number;
  sections: ExtractedSection[];
}

export type SectionSynthStatus = 'pending' | 'synthesizing' | 'ready' | 'error';

export interface JobSectionState {
  index: number;
  heading: string;
  status: SectionSynthStatus;
  durationSeconds: number;
  startTimeSeconds: number;
  error?: string;
}

export type JobStatus = 'queued' | 'processing' | 'completed' | 'failed';

export interface SynthesisJobState {
  jobId: string;
  title: string;
  voiceId: string;
  accentId: string;
  cadenceId: string;
  ttsEngine: TtsEngineMode;
  status: JobStatus;
  completedSections: number;
  totalSections: number;
  totalDurationSeconds: number;
  error?: string;
  sections: JobSectionState[];
}

export interface LibraryEntry {
  jobId: string;
  title: string;
  filename: string;
  voiceName: string;
  accentLabel: string;
  cadenceLabel: string;
  totalDurationSeconds: number;
  wordCount: number;
  createdAt: string;
  fullAudioUrl: string;
  sections: ExtractedSection[];
  sectionStates: JobSectionState[];
}
