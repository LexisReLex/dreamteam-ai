import { describe, expect, test } from 'vitest';
import { valideerAanbod, verkoperSchema } from './aanbod';

const basis = {
  id: 'a1',
  verkoperId: 'v1',
  slug: 'cursus',
  naam: 'Cursus',
  prijsCenten: 5000,
  btwTarief: 'HOOG',
  soort: 'EENMALIG',
  actief: true,
};
const koopje = { id: 'k1', naam: 'Extra', prijsCenten: 900, btwTarief: 'HOOG', actief: true };
const upsell = { id: 'u1', naam: 'Meer', prijsCenten: 1900, btwTarief: 'HOOG' };
const abonnement = { ...basis, soort: 'ABONNEMENT', interval: 'MAAND' };

const ongeldig = expect.objectContaining({ code: 'ONGELDIG_AANBOD' });

describe('valideerAanbod', () => {
  test('vult maxAantal en kassakoopjes aan zonder de invoer te wijzigen', () => {
    const invoer = Object.freeze({ ...basis });

    const aanbod = valideerAanbod(invoer);

    expect(aanbod.maxAantal).toBe(1);
    expect(aanbod.kassakoopjes).toEqual([]);
    expect(invoer).toEqual(basis);
  });

  test('accepteert een abonnement, termijnen, kassakoopje en upsell met downsell', () => {
    expect(() =>
      valideerAanbod({
        ...abonnement,
        proefDagen: 14,
        eenmaligeStartCenten: 100,
        startBtwTarief: 'LAAG',
        kassakoopjes: [{ ...koopje, vanPrijsCenten: 1900 }],
        upsell: { ...upsell, downsell: { ...upsell, id: 'u2' } },
      }),
    ).not.toThrow();
    expect(() =>
      valideerAanbod({ ...basis, soort: 'TERMIJNEN', aantalTermijnen: 3 }),
    ).not.toThrow();
  });

  test.each([
    ['negatieve prijs', { ...basis, prijsCenten: -1 }],
    ['kommagetal als prijs', { ...basis, prijsCenten: 1.5 }],
    ['onbekend tarief', { ...basis, btwTarief: 'MIDDEN' }],
    ['maxAantal 0', { ...basis, maxAantal: 0 }],
    ['vier kassakoopjes', { ...basis, kassakoopjes: [1, 2, 3, 4].map((n) => ({ ...koopje, id: `k${n}` })) }],
    ['dubbele kassakoopje id', { ...basis, kassakoopjes: [koopje, koopje] }],
    ['van-prijs niet hoger', { ...basis, kassakoopjes: [{ ...koopje, vanPrijsCenten: 900 }] }],
    ['abonnement zonder interval', { ...basis, soort: 'ABONNEMENT' }],
    ['startprijs zonder tarief', { ...abonnement, eenmaligeStartCenten: 100 }],
    ['1 termijn', { ...basis, soort: 'TERMIJNEN', aantalTermijnen: 1 }],
    ['13 termijnen', { ...basis, soort: 'TERMIJNEN', aantalTermijnen: 13 }],
    ['startprijs bij eenmalig', { ...basis, eenmaligeStartCenten: 100 }],
    ['downsell met downsell', { ...basis, upsell: { ...upsell, downsell: { ...upsell, id: 'u2', downsell: upsell } } }],
    ['downsell met zelfde id', { ...basis, upsell: { ...upsell, downsell: upsell } }],
    ['geen object', null],
  ])('weigert %s', (_naam, invoer) => {
    expect(() => valideerAanbod(invoer)).toThrowError(ongeldig);
  });

  test('noemt de reden', () => {
    expect(() => valideerAanbod({ ...basis, prijsCenten: -1 })).toThrowError(
      expect.objectContaining({ reden: expect.stringContaining('prijsCenten') }),
    );
  });
});

describe('verkoperSchema', () => {
  test('accepteert een verkoper met optionele velden weggelaten', () => {
    const verkoper = { id: 'v1', naam: 'Zaak', prijsWeergave: 'INCL', kvk: '123', adres: 'Straat 1' };

    expect(verkoperSchema.parse(verkoper)).toEqual(verkoper);
  });
});
