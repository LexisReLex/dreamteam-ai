import { describe, expect, test } from 'vitest';
import type { Bestelling } from './bestelling';
import { berekenCijfers, type Gebeurtenis, type GebeurtenisType } from './statistiek';

const keer = (type: GebeurtenisType, aantal: number): Gebeurtenis[] =>
  Array.from({ length: aantal }, () => ({ type }));

const order = (totaal: number, extra: Partial<Bestelling> = {}, koopje = false): Bestelling =>
  ({
    status: 'BETAALD',
    totaalInclCenten: totaal,
    regels: koopje ? [{ soort: 'KASSAKOOPJE' }] : [{ soort: 'HOOFD' }],
    ...extra,
  }) as Bestelling;

describe('berekenCijfers', () => {
  test('geeft overal 0 bij delen door nul', () => {
    expect(berekenCijfers([], [])).toEqual({
      conversie: 0,
      gemiddeldeOrderwaardeCenten: 0,
      aandeelMetKassakoopje: 0,
      aandeelUpsellAangenomen: 0,
      omzetCenten: 0,
    });
  });

  test('rekent bekende cijfers uit', () => {
    const gebeurtenissen = [
      ...keer('PAGINA_BEKEKEN', 20),
      ...keer('KASSA_GESTART', 8),
      ...keer('BESTELLING_BETAALD', 5),
      ...keer('UPSELL_GETOOND', 4),
      ...keer('UPSELL_AANGENOMEN', 1),
    ];
    const bestellingen = Object.freeze([
      order(1000, {}, true),
      order(2001),
      order(500, { bovenliggendeBestellingId: 'b1' }),
      order(9999, { status: 'OPEN' }),
      order(9999, { status: 'TERUGGEBOEKT' }),
    ]);

    expect(berekenCijfers(gebeurtenissen, bestellingen)).toEqual({
      conversie: 0.25,
      gemiddeldeOrderwaardeCenten: 1751,
      aandeelMetKassakoopje: 0.5,
      aandeelUpsellAangenomen: 0.25,
      omzetCenten: 3501,
    });
  });

  test('weigert een onbekende gebeurtenis', () => {
    expect(() => berekenCijfers([{ type: 'RAAR' as GebeurtenisType }], [])).toThrowError(
      expect.objectContaining({ code: 'ONGELDIGE_INVOER' }),
    );
  });
});
