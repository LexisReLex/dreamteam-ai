import { describe, expect, test } from 'vitest';
import { valideerAanbod, type Verkoper } from './aanbod';
import { berekenBestelling, type Bestelling } from './bestelling';
import { factuurNummer, maakCreditfactuur, maakFactuur } from './factuur';

const nu = new Date('2026-12-24T12:00:00Z');
const verkoper: Verkoper = {
  id: 'v1',
  naam: 'Zaak',
  prijsWeergave: 'INCL',
  kvk: '123',
  btwNummer: 'NL1',
  adres: 'Straat 1',
};

function bestelling(extra: Partial<Bestelling> = {}, waarde = 100): Bestelling {
  const aanbod = valideerAanbod({
    id: 'a1',
    verkoperId: 'v1',
    slug: 'a',
    naam: 'Product',
    prijsCenten: 12100,
    btwTarief: 'HOOG',
    soort: 'EENMALIG',
    actief: true,
    kassakoopjes: [{ id: 'k', naam: 'Boek', prijsCenten: 10900, btwTarief: 'LAAG', actief: true }],
  });
  const invoer = {
    aanbodId: 'a1',
    aantal: 1,
    kassakoopjeIds: ['k'],
    kortingscode: 'X',
    klant: { email: 'klant@example.com', naam: 'Klant' },
  };
  const kortingscode = {
    code: 'X',
    soort: 'PROCENT' as const,
    waarde,
    gebruikt: 0,
    actief: true,
  };
  const gegevens = { bestellingId: 'b1', verkoper, aanbod, kortingscode, gebruikDoorKlant: 0 };
  return { ...berekenBestelling(invoer, gegevens, nu), ...extra };
}
const betaald = () => bestelling({ status: 'BETAALD' }, 10);
const metCode = (code: string) => expect.objectContaining({ code });

describe('factuurNummer', () => {
  test('gebruikt prefix, jaar en vier cijfers', () => {
    expect(factuurNummer(undefined, 1, nu)).toBe('2026-0001');
    expect(factuurNummer('BT', 42, nu)).toBe('BT2026-0042');
    expect(factuurNummer('', 12345, nu)).toBe('2026-12345');
  });

  test('neemt het jaar in Nederlandse tijd', () => {
    expect(factuurNummer(undefined, 1, new Date('2026-12-31T23:30:00Z'))).toBe('2027-0001');
  });

  test.each([0, -1, 1.5])('weigert volgnummer %s', (nummer) => {
    expect(() => factuurNummer(undefined, nummer, nu)).toThrowError(metCode('ONGELDIGE_INVOER'));
  });
});

describe('maakFactuur', () => {
  test('bevat verkoper, klant, regels, korting, btw en totalen', () => {
    const factuur = maakFactuur(betaald(), verkoper, 7, nu);

    expect(factuur).toMatchObject({
      soort: 'FACTUUR',
      nummer: '2026-0007',
      datum: nu,
      bestellingId: 'b1',
      verkoper,
      klant: { naam: 'Klant' },
      kortingCenten: 2300,
      totaalInclCenten: 20700,
    });
    expect(factuur.regels.map((r) => r.btwTarief)).toEqual(['HOOG', 'LAAG']);
    expect(factuur.btw.map((g) => g.tarief)).toEqual(['HOOG', 'LAAG']);
    const som = factuur.regels.reduce((s, r) => s + r.regelTotaalCenten, 0);
    expect(som - factuur.kortingCenten).toBe(factuur.totaalInclCenten);
  });

  test('mag voor een bestelling van 0 euro', () => {
    expect(maakFactuur(bestelling(), verkoper, 1, nu).totaalInclCenten).toBe(0);
  });

  test.each(['OPEN', 'MISLUKT', 'TERUGBETAALD'] as const)('weigert bij status %s', (status) => {
    expect(() => maakFactuur(bestelling({ status }, 10), verkoper, 1, nu)).toThrowError(
      metCode('NIET_BETAALD'),
    );
  });

  test('weigert een andere verkoper', () => {
    expect(() => maakFactuur(betaald(), { ...verkoper, id: 'v2' }, 1, nu)).toThrowError(
      metCode('ONGELDIGE_INVOER'),
    );
  });

  test('deelt geen objecten met de bestelling', () => {
    const order = betaald();
    const factuur = maakFactuur(Object.freeze(order), verkoper, 1, nu);

    expect(factuur.regels[0]).not.toBe(order.regels[0]);
    expect(factuur.klant).not.toBe(order.klant);
  });
});

describe('maakCreditfactuur', () => {
  test('heeft dezelfde regels met negatieve bedragen en verwijst naar het origineel', () => {
    const origineel = maakFactuur(betaald(), verkoper, 1, nu);

    const credit = maakCreditfactuur(Object.freeze(origineel), 2, nu);

    expect(credit).toMatchObject({
      soort: 'CREDIT',
      nummer: '2026-0002',
      verwijstNaar: '2026-0001',
      kortingCenten: -2300,
      totaalInclCenten: -20700,
      totaalExclCenten: -origineel.totaalExclCenten,
      totaalBtwCenten: -origineel.totaalBtwCenten,
      termijnToeslagCenten: 0,
    });
    expect(credit.regels.map((r) => r.inclCenten)).toEqual(
      origineel.regels.map((r) => -r.inclCenten),
    );
    expect(credit.btw[0]?.btwCenten).toBe(-(origineel.btw[0]?.btwCenten ?? 0));
    expect(credit.regels[0]?.aantal).toBe(1);
  });

  test('crediteert geen creditfactuur', () => {
    const credit = maakCreditfactuur(maakFactuur(betaald(), verkoper, 1, nu), 2, nu);

    expect(() => maakCreditfactuur(credit, 3, nu)).toThrowError(metCode('ONGELDIGE_INVOER'));
  });
});
