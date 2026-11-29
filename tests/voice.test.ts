import { describe, expect, it } from 'vitest';
import { audioUrlFor, speakMath, toSpokenScript, VOICE } from '../src/engine/voice';

describe('voice', () => {
  it('uses Julian on Eleven v4 for every session', () => {
    expect(VOICE.name).toBe('Julian');
    expect(VOICE.model).toBe('elevenlabs_v4');
  });

  it('reads math the way a person says it', () => {
    expect(speakMath('2x + 6 = 14')).toBe('2 x plus 6 equals 14');
    expect(speakMath('x - 3 = -5')).toBe('x minus 3 equals negative 5');
    expect(speakMath('x^2 \\le -1')).toBe('x squared is less than or equal to negative 1');
    expect(speakMath('3(x+1)')).toBe('3 times the quantity x plus 1');
    expect(speakMath('-\\frac{17}{3}')).toBe('negative 17 over 3');
    expect(speakMath('\\frac{2x - 1}{3}')).toBe('the quantity 2 x minus 1, over 3');
    expect(speakMath('f(5) = 3')).toBe('f of 5 equals 3');
    expect(speakMath('\\ell')).toBe('l');
    expect(speakMath('(0, 6)')).toBe('0 comma 6');
    expect(speakMath('(40, 20{,}000)')).toBe('40 comma 20,000');
    expect(speakMath('20a \\leq 100')).toBe('20 a is less than or equal to 100');
    expect(speakMath('\\frac{1}{-2}')).toBe('1 over negative 2');
    expect(speakMath('(k+7, -15)')).toBe('k plus 7 comma negative 15');
    expect(speakMath('(0.04)(24)')).toBe('0.04 times 24');
    expect(speakMath('\\frac{15{,}000}{20}')).toBe('15,000 over 20');
    expect(speakMath('\\frac')).not.toContain('\\');
    expect(speakMath('y = 4x/2')).toBe('y equals 4 x over 2');
    expect(speakMath('25\\%')).toBe('25 percent');
  });

  it('keeps escaped dollar signs as money', () => {
    expect(toSpokenScript('She spent $\\$86$ and $\\$166$, so $4x + 2y = 86$.')).toBe('She spent $86 and $166, so 4 x plus 2 y equals 86.');
  });

  it('only changes the math, not the words of the note', () => {
    const note = 'B subtracts 2 instead of dividing by 2. Since $2x = 8$, divide both sides by 2: $x = 4$.';
    expect(toSpokenScript(note)).toBe(
      'B subtracts 2 instead of dividing by 2. Since 2 x equals 8, divide both sides by 2: x equals 4.',
    );
  });
});

describe('voice-over lookup', () => {
  const q = {
    explanations: { A: 'note a', C: 'note c' },
    explanationAudio: { A: { url: 'https://x.test/a.mp3', v: 1 }, C: { url: 'https://x.test/c.mp3', v: 0 } },
  };
  it('plays the recording for her choice', () => expect(audioUrlFor(q, 'A')).toBe('https://x.test/a.mp3'));
  it('skips recordings made with old voice settings', () => expect(audioUrlFor(q, 'C')).toBeNull());
  it('has nothing for a choice without a note', () => expect(audioUrlFor(q, 'D')).toBeNull());
  it('uses the default note for grid-ins', () => {
    expect(audioUrlFor({ explanations: { default: 'n' }, explanationAudio: { default: { url: 'https://x.test/d.mp3', v: 1 } } }, '7'))
      .toBe('https://x.test/d.mp3');
  });
});
