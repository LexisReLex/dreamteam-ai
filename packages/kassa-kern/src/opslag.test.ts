import { describe, expect, test } from 'vitest';
import type { Betaling } from './betaling';
import { GeheugenOpslag } from './opslag';

const betaling: Betaling = {
  verwijzing: 'tr_1',
  bestellingId: 'b1',
  bedragCenten: 100,
  valuta: 'EUR',
  status: 'OPEN',
};

describe('GeheugenOpslag', () => {
  test('bewaart en geeft kopieen terug', async () => {
    const opslag = new GeheugenOpslag();
    await opslag.bewaarBetaling(Object.freeze({ ...betaling }));

    const gevonden = await opslag.vindBetaling('tr_1');

    expect(gevonden).toEqual(betaling);
    expect(gevonden).not.toBe(await opslag.vindBetaling('tr_1'));
  });

  test('geeft undefined voor wat er niet is', async () => {
    const opslag = new GeheugenOpslag();

    expect(await opslag.vindBetaling('x')).toBeUndefined();
    expect(await opslag.vindBestelling('x')).toBeUndefined();
    expect(await opslag.vindFactuurBijBetaling('x')).toBeUndefined();
  });

  test('telt factuurnummers per verkoper en per jaar', async () => {
    const opslag = new GeheugenOpslag();

    expect(await opslag.volgendFactuurnummer('v1', 2026)).toBe(1);
    expect(await opslag.volgendFactuurnummer('v1', 2026)).toBe(2);
    expect(await opslag.volgendFactuurnummer('v2', 2026)).toBe(1);
    expect(await opslag.volgendFactuurnummer('v1', 2027)).toBe(1);
  });
});
