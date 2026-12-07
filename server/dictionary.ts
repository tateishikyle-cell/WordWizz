import englishWords from 'an-array-of-english-words';

const wordSet = new Set<string>();
const shortWordsByLength = new Map<number, string[]>();

for (const w of englishWords) {
  const clean = w.trim().toLowerCase();
  if (/^[a-z]{2,15}$/.test(clean)) {
    wordSet.add(clean);
    if (clean.length <= 8) {
      let bucket = shortWordsByLength.get(clean.length);
      if (!bucket) {
        bucket = [];
        shortWordsByLength.set(clean.length, bucket);
      }
      bucket.push(clean);
    }
  }
}

export function isValidEnglishWord(word: string): boolean {
  const clean = word.trim().toLowerCase();
  return wordSet.has(clean);
}

export function getWordsOfLength(len: number): string[] {
  return shortWordsByLength.get(len) ?? [];
}

export const CONTEXTO_WORD_POOLS: Record<'Everyday' | 'Academic' | 'Literary', string[]> = {
  Everyday: [
    'ocean', 'library', 'compass', 'lantern', 'bridge', 'harvest', 'kitchen', 'bicycle',
    'garden', 'thunder', 'mirror', 'blanket', 'station', 'anchor', 'orchard', 'backpack',
    'candle', 'feast', 'meadow', 'window', 'journal', 'market', 'island', 'sunrise',
    'guitar', 'village', 'museum', 'ticket', 'pencil', 'canyon', 'feather', 'whisper',
  ],
  Academic: [
    'hypothesis', 'syntax', 'ecosystem', 'gravity', 'metaphor', 'democracy', 'catalyst',
    'archive', 'spectrum', 'velocity', 'narrative', 'symmetry', 'horizon', 'evolution',
    'inference', 'dialect', 'strategy', 'balance', 'evidence', 'structure', 'criterion',
    'context', 'parallel', 'principle', 'synthesis', 'analysis', 'sequence', 'pattern',
  ],
  Literary: [
    'solitude', 'labyrinth', 'odyssey', 'twilight', 'reverie', 'silhouette', 'epilogue',
    'protagonist', 'allegory', 'melody', 'chronicle', 'elegy', 'cascade', 'sanctuary',
    'wanderlust', 'ember', 'tempest', 'vignette', 'tapestry', 'sonnet', 'threshold',
    'echo', 'heritage', 'beacon', 'mirage', 'paradox', 'prologue', 'serenity',
  ],
};

export function pickRandomContextoWord(tier: 'Everyday' | 'Academic' | 'Literary' = 'Everyday'): string {
  const pool = CONTEXTO_WORD_POOLS[tier] ?? CONTEXTO_WORD_POOLS.Everyday;
  return pool[Math.floor(Math.random() * pool.length)];
}
