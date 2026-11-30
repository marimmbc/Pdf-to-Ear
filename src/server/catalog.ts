import type { AccentOption, CadenceOption, NarratorProfile } from '../shared/types.ts';

export const NARRATORS: NarratorProfile[] = [
  {
    id: 'clara-kore',
    voiceName: 'Kore',
    name: 'Clara',
    role: 'University Lecturer',
    rolePt: 'Professora Universitária',
    character: 'Warm, articulate, and poised',
    characterPt: 'Calorosa, articulada e equilibrada',
    toneDescription:
      'Ideal for dense textbooks, biology, law, and humanities readings where clear emphasis on key terms matters.',
    toneDescriptionPt:
      'Ideal para livros técnicos, direito, biologia e humanas onde a ênfase em termos-chave faz diferença.',
  },
  {
    id: 'arthur-charon',
    voiceName: 'Charon',
    name: 'Arthur',
    role: 'Documentary Reader',
    rolePt: 'Narrador Documental',
    character: 'Deep, calm, and authoritative',
    characterPt: 'Grave, calmo e seguro',
    toneDescription:
      'Measured cadence with resonant vocal weight for history, philosophy, economics, and long-form essays.',
    toneDescriptionPt:
      'Cadência firme e voz encorpada para história, filosofia, economia e artigos extensos.',
  },
  {
    id: 'maya-zephyr',
    voiceName: 'Zephyr',
    name: 'Maya',
    role: 'Study Partner',
    rolePt: 'Parceira de Estudos',
    character: 'Bright, crisp, and engaging',
    characterPt: 'Clara, envolvente e nítida',
    toneDescription:
      'Lively inflection and clean diction that keeps attention sharp during late-night exam prep.',
    toneDescriptionPt:
      'Entonação viva e dicção limpa que mantém o foco durante revisões para provas e concursos.',
  },
  {
    id: 'julian-fenrir',
    voiceName: 'Fenrir',
    name: 'Julian',
    role: 'Audiobook Narrator',
    rolePt: 'Narrador de Audiolivros',
    character: 'Grounded, steady, and unhurried',
    characterPt: 'Sereno, contínuo e sem pressa',
    toneDescription:
      'Smooth literary flow with thoughtful breath pauses across complex clauses and citations.',
    toneDescriptionPt:
      'Fluidez literária com pausas respiratórias naturais em períodos longos e citações.',
  },
  {
    id: 'leo-puck',
    voiceName: 'Puck',
    name: 'Leo',
    role: 'Seminar Explainer',
    rolePt: 'Tutor de Seminário',
    character: 'Expressive, dynamic, and conversational',
    characterPt: 'Expressivo, dinâmico e conversacional',
    toneDescription:
      'Energetic stress on contrasts, questions, and examples to bring technical concepts to life.',
    toneDescriptionPt:
      'Destaque expressivo em contrastes, perguntas e exemplos práticos para fixar conceitos.',
  },
];

export const ACCENTS: AccentOption[] = [
  {
    id: 'auto',
    label: 'Match PDF Language',
    labelPt: 'Detectar Idioma do PDF',
    region: 'Adaptive',
    regionPt: 'Automático',
    direction:
      'Read naturally in the exact language of the text using native pronunciation, stress, and rhythm.',
  },
  {
    id: 'pt-br',
    label: 'Portuguese (Brazil — Standard)',
    labelPt: 'Português (Brasil — Neutro)',
    region: 'Brazil',
    regionPt: 'Brasil',
    direction:
      'Speak in clear, natural Brazilian Portuguese (Português do Brasil) with authentic Brazilian pronunciation, open vowels, rhythmic cadence, and natural punctuation pauses.',
  },
  {
    id: 'pt-br-paulista',
    label: 'Portuguese (Brazil — São Paulo)',
    labelPt: 'Português (Brasil — Paulista)',
    region: 'Southeast Brazil',
    regionPt: 'São Paulo / Sudeste',
    direction:
      'Speak with a natural, educated São Paulo Brazilian Portuguese accent, crisp diction, and engaging academic pacing.',
  },
  {
    id: 'pt-br-carioca',
    label: 'Portuguese (Brazil — Rio de Janeiro)',
    labelPt: 'Português (Brasil — Carioca)',
    region: 'Rio de Janeiro',
    regionPt: 'Rio de Janeiro',
    direction:
      'Speak with a warm, natural Rio de Janeiro (Carioca) Brazilian Portuguese accent and expressive melodic flow.',
  },
  {
    id: 'pt-br-nordeste',
    label: 'Portuguese (Brazil — Northeast)',
    labelPt: 'Português (Brasil — Nordestino)',
    region: 'Northeast Brazil',
    regionPt: 'Nordeste do Brasil',
    direction:
      'Speak with a warm, articulate Northeastern Brazilian Portuguese accent with clear open vowels and natural cadence.',
  },
  {
    id: 'us-general',
    label: 'American English',
    labelPt: 'Inglês Americano',
    region: 'United States',
    regionPt: 'Estados Unidos',
    direction: 'Speak with a natural, clear General American English accent.',
  },
  {
    id: 'uk-rp',
    label: 'British English',
    labelPt: 'Inglês Britânico',
    region: 'United Kingdom (Oxford)',
    regionPt: 'Reino Unido (Oxford)',
    direction: 'Speak with a refined, natural British Received Pronunciation accent.',
  },
  {
    id: 'au-sydney',
    label: 'Australian English',
    labelPt: 'Inglês Australiano',
    region: 'Australia',
    regionPt: 'Austrália',
    direction: 'Speak with a natural, educated Australian English accent.',
  },
  {
    id: 'in-academic',
    label: 'Indian English',
    labelPt: 'Inglês Indiano',
    region: 'India',
    regionPt: 'Índia',
    direction: 'Speak with a crisp, articulate Indian English academic accent.',
  },
  {
    id: 'ie-dublin',
    label: 'Irish English',
    labelPt: 'Inglês Irlandês',
    region: 'Ireland',
    regionPt: 'Irlanda',
    direction: 'Speak with a warm, clear Irish English accent.',
  },
  {
    id: 'es-latam',
    label: 'Spanish',
    labelPt: 'Espanhol',
    region: 'Latin America / Spain',
    regionPt: 'América Latina / Espanha',
    direction:
      'Speak with a clear, natural Spanish accent and authentic syllable stress.',
  },
  {
    id: 'fr-paris',
    label: 'French',
    labelPt: 'Francês',
    region: 'France',
    regionPt: 'França',
    direction: 'Speak with an articulate, natural Parisian French accent.',
  },
];

export const CADENCES: CadenceOption[] = [
  {
    id: 'study-lecture',
    label: 'Study Lecture',
    labelPt: 'Aula de Estudo',
    description: 'Deliberate pauses at headings, colons, and definitions for note-taking.',
    descriptionPt: 'Pausas claras em títulos, dois-pontos e definições para facilitar anotações.',
    direction:
      'Read at a clear, thoughtful study pace. Pause briefly at commas, longer at periods and section headings, and place gentle vocal stress on key concepts, contrasts, and definitions.',
    pauseMs: 750,
  },
  {
    id: 'natural-audiobook',
    label: 'Natural Audiobook',
    labelPt: 'Audiolivro Natural',
    description: 'Fluid, expressive storytelling rhythm with natural punctuation breathing.',
    descriptionPt: 'Ritmo fluido e expressivo respeitando vírgulas, travessões e pontuação.',
    direction:
      'Read like an accomplished audiobook narrator. Respect every comma, em-dash, semicolon, and question mark with organic breath pauses, varied intonation, and natural emotional flow.',
    pauseMs: 600,
  },
  {
    id: 'brisk-review',
    label: 'Brisk Exam Review',
    labelPt: 'Revisão Rápida',
    description: 'Focused, slightly faster cadence for quick revision before class.',
    descriptionPt: 'Ritmo ágil e objetivo para revisar conteúdos antes da prova.',
    direction:
      'Read at a brisk, crisp, high-clarity revision pace while still honoring punctuation pauses and stressing important distinctions.',
    pauseMs: 420,
  },
];

export function getNarratorById(id: string): NarratorProfile {
  return NARRATORS.find((n) => n.id === id) ?? NARRATORS[0];
}

export function getAccentById(id: string): AccentOption {
  return ACCENTS.find((a) => a.id === id) ?? ACCENTS[0];
}

export function getCadenceById(id: string): CadenceOption {
  return CADENCES.find((c) => c.id === id) ?? CADENCES[0];
}
