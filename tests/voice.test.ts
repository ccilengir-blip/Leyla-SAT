import { describe, expect, it } from 'vitest';
import { speakMath, toSpokenScript, VOICE } from '../src/engine/voice';

describe('voice', () => {
  it('uses Julian on Eleven v4 for every session', () => {
    expect(VOICE.name).toBe('Julian');
    expect(VOICE.model).toBe('elevenlabs_v4');
  });

  it('reads math the way a person says it', () => {
    expect(speakMath('2x + 6 = 14')).toBe('2 x plus 6 equals 14');
    expect(speakMath('x - 3 = -5')).toBe('x minus 3 equals negative 5');
    expect(speakMath('x^2 \\le -1')).toBe('x squared is less than or equal to negative 1');
    expect(speakMath('3(x+1)')).toBe('3 times x plus 1');
    expect(speakMath('\\frac')).not.toContain('\\');
    expect(speakMath('y = 4x/2')).toBe('y equals 4 x over 2');
    expect(speakMath('25\\%')).toBe('25 percent');
  });

  it('only changes the math, not the words of the note', () => {
    const note = 'B subtracts 2 instead of dividing by 2. Since $2x = 8$, divide both sides by 2: $x = 4$.';
    expect(toSpokenScript(note)).toBe(
      'B subtracts 2 instead of dividing by 2. Since 2 x equals 8, divide both sides by 2: x equals 4.',
    );
  });
});
