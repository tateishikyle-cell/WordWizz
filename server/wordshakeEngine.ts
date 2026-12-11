const WORD_SHAKE_CONSONANT_BAG =
  'BBCCDDDDFFGGGHHJKLLLLMMMNNNNNNPPQRRRRRRSSSSSSTTTTTTVWWXYYZ';
const WORD_SHAKE_VOWEL_BAG = 'AAAAAAAAAEEEEEEEEEEEEIIIIIIIIIOOOOOOOOUUUU';

export function generateWordshakeGrid(): string[] {
  const vowelCount = 5 + Math.floor(Math.random() * 3); // 5 to 7 vowels out of 16 tiles
  const letters: string[] = [];

  for (let i = 0; i < vowelCount; i++) {
    letters.push(
      WORD_SHAKE_VOWEL_BAG[Math.floor(Math.random() * WORD_SHAKE_VOWEL_BAG.length)]
    );
  }
  while (letters.length < 16) {
    letters.push(
      WORD_SHAKE_CONSONANT_BAG[Math.floor(Math.random() * WORD_SHAKE_CONSONANT_BAG.length)]
    );
  }

  for (let i = letters.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [letters[i], letters[j]] = [letters[j], letters[i]];
  }
  return letters;
}

export function canBuildWordFromGrid(grid: string[], rawWord: string): boolean {
  const clean = rawWord.trim().toUpperCase();
  if (!/^[A-Z]{3,16}$/.test(clean)) return false;

  const available = new Map<string, number>();
  for (const ch of grid) {
    const upper = ch.trim().toUpperCase();
    available.set(upper, (available.get(upper) ?? 0) + 1);
  }

  for (const ch of clean) {
    const left = available.get(ch) ?? 0;
    if (left <= 0) return false;
    available.set(ch, left - 1);
  }

  return true;
}

export function scoreWordshakeWord(word: string): number {
  const len = word.trim().length;
  if (len < 3) return 0;
  if (len === 3) return 3;
  if (len === 4) return 4;
  if (len === 5) return 6;
  if (len === 6) return 8;
  if (len === 7) return 10;
  return 12 + (len - 8) * 3;
}
