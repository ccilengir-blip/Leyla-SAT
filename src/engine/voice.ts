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
  // Lower stability lets the voice vary pitch and pace like a person talking; 0.35 tested best
  // against 0.5 (flatter). similarity_boost keeps it recognisably the same voice every time.
  stability: 0.35,
  similarityBoost: 0.8,
} as const;

/** Bump when VOICE or toSpokenScript changes, so cached audio is regenerated. */
export const VOICE_VERSION = 1;

const SYMBOLS: [RegExp, string][] = [
  // A minus sign at the start or right after another operator is a negative sign.
  [/(^|[=(+<>,≤≥≠]|\\le|\\ge|\\neq?)(\s*)[−-]\s*/g, '$1$2negative '],
  [/\\le|≤|<=/g, ' is less than or equal to '],
  [/\\ge|≥|>=/g, ' is greater than or equal to '],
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
  let s = math.trim();
  // 2x -> 2 x, 3(x+1) -> 3 times (x+1)
  s = s.replace(/(\d)([a-zA-Z])/g, '$1 $2').replace(/(\d)\s*\(/g, '$1 times (');
  for (const [re, word] of SYMBOLS) s = s.replace(re, word);
  return s.replace(/\s+/g, ' ').trim();
}

/**
 * Turns a written explanation note into the script the voice reads.
 * It only changes how math is said, never what the note says, so the narration
 * stays a restatement of the official rationale.
 */
export function toSpokenScript(note: string): string {
  return note
    .replace(/\$([^$]+)\$/g, (_, m: string) => speakMath(m))
    .replace(/\s+([,.;:?])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}
