import { describe, expect, test } from 'vitest';
import * as kern from './index';

describe('index', () => {
  test('exporteert de openbare functies', () => {
    const namen = [
      'KassaFout',
      'isCenten',
      'eisCenten',
      'formatteerCenten',
      'verdeelNaarRato',
      'splitsBtw',
      'btwOverzicht',
      'valideerAanbod',
      'controleerCode',
      'berekenKorting',
      'berekenBestelling',
      'magOvergang',
      'verwerkMelding',
      'NepBetaalDienst',
      'GeheugenOpslag',
      'maakFactuur',
      'maakCreditfactuur',
      'magUpsell',
      'maakUpsellBestelling',
      'berekenCijfers',
    ];

    expect(namen.filter((naam) => !(naam in kern))).toEqual([]);
  });
});
