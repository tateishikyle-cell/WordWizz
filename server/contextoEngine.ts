import { CONTEXTO_WORD_POOLS, isValidEnglishWord } from './dictionary.ts';

// Thematic clusters used for deterministic non-AI semantic proximity scoring & hints
const SEMANTIC_CLUSTERS: Record<string, string[]> = {
  water: [
    'ocean', 'sea', 'wave', 'tide', 'shore', 'coast', 'island', 'anchor', 'harbor', 'boat',
    'ship', 'sail', 'river', 'lake', 'stream', 'rain', 'water', 'marine', 'coral', 'beach',
    'current', 'voyage', 'lighthouse', 'compass', 'cascade', 'flood', 'brook', 'pond',
  ],
  light: [
    'lantern', 'candle', 'flame', 'fire', 'ember', 'spark', 'glow', 'shine', 'beam', 'beacon',
    'sun', 'sunrise', 'sunset', 'twilight', 'dawn', 'dusk', 'lamp', 'torch', 'bright', 'shadow',
    'silhouette', 'mirage', 'star', 'moon', 'ray', 'warmth', 'radiance', 'glimmer',
  ],
  books: [
    'library', 'book', 'novel', 'chapter', 'page', 'story', 'journal', 'diary', 'archive',
    'author', 'writer', 'poem', 'sonnet', 'prologue', 'epilogue', 'narrative', 'allegory',
    'metaphor', 'vignette', 'chronicle', 'elegy', 'protagonist', 'syntax', 'dialect', 'context',
    'pencil', 'ink', 'paper', 'letter', 'word', 'vocabulary', 'reading', 'literature',
  ],
  nature: [
    'garden', 'orchard', 'meadow', 'forest', 'tree', 'leaf', 'flower', 'seed', 'harvest',
    'soil', 'mountain', 'canyon', 'valley', 'hill', 'ecosystem', 'wind', 'breeze', 'thunder',
    'storm', 'tempest', 'sky', 'cloud', 'horizon', 'earth', 'feather', 'bird', 'wild',
  ],
  travel: [
    'bridge', 'station', 'ticket', 'bicycle', 'train', 'road', 'path', 'journey', 'odyssey',
    'compass', 'map', 'backpack', 'trail', 'village', 'market', 'city', 'threshold', 'horizon',
    'wanderlust', 'explore', 'route', 'adventure', 'distance', 'border', 'avenue', 'port',
  ],
  home: [
    'kitchen', 'blanket', 'window', 'door', 'table', 'chair', 'feast', 'bread', 'cup',
    'room', 'house', 'hearth', 'mirror', 'museum', 'sanctuary', 'shelter', 'comfort', 'roof',
  ],
  music: [
    'guitar', 'melody', 'song', 'harmony', 'rhythm', 'echo', 'whisper', 'voice', 'sound',
    'note', 'chord', 'instrument', 'piano', 'violin', 'chorus', 'tune', 'silence', 'hum',
  ],
  science: [
    'hypothesis', 'gravity', 'spectrum', 'velocity', 'catalyst', 'evolution', 'symmetry',
    'inference', 'evidence', 'structure', 'criterion', 'principle', 'synthesis', 'analysis',
    'sequence', 'pattern', 'balance', 'strategy', 'theory', 'experiment', 'atom', 'energy',
  ],
  mind: [
    'solitude', 'reverie', 'serenity', 'thought', 'memory', 'dream', 'wonder', 'curiosity',
    'peace', 'quiet', 'calm', 'reflection', 'paradox', 'wisdom', 'idea', 'heritage', 'hope',
    'labyrinth', 'mystery', 'tapestry', 'truth', 'logic', 'reason',
  ],
};

// Build reverse index: word -> set of cluster names
const wordClusters = new Map<string, Set<string>>();
for (const [cluster, words] of Object.entries(SEMANTIC_CLUSTERS)) {
  for (const w of words) {
    let set = wordClusters.get(w);
    if (!set) {
      set = new Set();
      wordClusters.set(w, set);
    }
    set.add(cluster);
  }
}

function getBigrams(word: string): Set<string> {
  const padded = `_${word}_`;
  const bigrams = new Set<string>();
  for (let i = 0; i < padded.length - 1; i++) {
    bigrams.add(padded.slice(i, i + 2));
  }
  return bigrams;
}

function lexicalSimilarity(a: string, b: string): number {
  const biA = getBigrams(a);
  const biB = getBigrams(b);
  let overlap = 0;
  for (const bg of biA) {
    if (biB.has(bg)) overlap += 1;
  }
  const union = biA.size + biB.size - overlap;
  const jaccard = union > 0 ? overlap / union : 0;

  let prefixLen = 0;
  const maxCheck = Math.min(a.length, b.length, 4);
  for (let i = 0; i < maxCheck; i++) {
    if (a[i] === b[i]) prefixLen += 1;
    else break;
  }
  const prefixBonus = prefixLen * 0.06;

  const lenDiff = Math.abs(a.length - b.length);
  const lenScore = Math.max(0, 1 - lenDiff / 10) * 0.15;

  return Math.min(0.68, jaccard * 0.72 + prefixBonus + lenScore);
}

function deterministicOffset(word: string, target: string, mod: number): number {
  const combined = `${word}:${target}`;
  let hash = 0;
  for (let i = 0; i < combined.length; i++) {
    hash = (hash * 31 + combined.charCodeAt(i)) % 9973;
  }
  return hash % mod;
}

export function scoreContextoGuess(
  guessInput: string,
  targetInput: string
): {
  word: string;
  rank: number;
  similarity: number;
  tier: 'Exact' | 'Very Close' | 'Warm' | 'Distant';
} {
  const guess = guessInput.trim().toLowerCase();
  const target = targetInput.trim().toLowerCase();

  if (guess === target) {
    return { word: guess, rank: 1, similarity: 1, tier: 'Exact' };
  }

  const guessSets = wordClusters.get(guess);
  const targetSets = wordClusters.get(target);

  let sharedClusters = 0;
  let sameClusterList: string[] = [];
  if (guessSets && targetSets) {
    for (const c of targetSets) {
      if (guessSets.has(c)) {
        sharedClusters += 1;
        sameClusterList = SEMANTIC_CLUSTERS[c] || [];
      }
    }
  }

  const lex = lexicalSimilarity(guess, target);
  let sim = lex;

  if (sharedClusters > 0) {
    // Check index distance inside the shared semantic cluster
    const tIdx = sameClusterList.indexOf(target);
    const gIdx = sameClusterList.indexOf(guess);
    const idxDist = tIdx >= 0 && gIdx >= 0 ? Math.abs(tIdx - gIdx) : 12;
    const closenessBonus = Math.max(0, 1 - idxDist / Math.max(10, sameClusterList.length));
    sim = Math.min(0.94, 0.74 + sharedClusters * 0.07 + closenessBonus * 0.12 + lex * 0.08);
  } else if (guess.includes(target) || target.includes(guess)) {
    sim = Math.max(sim, 0.76);
  }

  let rank: number;
  if (sim >= 0.84) {
    rank = 2 + Math.round(((0.95 - Math.min(0.95, sim)) / 0.11) * 18) + deterministicOffset(guess, target, 4);
  } else if (sim >= 0.72) {
    rank = 22 + Math.round(((0.84 - sim) / 0.12) * 95) + deterministicOffset(guess, target, 10);
  } else if (sim >= 0.48) {
    rank = 125 + Math.round(((0.72 - sim) / 0.24) * 320) + deterministicOffset(guess, target, 20);
  } else if (sim >= 0.26) {
    rank = 460 + Math.round(((0.48 - sim) / 0.22) * 1400) + deterministicOffset(guess, target, 40);
  } else {
    rank = 1900 + Math.round(((0.26 - Math.max(0, sim)) / 0.26) * 5200) + deterministicOffset(guess, target, 80);
  }

  rank = Math.max(2, rank);
  const tier = rank <= 60 ? 'Very Close' : rank <= 450 ? 'Warm' : 'Distant';
  return { word: guess, rank, similarity: Number(sim.toFixed(4)), tier };
}

export function pickContextoHintWord(
  targetWord: string,
  alreadyGuessed: string[]
): string {
  const target = targetWord.trim().toLowerCase();
  const excluded = new Set(alreadyGuessed.map((w) => w.toLowerCase()));
  excluded.add(target);

  const candidates: string[] = [];
  const targetSets = wordClusters.get(target);
  if (targetSets) {
    for (const c of targetSets) {
      for (const w of SEMANTIC_CLUSTERS[c] || []) {
        if (!excluded.has(w) && isValidEnglishWord(w)) {
          candidates.push(w);
        }
      }
    }
  }

  // Fallback to same-tier pool or shared prefix/letter English words if custom word isn't in a cluster
  if (candidates.length === 0) {
    const allPoolWords = [
      ...CONTEXTO_WORD_POOLS.Everyday,
      ...CONTEXTO_WORD_POOLS.Academic,
      ...CONTEXTO_WORD_POOLS.Literary,
      ...Object.values(SEMANTIC_CLUSTERS).flat(),
    ];
    const scored = allPoolWords
      .filter((w) => !excluded.has(w) && isValidEnglishWord(w))
      .map((w) => ({ w, lex: lexicalSimilarity(w, target) }))
      .sort((a, b) => b.lex - a.lex);
    for (const item of scored.slice(0, 8)) {
      candidates.push(item.w);
    }
  }

  if (candidates.length === 0) {
    throw new Error('No fresh hint words remain for this puzzle.');
  }

  // Prefer words that score closest to the target
  const rankedCandidates = candidates
    .map((w) => ({ w, r: scoreContextoGuess(w, target).rank }))
    .sort((a, b) => a.r - b.r);

  const topSlice = rankedCandidates.slice(0, Math.min(4, rankedCandidates.length));
  return topSlice[Math.floor(Math.random() * topSlice.length)].w;
}
