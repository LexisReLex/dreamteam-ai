import { describe, expect, test } from 'vitest';
import {
  berekenKorting,
  controleerCode,
  kortingscodeSchema,
  zelfdeCode,
  type Kortingscode,
} from './korting';

const nu = new Date('2026-12-24T12:00:00Z');
const context = { nu, subtotaalCenten: 10000, aanbodId: 'a1', gebruikDoorKlant: 0 };
const code = (extra: Partial<Kortingscode> = {}): Kortingscode => ({
  code: 'KERST',
  soort: 'PROCENT',
  waarde: 10,
  gebruikt: 0,
  actief: true,
  ...extra,
});

describe('controleerCode', () => {
  test('keurt een geldige code goed', () => {
    expect(controleerCode(code(), context)).toEqual({ geldig: true });
  });

  test('is geldig op de grenzen', () => {
    const grens = code({
      geldigVanaf: nu,
      geldigTot: nu,
      minimumCenten: 10000,
      maxGebruik: 2,
      gebruikt: 1,
      perKlantMax: 1,
      alleenAanbodIds: ['a1'],
    });

    expect(controleerCode(grens, context)).toEqual({ geldig: true });
  });

  test.each([
    ['ONBEKEND', undefined],
    ['INACTIEF', code({ actief: false })],
    ['NOG_NIET_GELDIG', code({ geldigVanaf: new Date('2026-12-25T00:00:00Z') })],
    ['VERLOPEN', code({ geldigTot: new Date('2026-12-23T00:00:00Z') })],
    ['OP', code({ maxGebruik: 5, gebruikt: 5 })],
    ['KLANT_LIMIET', code({ perKlantMax: 0 })],
    ['MINIMUM_NIET_GEHAALD', code({ minimumCenten: 10001 })],
    ['NIET_VOOR_DIT_AANBOD', code({ alleenAanbodIds: ['ander'] })],
  ])('weigert met %s', (reden, kandidaat) => {
    expect(controleerCode(kandidaat, context)).toEqual({ geldig: false, reden });
  });
});

describe('kortingscodeSchema en zelfdeCode', () => {
  test('slaat de code op in hoofdletters en vult gebruikt aan', () => {
    const gelezen = kortingscodeSchema.parse({
      code: ' kerst ',
      soort: 'VAST',
      waarde: 500,
      actief: true,
    });

    expect(gelezen.code).toBe('KERST');
    expect(gelezen.gebruikt).toBe(0);
  });

  test('vergelijkt hoofdletterongevoelig', () => {
    expect(zelfdeCode(' Kerst', 'KERST')).toBe(true);
    expect(zelfdeCode('pasen', 'KERST')).toBe(false);
  });

  test.each([0, 101, 1.5])('weigert procent %s', (waarde) => {
    expect(kortingscodeSchema.safeParse(code({ waarde })).success).toBe(false);
  });

  test('weigert een vaste korting met een kommagetal', () => {
    expect(kortingscodeSchema.safeParse(code({ soort: 'VAST', waarde: 1.5 })).success).toBe(false);
  });
});

describe('berekenKorting', () => {
  test('rondt procenten half omhoog', () => {
    expect(berekenKorting(code(), 1005)).toBe(101);
    expect(berekenKorting(code(), 1004)).toBe(100);
    expect(berekenKorting(code({ waarde: 100 }), 999)).toBe(999);
  });

  test('begrenst een vast bedrag op het subtotaal', () => {
    expect(berekenKorting(code({ soort: 'VAST', waarde: 500 }), 10000)).toBe(500);
    expect(berekenKorting(code({ soort: 'VAST', waarde: 500 }), 300)).toBe(300);
    expect(berekenKorting(code({ soort: 'VAST', waarde: 500 }), 0)).toBe(0);
  });

  test('weigert een ongeldige code of subtotaal', () => {
    expect(() => berekenKorting(code({ soort: 'VAST', waarde: -5 }), 100)).toThrowError(
      expect.objectContaining({ code: 'ONGELDIGE_INVOER' }),
    );
    expect(() => berekenKorting(code(), -1)).toThrowError(
      expect.objectContaining({ code: 'ONGELDIG_BEDRAG' }),
    );
  });
});
