import { describe, expect, test } from 'vitest';
import { valideerAanbod } from './aanbod';
import { NepBetaalDienst } from './betaling';
import { berekenBestelling, type Bestelling } from './bestelling';
import { magUpsell, maakUpsellBestelling, type UpsellContext } from './upsell';

const nu = new Date('2026-12-24T12:00:00Z');
const later = (minuten: number) => new Date(nu.getTime() + minuten * 60_000);

const upsell = { id: 'u1', naam: 'Meer', prijsCenten: 1900, btwTarief: 'HOOG' as const };
const downsell = { id: 'u2', naam: 'Minder', prijsCenten: 900, btwTarief: 'LAAG' as const };

function bestelling(aanbodUpsell?: object, weergave: 'INCL' | 'EXCL' = 'INCL'): Bestelling {
  const aanbod = valideerAanbod({
    id: 'a1',
    verkoperId: 'v1',
    slug: 'a',
    naam: 'Product',
    prijsCenten: 10000,
    btwTarief: 'HOOG',
    soort: 'EENMALIG',
    actief: true,
    upsell: aanbodUpsell,
  });
  const verkoper = { id: 'v1', naam: 'Zaak', prijsWeergave: weergave, kvk: '1', adres: 'S 1' };
  const invoer = {
    aanbodId: 'a1',
    aantal: 1,
    kassakoopjeIds: [],
    klant: { email: 'klant@example.com', naam: 'Klant' },
  };
  const gegevens = { bestellingId: 'b1', verkoper, aanbod, gebruikDoorKlant: 0 };
  return { ...berekenBestelling(invoer, gegevens, nu), status: 'BETAALD', betaaldOp: nu };
}

const metDownsell = () => bestelling({ ...upsell, downsell });
const context: UpsellContext = {
  nu: later(5),
  toestemming: { toestemmingEenKlik: true, tijdstip: nu },
  machtigingGeldig: true,
};

describe('magUpsell', () => {
  test('mag, ook op precies 30 minuten', () => {
    expect(magUpsell(metDownsell(), context)).toEqual({ mag: true });
    expect(magUpsell(metDownsell(), { ...context, nu: later(30) })).toEqual({ mag: true });
  });

  test.each<[string, Bestelling, UpsellContext]>([
    ['NIET_BETAALD', { ...metDownsell(), status: 'OPEN' }, context],
    ['GEEN_UPSELL', bestelling(), context],
    ['GEEN_TOESTEMMING', metDownsell(), { ...context, toestemming: undefined }],
    [
      'GEEN_TOESTEMMING',
      metDownsell(),
      { ...context, toestemming: { toestemmingEenKlik: false, tijdstip: nu } },
    ],
    [
      'GEEN_TOESTEMMING',
      metDownsell(),
      { ...context, toestemming: { toestemmingEenKlik: true } },
    ],
    ['GEEN_MACHTIGING', metDownsell(), { ...context, machtigingGeldig: false }],
    ['AL_BEANTWOORD', { ...metDownsell(), upsellStand: 'AFGESLOTEN' }, context],
    ['TE_LAAT', metDownsell(), { ...context, nu: new Date(later(30).getTime() + 1) }],
  ])('weigert met %s', (reden, order, ctx) => {
    expect(magUpsell(order, ctx)).toEqual({ mag: false, reden });
  });
});

describe('maakUpsellBestelling', () => {
  test('maakt een aparte gekoppelde bestelling met een regel zonder korting', () => {
    const origineel = Object.freeze(metDownsell());

    const { upsellBestelling, bestelling: bij } = maakUpsellBestelling(origineel, 'JA', later(1));

    expect(upsellBestelling).toMatchObject({
      id: 'upsell:b1:u1',
      idempotentieSleutel: 'upsell:b1:u1',
      bovenliggendeBestellingId: 'b1',
      status: 'OPEN',
      kortingCenten: 0,
      totaalInclCenten: 1900,
      totaalExclCenten: 1570,
      totaalBtwCenten: 330,
      nuTeBetalenCenten: 1900,
    });
    expect(upsellBestelling?.regels).toHaveLength(1);
    expect(bij.upsellStand).toBe('AFGESLOTEN');
    expect(origineel.upsellStand).toBe('UPSELL');
  });

  test('telt de btw erbij voor een EXCL verkoper', () => {
    const { upsellBestelling } = maakUpsellBestelling(bestelling(upsell, 'EXCL'), 'JA', later(1));

    expect(upsellBestelling?.totaalInclCenten).toBe(2299);
  });

  test('dubbel klikken schrijft een keer af', async () => {
    const dienst = new NepBetaalDienst();
    const origineel = metDownsell();
    const klik = async () => {
      const order = maakUpsellBestelling(origineel, 'JA', later(1)).upsellBestelling!;
      return dienst.maakBetaling({
        bedragCenten: order.nuTeBetalenCenten,
        valuta: 'EUR',
        omschrijving: 'upsell',
        bestellingId: order.id,
        idempotentieSleutel: order.idempotentieSleutel!,
        reeks: 'TERUGKEREND',
      });
    };

    const [een, twee] = [await klik(), await klik()];

    expect(twee.verwijzing).toBe(een.verwijzing);
    expect(dienst.aantalBetalingen).toBe(1);
  });

  test('nee geeft de downsell, nog een nee sluit af', () => {
    const eerste = maakUpsellBestelling(metDownsell(), 'NEE', later(1));

    expect(eerste.volgendAanbod).toEqual(downsell);
    expect(eerste.upsellBestelling).toBeUndefined();
    expect(eerste.bestelling.upsellStand).toBe('DOWNSELL');
    expect(magUpsell(eerste.bestelling, context)).toEqual({ mag: true });

    const tweede = maakUpsellBestelling(eerste.bestelling, 'NEE', later(2));

    expect(tweede.volgendAanbod).toBeUndefined();
    expect(tweede.bestelling.upsellStand).toBe('AFGESLOTEN');
  });

  test('ja op de downsell rekent de downsell', () => {
    const { bestelling: na } = maakUpsellBestelling(metDownsell(), 'NEE', later(1));

    const { upsellBestelling } = maakUpsellBestelling(na, 'JA', later(2));

    expect(upsellBestelling?.id).toBe('upsell:b1:u2');
    expect(upsellBestelling?.totaalInclCenten).toBe(900);
  });

  test('nee zonder downsell sluit af', () => {
    const uitkomst = maakUpsellBestelling(bestelling(upsell), 'NEE', later(1));

    expect(uitkomst.bestelling.upsellStand).toBe('AFGESLOTEN');
    expect(uitkomst.volgendAanbod).toBeUndefined();
  });

  test.each<[string, Bestelling, Date]>([
    ['NIET_BETAALD', { ...metDownsell(), status: 'TERUGGEBOEKT' }, later(1)],
    ['GEEN_UPSELL', bestelling(), later(1)],
    ['AL_BEANTWOORD', { ...metDownsell(), upsellStand: 'AFGESLOTEN' }, later(1)],
    ['TE_LAAT', metDownsell(), later(31)],
  ])('weigert met %s', (reden, order, moment) => {
    expect(() => maakUpsellBestelling(order, 'JA', moment)).toThrowError(
      expect.objectContaining({ code: 'UPSELL_NIET_TOEGESTAAN', reden }),
    );
  });

  test('weigert een onbekende keuze', () => {
    expect(() => maakUpsellBestelling(metDownsell(), 'MISSCHIEN' as 'JA', later(1))).toThrowError(
      expect.objectContaining({ code: 'ONGELDIGE_INVOER' }),
    );
  });
});
