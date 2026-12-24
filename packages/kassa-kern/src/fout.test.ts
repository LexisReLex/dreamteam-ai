import { describe, expect, test } from 'vitest';
import { FOUT_CODES, KassaFout } from './fout';

describe('KassaFout', () => {
  test('draagt een code en een Nederlandse standaardmelding', () => {
    const fout = new KassaFout('ONGELDIG_BEDRAG');

    expect(fout).toBeInstanceOf(Error);
    expect(fout.name).toBe('KassaFout');
    expect(fout.code).toBe('ONGELDIG_BEDRAG');
    expect(fout.message).toBe('Het bedrag is ongeldig.');
    expect(fout.reden).toBeUndefined();
  });

  test('bewaart de reden voor de ontwikkelaar', () => {
    const fout = new KassaFout('KORTINGSCODE_ONGELDIG', 'VERLOPEN');

    expect(fout.reden).toBe('VERLOPEN');
  });

  test('heeft voor elke code een eigen melding', () => {
    const meldingen = FOUT_CODES.map((code) => new KassaFout(code).message);

    expect(meldingen.every((m) => m.length > 0)).toBe(true);
    expect(new Set(meldingen).size).toBe(FOUT_CODES.length);
  });
});
