import { describe, expect, test } from 'vitest';
import { btwOverzicht, splitsBtw, splitsRegelsBtw } from './btw';

describe('splitsBtw', () => {
  test('12100 incl HOOG geeft 10000 en 2100', () => {
    expect(splitsBtw(12100, 'HOOG', 'INCL')).toEqual({
      exclCenten: 10000,
      btwCenten: 2100,
      inclCenten: 12100,
    });
  });

  test('10900 incl LAAG geeft 10000 en 900', () => {
    expect(splitsBtw(10900, 'LAAG', 'INCL')).toEqual({
      exclCenten: 10000,
      btwCenten: 900,
      inclCenten: 10900,
    });
  });

  test('2995 incl HOOG geeft 2475 en 520', () => {
    expect(splitsBtw(2995, 'HOOG', 'INCL')).toEqual({
      exclCenten: 2475,
      btwCenten: 520,
      inclCenten: 2995,
    });
  });

  test('rekent excl met 21% en 9%', () => {
    expect(splitsBtw(10000, 'HOOG', 'EXCL')).toEqual({
      exclCenten: 10000,
      btwCenten: 2100,
      inclCenten: 12100,
    });
    expect(splitsBtw(10000, 'LAAG', 'EXCL').inclCenten).toBe(10900);
  });

  test('rondt een halve cent omhoog', () => {
    expect(splitsBtw(50, 'HOOG', 'EXCL').btwCenten).toBe(11);
    expect(splitsBtw(150, 'LAAG', 'EXCL').btwCenten).toBe(14);
  });

  test.each(['NUL', 'VRIJ'] as const)('%s geeft 0 btw', (tarief) => {
    expect(splitsBtw(5000, tarief, 'INCL')).toEqual({
      exclCenten: 5000,
      btwCenten: 0,
      inclCenten: 5000,
    });
    expect(splitsBtw(5000, tarief, 'EXCL').btwCenten).toBe(0);
  });

  test.each([-1, 0.5])('weigert bedrag %s', (bedrag) => {
    expect(() => splitsBtw(bedrag, 'HOOG', 'INCL')).toThrowError(
      expect.objectContaining({ code: 'ONGELDIG_BEDRAG' }),
    );
  });
});

describe('btwOverzicht', () => {
  test('groepeert per tarief in vaste volgorde', () => {
    const regels = Object.freeze([
      { bedragCenten: 100, btwTarief: 'VRIJ' as const },
      { bedragCenten: 200, btwTarief: 'NUL' as const },
      { bedragCenten: 10900, btwTarief: 'LAAG' as const },
      { bedragCenten: 12100, btwTarief: 'HOOG' as const },
    ]);

    expect(btwOverzicht(regels, 'INCL')).toEqual([
      { tarief: 'HOOG', grondslagCenten: 10000, btwCenten: 2100, inclCenten: 12100 },
      { tarief: 'LAAG', grondslagCenten: 10000, btwCenten: 900, inclCenten: 10900 },
      { tarief: 'NUL', grondslagCenten: 200, btwCenten: 0, inclCenten: 200 },
      { tarief: 'VRIJ', grondslagCenten: 100, btwCenten: 0, inclCenten: 100 },
    ]);
  });

  test('rekent de btw over de som, niet per regel', () => {
    const regels = [1, 1, 1].map(() => ({ bedragCenten: 2, btwTarief: 'HOOG' as const }));

    // per regel: 3 x round(0,42) = 0; over de som: round(1,26) = 1
    expect(btwOverzicht(regels, 'EXCL')[0]?.btwCenten).toBe(1);
  });

  test('is leeg zonder regels', () => {
    expect(btwOverzicht([], 'INCL')).toEqual([]);
  });
});

describe('splitsRegelsBtw', () => {
  test('verdeelt de btw van het tarief zodat de regels optellen tot het overzicht', () => {
    const regels = [
      { bedragCenten: 2, btwTarief: 'HOOG' as const },
      { bedragCenten: 100, btwTarief: 'LAAG' as const },
      { bedragCenten: 2, btwTarief: 'HOOG' as const },
      { bedragCenten: 2, btwTarief: 'HOOG' as const },
    ];

    expect(splitsRegelsBtw(regels, 'EXCL')).toEqual([
      { exclCenten: 2, btwCenten: 1, inclCenten: 3 },
      { exclCenten: 100, btwCenten: 9, inclCenten: 109 },
      { exclCenten: 2, btwCenten: 0, inclCenten: 2 },
      { exclCenten: 2, btwCenten: 0, inclCenten: 2 },
    ]);
  });

  test('houdt bij INCL het bedrag per regel als inclusief', () => {
    expect(splitsRegelsBtw([{ bedragCenten: 12100, btwTarief: 'HOOG' }], 'INCL')).toEqual([
      { exclCenten: 10000, btwCenten: 2100, inclCenten: 12100 },
    ]);
  });
});
