const CONSONANTS: Record<string, string> = {
  'ক': 'k',
  'খ': 'kh',
  'গ': 'g',
  'ঘ': 'gh',
  'ঙ': 'ng',
  'চ': 'ch',
  'ছ': 'ch',
  'জ': 'j',
  'ঝ': 'jh',
  'ঞ': 'n',
  'ট': 't',
  'ঠ': 'th',
  'ড': 'd',
  'ঢ': 'dh',
  'ণ': 'n',
  'ত': 't',
  'থ': 'th',
  'দ': 'd',
  'ধ': 'dh',
  'ন': 'n',
  'প': 'p',
  'ফ': 'f',
  'ব': 'b',
  'ভ': 'bh',
  'ম': 'm',
  'য': 'j',
  'র': 'r',
  'ল': 'l',
  'শ': 'sh',
  'ষ': 'sh',
  'স': 's',
  'হ': 'h',
  'ড়': 'r',
  'ঢ়': 'r',
  'য়': 'y',
  'ৎ': 't',
  'ং': 'ng',
  'ঃ': '',
  'ঁ': '',
};

const INDEPENDENT_VOWELS: Record<string, string> = {
  'অ': 'a',
  'আ': 'a',
  'ই': 'i',
  'ঈ': 'i',
  'উ': 'u',
  'ঊ': 'u',
  'ঋ': 'ri',
  'এ': 'e',
  'ঐ': 'oi',
  'ও': 'o',
  'ঔ': 'ou',
};

const VOWEL_SIGNS: Record<string, string> = {
  'া': 'a',
  'ি': 'i',
  'ী': 'i',
  'ু': 'u',
  'ূ': 'u',
  'ৃ': 'ri',
  'ে': 'e',
  'ৈ': 'oi',
  'ো': 'o',
  'ৌ': 'ou',
};

const HASANT = '্';

/**
 * Transliterates Bangla Unicode text into an approximate Romanized string.
 */
export function banglaToLatin(input: string): string {
  const normalized = input
    .normalize('NFC')
    .replace(/ড\u09BC/g, 'ড়')
    .replace(/ঢ\u09BC/g, 'ঢ়')
    .replace(/য\u09BC/g, 'য়')
    .replace(/[\u200C\u200D]/g, '')
    // Separate common Bangla honorifics/prefixes when concatenated without a space (e.g. মোঃমোসলেউদ্দিন)
    .replace(/(মোঃ|মো:|এ\.এইচ\.এম|এ\.কে\.এম|এস\.এম\.?)/g, ' $1 ');

  const chars = Array.from(normalized);
  let out = '';

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];

    if (ch === 'ক' && chars[i + 1] === HASANT && chars[i + 2] === 'ষ') {
      out += i === 0 || chars[i - 1] === ' ' ? 'kh' : 'kkh';
      i += 2;
      if (chars[i + 1] && VOWEL_SIGNS[chars[i + 1]]) {
        out += VOWEL_SIGNS[chars[i + 1]];
        i += 1;
      }
      continue;
    }

    if (ch === 'জ' && chars[i + 1] === HASANT && chars[i + 2] === 'ঞ') {
      out += 'g';
      i += 2;
      continue;
    }

    if (INDEPENDENT_VOWELS[ch] !== undefined) {
      out += INDEPENDENT_VOWELS[ch];
      continue;
    }

    if (VOWEL_SIGNS[ch] !== undefined) {
      out += VOWEL_SIGNS[ch];
      continue;
    }

    if (ch === HASANT) {
      continue;
    }

    if (CONSONANTS[ch] !== undefined) {
      if (chars[i + 1] === HASANT && chars[i + 2] === 'য') {
        out += CONSONANTS[ch];
        i += 2;
        if (chars[i + 1] === 'া') {
          out += 'a';
          i += 1;
        } else if (!chars[i + 1] || !VOWEL_SIGNS[chars[i + 1]]) {
          out += 'e';
        }
        continue;
      }

      out += CONSONANTS[ch];

      const next = chars[i + 1];
      const hasVowelSign = Boolean(next && VOWEL_SIGNS[next]);
      const isConjunct = next === HASANT;
      const isModifier = next === 'ং' || next === 'ঃ' || next === 'ঁ';
      const isWordEnd = !next || /[\s.,()\-/:]/.test(next);

      if (
        !hasVowelSign &&
        !isConjunct &&
        !isModifier &&
        !isWordEnd &&
        ch !== 'ং' &&
        ch !== 'ঃ' &&
        ch !== 'ঁ' &&
        ch !== 'ৎ'
      ) {
        out += 'a';
      }
      continue;
    }

    out += ch;
  }

  return out;
}

function phoneticCanonical(latin: string): string {
  return latin
    .toLowerCase()
    .replace(/\b(md|mohd|mohammad|mohammed|muhammad|muhammed|mo)\b/g, 'md')
    .replace(/bhuiyan|bhuyan|vuiyan|vuyan/g, 'buiya')
    .replace(/ph/g, 'f')
    .replace(/bh/g, 'b')
    .replace(/v/g, 'b')
    .replace(/sh/g, 's')
    .replace(/ch/g, 'c')
    .replace(/kh/g, 'k')
    .replace(/gh/g, 'g')
    .replace(/th/g, 't')
    .replace(/dh/g, 'd')
    .replace(/jh/g, 'j')
    .replace(/z/g, 'j')
    .replace(/q/g, 'k')
    .replace(/w/g, 'o')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/ou/g, 'o')
    .replace(/oi/g, 'o')
    .replace(/([a-z])\1+/g, '$1')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function wordSkeleton(word: string): string {
  if (word.length <= 2) return word;
  const startsWithVowel = /^[aeiouy]/.test(word);
  // Strip vowels & y glide & silent interior 'h' so consonant skeleton matches across spelling variants
  const consonantsOnly = word
    .replace(/^[aeiouy]+/, '')
    .replace(/[aeiouy]/g, '')
    .replace(/(?!^)h/g, '');
  const prefix = startsWithVowel ? '@' : '';
  return prefix + (consonantsOnly || word[0]);
}

function normalizeYi(word: string): string {
  return word.replace(/[yi]+/g, 'i');
}

export function buildSearchIndex(name: string): {
  rawLower: string;
  latinCanonical: string;
  canonicalWords: string[];
  skeletonWords: string[];
} {
  const rawLower = name.toLowerCase().trim();
  const latin = banglaToLatin(name);
  const latinCanonical = phoneticCanonical(latin);
  const canonicalWords = latinCanonical.split(' ').filter(Boolean);
  const skeletonWords = canonicalWords.map(wordSkeleton);
  return {
    rawLower,
    latinCanonical,
    canonicalWords,
    skeletonWords,
  };
}

export function getNameMatchScore(name: string, query: string): number {
  const trimmed = query.trim();
  if (!trimmed) return 1;

  const index = buildSearchIndex(name);
  const queryLower = trimmed.toLowerCase();

  let score = 0;

  // 1. Direct substring match
  if (index.rawLower.includes(queryLower)) {
    score = Math.max(score, 100);
  }

  // 2. Canonical phonetic substring match
  const qLatin = banglaToLatin(trimmed);
  const qCanonical = phoneticCanonical(qLatin);
  if (!qCanonical) return score;

  const qCompact = normalizeYi(qCanonical.replace(/\s+/g, ''));
  const targetCompact = normalizeYi(index.latinCanonical.replace(/\s+/g, ''));
  if (qCompact.length >= 3 && targetCompact.includes(qCompact)) {
    score = Math.max(score, 85);
  }

  // 3. Word-by-word prefix/skeleton matching
  const qWords = qCanonical.split(' ').filter(Boolean);
  if (qWords.length === 0) return score;

  let totalWordScore = 0;
  for (const qw of qWords) {
    if (
      qw === 'md' &&
      (index.rawLower.includes('মোঃ') ||
        index.rawLower.includes('মো:') ||
        index.canonicalWords.includes('md'))
    ) {
      totalWordScore += 50;
      continue;
    }

    const qSkel = wordSkeleton(qw);
    const qNoY = normalizeYi(qw);
    let bestForWord = 0;

    for (let idx = 0; idx < index.canonicalWords.length; idx++) {
      const tw = index.canonicalWords[idx];
      const twNoY = normalizeYi(tw);
      if (twNoY === qNoY) {
        bestForWord = Math.max(bestForWord, 95);
      } else if (twNoY.startsWith(qNoY)) {
        bestForWord = Math.max(bestForWord, 80);
      } else if (twNoY.includes(qNoY)) {
        bestForWord = Math.max(bestForWord, 60);
      } else {
        const tSkel = index.skeletonWords[idx];
        if (tSkel && qSkel && tSkel.startsWith(qSkel)) {
          const sameFirstVowel = twNoY[1] && qNoY[1] && twNoY[1] === qNoY[1];
          bestForWord = Math.max(bestForWord, tSkel === qSkel ? 50 : sameFirstVowel ? 35 : 20);
        }
      }
    }

    if (bestForWord === 0) {
      return score;
    }
    totalWordScore += bestForWord;
  }

  return Math.max(score, Math.round(totalWordScore / qWords.length));
}

export function matchesNameQuery(name: string, query: string): boolean {
  return getNameMatchScore(name, query) > 0;
}
