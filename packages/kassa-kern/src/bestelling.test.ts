import { describe, expect, test } from 'vitest';
import { valideerAanbod, type Verkoper } from './aanbod';
import { berekenBestelling, type BestelGegevens } from './bestelling';
import type { Kortingscode } from './korting';

const nu = new Date('2026-12-24T12:00:00Z');
const verkoper = (prijsWeergave: 'INCL' | 'EXCL'): Verkoper => ({
  id: 'v1',
  naam: 'Zaak',
  prijsWeergave,
  kvk: '123',
  adres: 'Straat 1',
});
const koopje = (id: string, prijsCenten: number, btwTarief = 'HOOG') => ({
  id,
  naam: id,
  prijsCenten,
  btwTarief,
  actief: true,
});
const aanbod = (extra: object = {}) =>
  valideerAanbod({
    id: 'a1',
    verkoperId: 'v1',
    slug: 'a',
    naam: 'Product',
    prijsCenten: 10000,
    btwTarief: 'HOOG',
    soort: 'EENMALIG',
    actief: true,
    ...extra,
  });
const gegevens = (extra: Partial<BestelGegevens> = {}): BestelGegevens => ({
  bestellingId: 'b1',
  verkoper: verkoper('INCL'),
  aanbod: aanbod(),
  gebruikDoorKlant: 0,
  ...extra,
});
const invoer = (extra: object = {}) => ({
  aanbodId: 'a1',
  aantal: 1,
  kassakoopjeIds: [] as string[],
  klant: { email: 'klant@example.com', naam: 'Klant' },
  ...extra,
});
const bezorgttijd = (extra: object = {}) =>
  gegevens({
    verkoper: verkoper('EXCL'),
    aanbod: aanbod({
      prijsCenten: 4900,
      soort: 'ABONNEMENT',
      interval: 'MAAND',
      eenmaligeStartCenten: 14900,
      startBtwTarief: 'HOOG',
      kassakoopjes: [koopje('menu', 9900)],
      ...extra,
    }),
  });
const korting = (extra: Partial<Kortingscode> = {}): Kortingscode => ({
  code: 'KERST',
  soort: 'PROCENT',
  waarde: 15,
  gebruikt: 0,
  actief: true,
  ...extra,
});
const gemengd = (weergave: 'INCL' | 'EXCL') =>
  gegevens({
    verkoper: verkoper(weergave),
    aanbod: aanbod({
      prijsCenten: 2995,
      maxAantal: 5,
      kassakoopjes: [koopje('laag', 1095, 'LAAG'), koopje('hoog', 495)],
    }),
    kortingscode: korting(),
  });
const gemengdeInvoer = invoer({
  aantal: 2,
  kassakoopjeIds: ['laag', 'hoog'],
  kortingscode: 'kerst',
});

describe('bekende gevallen', () => {
  test('Bezorgttijd: excl 29700, btw 6237, incl 35937', () => {
    const b = berekenBestelling(invoer({ kassakoopjeIds: ['menu'] }), bezorgttijd(), nu);

    expect(b.totaalExclCenten).toBe(29700);
    expect(b.totaalBtwCenten).toBe(6237);
    expect(b.totaalInclCenten).toBe(35937);
    expect(b.nuTeBetalenCenten).toBe(35937);
    expect(b.eersteIncassoOp).toBeUndefined();
    expect(b.regels.map((r) => [r.soort, r.regelTotaalCenten, r.btwCenten])).toEqual([
      ['HOOFD', 4900, 1029],
      ['KASSAKOOPJE', 9900, 2079],
      ['START', 14900, 3129],
    ]);
  });

  test('coaching: 7500 incl met pakket van 5 als kassakoopje', () => {
    const data = gegevens({
      aanbod: aanbod({ prijsCenten: 7500, kassakoopjes: [koopje('pakket5', 32500)] }),
    });

    const b = berekenBestelling(invoer({ kassakoopjeIds: ['pakket5'] }), data, nu);

    expect([b.totaalExclCenten, b.totaalBtwCenten, b.totaalInclCenten]).toEqual([
      33058, 6942, 40000,
    ]);
  });

  test('gemengd INCL met procentkorting: som klopt exact', () => {
    const b = berekenBestelling(gemengdeInvoer, gemengd('INCL'), nu);

    expect(b.subtotaalCenten).toBe(7580);
    expect(b.kortingCenten).toBe(1137);
    expect(b.kortingscode).toBe('KERST');
    expect(b.regels.map((r) => r.kortingCenten)).toEqual([899, 164, 74]);
    expect(b.btw).toEqual([
      { tarief: 'HOOG', grondslagCenten: 4555, btwCenten: 957, inclCenten: 5512 },
      { tarief: 'LAAG', grondslagCenten: 854, btwCenten: 77, inclCenten: 931 },
    ]);
    expect([b.totaalExclCenten, b.totaalBtwCenten, b.totaalInclCenten]).toEqual([
      5409, 1034, 6443,
    ]);
  });

  test('gemengd EXCL: totaal excl is subtotaal min korting', () => {
    const b = berekenBestelling(gemengdeInvoer, gemengd('EXCL'), nu);

    expect([b.totaalExclCenten, b.totaalBtwCenten, b.totaalInclCenten]).toEqual([
      6443, 1242, 7685,
    ]);
  });

  test('korting gaat niet over de startprijs', () => {
    const data = { ...bezorgttijd(), kortingscode: korting({ waarde: 100 }) };

    const b = berekenBestelling(
      invoer({ kassakoopjeIds: ['menu'], kortingscode: 'KERST' }),
      data,
      nu,
    );

    expect(b.kortingCenten).toBe(14800);
    expect(b.regels.map((r) => r.kortingCenten)).toEqual([4900, 9900, 0]);
    expect(b.totaalExclCenten).toBe(14900);
  });
});

describe('abonnement en termijnen', () => {
  test('proefperiode: nu de start en het kassakoopje, eerste incasso na de proef', () => {
    const b = berekenBestelling(
      invoer({ kassakoopjeIds: ['menu'] }),
      bezorgttijd({ proefDagen: 14 }),
      nu,
    );

    expect(b.nuTeBetalenCenten).toBe(30008);
    expect(b.totaalInclCenten).toBe(35937);
    expect(b.eersteIncassoOp).toEqual(new Date('2027-01-07T12:00:00Z'));
  });

  test('proefperiode zonder kassakoopje: nu alleen de start', () => {
    const b = berekenBestelling(invoer(), bezorgttijd({ proefDagen: 14 }), nu);

    expect(b.nuTeBetalenCenten).toBe(18029);
  });

  test('gratis proef zonder start is 0', () => {
    const data = gegevens({
      aanbod: aanbod({ soort: 'ABONNEMENT', interval: 'JAAR', proefDagen: 30 }),
    });

    expect(berekenBestelling(invoer(), data, nu).nuTeBetalenCenten).toBe(0);
  });

  test('termijnen: de rest gaat in de eerste termijn', () => {
    const data = gegevens({ aanbod: aanbod({ soort: 'TERMIJNEN', aantalTermijnen: 3 }) });

    const b = berekenBestelling(invoer(), data, nu);

    expect(b.termijnen).toEqual([3334, 3333, 3333]);
    expect(b.nuTeBetalenCenten).toBe(3334);
    expect(b.totaalInclCenten).toBe(10000);
  });

  test('termijntoeslag is een eigen regel met het btw-tarief van het product', () => {
    const extra = { soort: 'TERMIJNEN', aantalTermijnen: 3, termijnToeslagCenten: 500 };

    const b = berekenBestelling(invoer(), gegevens({ aanbod: aanbod(extra) }), nu);

    expect(b.regels.map((r) => [r.soort, r.inclCenten])).toEqual([
      ['HOOFD', 10000],
      ['TOESLAG', 500],
    ]);
    expect(b.regels[1]?.btwTarief).toBe(b.regels[0]?.btwTarief);
    expect(b.totaalInclCenten).toBe(10500);
    expect(b.totaalExclCenten + b.totaalBtwCenten).toBe(10500);
    expect(b.termijnen).toEqual([3500, 3500, 3500]);
  });

  test('korting gaat niet over de termijntoeslag', () => {
    const data = gegevens({
      aanbod: aanbod({ soort: 'TERMIJNEN', aantalTermijnen: 3, termijnToeslagCenten: 500 }),
      kortingscode: korting({ waarde: 50 }),
    });

    const b = berekenBestelling(invoer({ kortingscode: 'KERST' }), data, nu);

    expect(b.kortingCenten).toBe(5000);
    expect(b.totaalInclCenten).toBe(5500);
  });

  test('volledige korting geeft 0 en geen termijnen of toeslag', () => {
    const data = gegevens({
      aanbod: aanbod({ soort: 'TERMIJNEN', aantalTermijnen: 3, termijnToeslagCenten: 500 }),
      kortingscode: korting({ waarde: 100 }),
    });

    const b = berekenBestelling(invoer({ kortingscode: 'KERST' }), data, nu);

    expect([b.totaalInclCenten, b.nuTeBetalenCenten]).toEqual([0, 0]);
    expect(b.regels.some((r) => r.soort === 'TOESLAG')).toBe(false);
    expect(b.termijnen).toEqual([]);
  });
});

describe('fouten', () => {
  const metKoopje = gegevens({
    aanbod: aanbod({ kassakoopjes: [koopje('k1', 100), { ...koopje('uit', 100), actief: false }] }),
  });

  test.each([
    ['AANBOD_NIET_BESCHIKBAAR', invoer(), gegevens({ aanbod: undefined })],
    ['AANBOD_NIET_BESCHIKBAAR', invoer(), gegevens({ aanbod: aanbod({ actief: false }) })],
    ['AANBOD_NIET_BESCHIKBAAR', invoer({ aanbodId: 'x' }), gegevens()],
    ['AANBOD_NIET_BESCHIKBAAR', invoer(), gegevens({ aanbod: aanbod({ verkoperId: 'v2' }) })],
    ['ONGELDIG_AANTAL', invoer({ aantal: 0 }), gegevens()],
    ['ONGELDIG_AANTAL', invoer({ aantal: 2 }), gegevens()],
    ['ONGELDIG_AANTAL', invoer({ aantal: 0.5 }), gegevens()],
    ['KASSAKOOPJE_NIET_BESCHIKBAAR', invoer({ kassakoopjeIds: ['x'] }), metKoopje],
    ['KASSAKOOPJE_NIET_BESCHIKBAAR', invoer({ kassakoopjeIds: ['uit'] }), metKoopje],
    ['ONGELDIGE_INVOER', invoer({ kassakoopjeIds: ['k1', 'k1'] }), metKoopje],
    ['ONGELDIGE_INVOER', invoer({ prijsCenten: 1 }), gegevens()],
    ['ONGELDIGE_INVOER', invoer({ klant: { email: 'geen', naam: 'K' } }), gegevens()],
    ['ONGELDIGE_INVOER', null, gegevens()],
    ['TOTAAL_GEWIJZIGD', invoer({ verwachtTotaalCenten: 9999 }), gegevens()],
  ])('%s bij %j', (code, ruw, data) => {
    expect(() => berekenBestelling(ruw, data, nu)).toThrowError(expect.objectContaining({ code }));
  });

  test.each([
    ['ONBEKEND', gegevens()],
    ['ONBEKEND', gegevens({ kortingscode: korting({ code: 'PASEN' }) })],
    ['VERLOPEN', gegevens({ kortingscode: korting({ geldigTot: new Date('2026-01-01') }) })],
  ])('KORTINGSCODE_ONGELDIG met reden %s', (reden, data) => {
    expect(() => berekenBestelling(invoer({ kortingscode: 'KERST' }), data, nu)).toThrowError(
      expect.objectContaining({ code: 'KORTINGSCODE_ONGELDIG', reden }),
    );
  });

  test('een kloppend verwacht totaal mag', () => {
    const ruw = invoer({ verwachtTotaalCenten: 10000 });

    expect(berekenBestelling(ruw, gegevens(), nu).totaalInclCenten).toBe(10000);
  });

  test('een te groot totaal is geen geldig bedrag', () => {
    const data = gegevens({ aanbod: aanbod({ prijsCenten: 2 ** 52, maxAantal: 4 }) });

    expect(() => berekenBestelling(invoer({ aantal: 4 }), data, nu)).toThrowError(
      expect.objectContaining({ code: 'ONGELDIG_BEDRAG' }),
    );
  });
});

describe('onveranderlijkheid', () => {
  function bevries<T>(waarde: T): T {
    if (typeof waarde === 'object' && waarde !== null) {
      Object.values(waarde).forEach(bevries);
      Object.freeze(waarde);
    }
    return waarde;
  }

  test('wijzigt bevroren invoer en gegevens niet', () => {
    const ruw = bevries({ ...gemengdeInvoer });
    const data = bevries(gemengd('INCL'));

    expect(() => berekenBestelling(ruw, data, nu)).not.toThrow();
    expect(berekenBestelling(ruw, data, nu)).toEqual(berekenBestelling(ruw, data, nu));
  });
});
