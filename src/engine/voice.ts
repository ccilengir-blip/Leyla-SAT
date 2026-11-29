/**
 * Voice-over for wrong-answer explanations.
 *
 * Cengiz chose Julian (2026-11-29) for every session. Keep one voice and one set of settings so
 * Leyla always hears the same tutor. Audio is generated once per note through Higgsfield
 * (ElevenLabs Eleven v4) and cached; it is never generated live during a session.
 */
export const VOICE = {
  provider: 'higgsfield',
  model: 'elevenlabs_v4',
  name: 'Julian',
  voiceType: 'preset',
  voiceId: '95429266-c0ac-4137-a209-63b8812b0f23',
  // Cengiz compared 0.35 (more expressive) with 0.5 (steadier) and chose 0.5 on 2026-11-29.
  // similarity_boost keeps it recognisably the same voice every time.
  stability: 0.5,
  similarityBoost: 0.8,
} as const;

/** Bump when VOICE or toSpokenScript changes, so cached audio is regenerated. */
export const VOICE_VERSION = 1;

const SYMBOLS: [RegExp, string][] = [
  // A minus sign at the start or right after another operator is a negative sign.
  [/(^|[=(+<>,≤≥≠]|\\leq?|\\geq?|\\neq?|\bcomma|\bover)(\s*)[−-]\s*/g, '$1$2negative '],
  [/\\leq?|≤|<=/g, ' is less than or equal to '],
  [/\\geq?|≥|>=/g, ' is greater than or equal to '],
  [/\\neq?|≠|!=/g, ' does not equal '],
  [/</g, ' is less than '],
  [/>/g, ' is greater than '],
  [/=/g, ' equals '],
  [/\+/g, ' plus '],
  [/(\S)\s*[−-]\s*(?=\S)/g, '$1 minus '],
  [/\\times|×|\\cdot|·|\*/g, ' times '],
  [/÷|\//g, ' over '],
  [/\^2\b|²/g, ' squared'],
  [/\^3\b|³/g, ' cubed'],
  [/\^\{?(\w+)\}?/g, ' to the power of $1'],
  [/\\sqrt\{([^}]*)\}|√\(?([^)\s]*)\)?/g, ' the square root of $1$2'],
  [/\\%|%/g, ' percent'],
  [/\\pi|π/g, ' pi'],
  [/[(){}\\]/g, ' '],
];

/** Reads one piece of `$...$` math the way a tutor would say it aloud. */
export function speakMath(math: string): string {
  let s = math.trim()
    .replace(/\{,\}/g, ',') // 15{,}000 -> 15,000
    .replace(/\\(left|right)\b/g, '')
    .replace(/\\text\{([^}]*)\}/g, ' $1 ')
    .replace(/\\ell\b/g, 'l')
    .replace(/_\{?(\w+)\}?/g, ' $1');
  // \frac{a}{b} -> "a over b" ("the quantity a, over b" when a has several terms), innermost first.
  const term = (t: string) => (/[+\-−]/.test(t.trim().slice(1)) ? `the quantity ${t.trim()},` : t.trim());
  for (let i = 0; i < 5 && /\\d?frac/.test(s); i++) {
    s = s.replace(/\\d?frac\{([^{}]*)\}\{([^{}]*)\}/g, (_, n: string, d: string) => ` ${term(n)} over ${d.trim()} `);
  }
  // (0, 6) -> 0 comma 6;  (0.04)(24) -> 0.04 times 24
  s = s
    .replace(/\(\s*((?:[^(),]|,(?=\d{3}\b))+?)\s*,\s*((?:[^(),]|,(?=\d{3}\b))+?)\s*\)/g, ' $1 comma $2 ')
    .replace(/\)\s*\(/g, ') times (');
  // f(5) -> f of 5;  3(x+1) -> 3 times the quantity x+1;  2x -> 2 x
  s = s
    .replace(/\b([a-zA-Z])\(/g, '$1 of (')
    .replace(/(\d)\s*\(([^()]*[+\-−][^()]*)\)/g, '$1 times the quantity $2')
    .replace(/(\d)\s*\(/g, '$1 times (')
    .replace(/(\d)([a-zA-Z])/g, '$1 $2');
  for (const [re, word] of SYMBOLS) s = s.replace(re, word);
  return s.replace(/\s+/g, ' ').trim();
}

/**
 * Turns a written explanation note into the script the voice reads.
 * It only changes how math is said, never what the note says, so the narration
 * stays a restatement of the official rationale.
 */
export function toSpokenScript(note: string): string {
  const DOLLAR = '\u0000'; // an escaped \$ is a currency sign, not a math delimiter
  return note
    .replace(/\\\$/g, DOLLAR)
    .replace(/\$([^$]+)\$/g, (_, m: string) => speakMath(m))
    .replace(new RegExp(DOLLAR, 'g'), '$')
    .replace(/\s+([,.;:?])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Which explanation note she sees for a response: the one for her choice, else the grid-in default. */
export function noteKeyFor(explanations: Record<string, string>, response: string): string | null {
  if (explanations[response] !== undefined) return response;
  if (explanations['default'] !== undefined) return 'default';
  return null;
}

/** The voice-over URL for that note, if it was recorded with the current voice settings. */
export function audioUrlFor(
  q: { explanations: Record<string, string>; explanationAudio: Record<string, { url: string; v: number }> },
  response: string,
): string | null {
  const key = noteKeyFor(q.explanations, response);
  const a = key ? q.explanationAudio[key] : undefined;
  return a && a.v === VOICE_VERSION ? a.url : null;
}
