import { beforeEach, describe, expect, test } from 'vitest';
import { valideerAanbod } from './aanbod';
import {
  BETAAL_STATUSSEN,
  magOvergang,
  NepBetaalDienst,
  verwerkMelding,
  type BetaalStatus,
  type BetaalVerzoek,
} from './betaling';
import { berekenBestelling, type Bestelling } from './bestelling';
import { GeheugenOpslag } from './opslag';

const nu = new Date('2026-12-24T12:00:00Z');
const verzoek: BetaalVerzoek = {
  bedragCenten: 10000,
  valuta: 'EUR',
  omschrijving: 'Product',
  bestellingId: 'b1',
  idempotentieSleutel: 'sleutel-1',
};

function bestelling(): Bestelling {
  const aanbod = valideerAanbod({
    id: 'a1',
    verkoperId: 'v1',
    slug: 'a',
    naam: 'Product',
    prijsCenten: 10000,
    btwTarief: 'HOOG',
    soort: 'EENMALIG',
    actief: true,
  });
  const verkoper = {
    id: 'v1',
    naam: 'Zaak',
    prijsWeergave: 'INCL' as const,
    kvk: '1',
    adres: 'Straat 1',
  };
  const invoer = {
    aanbodId: 'a1',
    aantal: 1,
    kassakoopjeIds: [],
    klant: { email: 'klant@example.com', naam: 'Klant' },
  };
  return berekenBestelling(
    invoer,
    { bestellingId: 'b1', verkoper, aanbod, gebruikDoorKlant: 0 },
    nu,
  );
}

let dienst: NepBetaalDienst;
let opslag: GeheugenOpslag;
let verwijzing: string;

beforeEach(async () => {
  dienst = new NepBetaalDienst();
  opslag = new GeheugenOpslag();
  ({ verwijzing } = await dienst.maakBetaling(verzoek));
  await opslag.bewaarBestelling(bestelling());
  await opslag.bewaarBetaling({
    verwijzing,
    bestellingId: 'b1',
    bedragCenten: 10000,
    valuta: 'EUR',
    status: 'OPEN',
  });
});

const melding = (ruw: unknown = verwijzing) => verwerkMelding(ruw, opslag, dienst, nu);
const metCode = (code: string) => expect.objectContaining({ code });

describe('magOvergang', () => {
  const toegestaan = new Set([
    ...BETAAL_STATUSSEN.filter((s) => s !== 'OPEN').map((s) => `OPEN>${s}`),
    'BETAALD>TERUGBETAALD',
    'BETAALD>TERUGGEBOEKT',
  ]);
  const paren = BETAAL_STATUSSEN.flatMap((van) =>
    BETAAL_STATUSSEN.map((naar): [BetaalStatus, BetaalStatus] => [van, naar]),
  );

  test.each(paren)('%s naar %s', (van, naar) => {
    expect(magOvergang(van, naar)).toBe(toegestaan.has(`${van}>${naar}`));
  });
});

describe('NepBetaalDienst', () => {
  test('maakt met dezelfde sleutel geen tweede betaling', async () => {
    const tweede = await dienst.maakBetaling(Object.freeze({ ...verzoek }));

    expect(tweede.verwijzing).toBe(verwijzing);
    expect(dienst.aantalBetalingen).toBe(1);
  });

  test('betaalt terug, een keer per sleutel', async () => {
    dienst.zetStatus(verwijzing, 'BETAALD');

    const deel = await dienst.betaalTerug(verwijzing, 4000, 'r1');
    const nogmaals = await dienst.betaalTerug(verwijzing, 4000, 'r1');

    expect(nogmaals).toEqual(deel);
    expect((await dienst.haalBetaling(verwijzing)).status).toBe('BETAALD');
    await dienst.betaalTerug(verwijzing, 6000, 'r2');
    expect((await dienst.haalBetaling(verwijzing)).status).toBe('TERUGBETAALD');
  });

  test('weigert te veel, niet betaald en onbekend', async () => {
    await expect(dienst.betaalTerug(verwijzing, 1, 'r')).rejects.toEqual(metCode('NIET_BETAALD'));
    dienst.zetStatus(verwijzing, 'BETAALD');
    await expect(dienst.betaalTerug(verwijzing, 10001, 'r')).rejects.toEqual(
      metCode('ONGELDIG_BEDRAG'),
    );
    await expect(dienst.betaalTerug(verwijzing, 0, 'r')).rejects.toEqual(
      metCode('ONGELDIG_BEDRAG'),
    );
    await expect(dienst.haalBetaling('x')).rejects.toEqual(metCode('BETALING_ONBEKEND'));
  });
});

describe('verwerkMelding', () => {
  test('zet een betaalde betaling en bestelling op BETAALD', async () => {
    dienst.zetStatus(verwijzing, 'BETAALD');

    const uitkomst = await melding();

    expect(uitkomst).toMatchObject({ status: 'BETAALD', alVerwerkt: false });
    expect(await opslag.vindBestelling('b1')).toMatchObject({ status: 'BETAALD', betaaldOp: nu });
  });

  test('verwerkt een dubbele melding maar een keer', async () => {
    dienst.zetStatus(verwijzing, 'BETAALD');
    await melding();

    expect(await melding()).toMatchObject({ status: 'BETAALD', alVerwerkt: true });
  });

  test('doet niets zolang de betaling open staat', async () => {
    expect(await melding()).toMatchObject({ status: 'OPEN', alVerwerkt: true });
  });

  test.each([
    ['bedrag', { bedragCenten: 1 }],
    ['valuta', { valuta: 'USD' }],
  ])('weigert een afwijkend %s en verandert niets', async (_naam, afwijking) => {
    dienst.zetStatus(verwijzing, 'BETAALD');
    dienst.zetAntwoord(verwijzing, afwijking);

    await expect(melding()).rejects.toEqual(metCode('BEDRAG_KLOPT_NIET'));
    expect((await opslag.vindBetaling(verwijzing))?.status).toBe('OPEN');
    expect((await opslag.vindBestelling('b1'))?.status).toBe('OPEN');
  });

  test('vertrouwt de invoer van de melding niet', async () => {
    await expect(melding({ verwijzing, status: 'BETAALD' })).rejects.toEqual(
      metCode('ONGELDIGE_INVOER'),
    );
    await expect(melding('')).rejects.toEqual(metCode('ONGELDIGE_INVOER'));
    await expect(melding('onbekend')).rejects.toEqual(metCode('BETALING_ONBEKEND'));
  });

  test('weigert een onbruikbaar antwoord van de dienst', async () => {
    dienst.zetAntwoord(verwijzing, { status: 'RAAR' as BetaalStatus });

    await expect(melding()).rejects.toEqual(metCode('ONGELDIGE_INVOER'));
  });

  test('weigert als de bestelling ontbreekt', async () => {
    opslag = new GeheugenOpslag();
    await opslag.bewaarBetaling({
      verwijzing,
      bestellingId: 'weg',
      bedragCenten: 10000,
      valuta: 'EUR',
      status: 'OPEN',
    });
    dienst.zetStatus(verwijzing, 'BETAALD');

    await expect(melding()).rejects.toEqual(metCode('BESTELLING_ONBEKEND'));
  });

  test('geeft bij terugboeking het signaal om toegang in te trekken', async () => {
    dienst.zetStatus(verwijzing, 'BETAALD');
    await melding();
    dienst.zetStatus(verwijzing, 'TERUGGEBOEKT');

    const eerste = await melding();
    const tweede = await melding();

    expect(eerste).toMatchObject({
      status: 'TERUGGEBOEKT',
      alVerwerkt: false,
      signaal: 'TOEGANG_INTREKKEN',
    });
    expect(tweede).toMatchObject({ alVerwerkt: true, signaal: 'TOEGANG_INTREKKEN' });
    expect((await opslag.vindBestelling('b1'))?.status).toBe('TERUGGEBOEKT');
  });

  test.each(['BETAALD', 'OPEN'] as const)(
    'zet een eindstatus niet terug naar %s',
    async (later) => {
      dienst.zetStatus(verwijzing, 'MISLUKT');
      await melding();
      dienst.zetStatus(verwijzing, later);

      expect(await melding()).toMatchObject({ status: 'MISLUKT', alVerwerkt: true });
    },
  );

  test('laat de bestelling open na een mislukte poging', async () => {
    dienst.zetStatus(verwijzing, 'VERLOPEN');

    await melding();

    expect((await opslag.vindBestelling('b1'))?.status).toBe('OPEN');
  });
});

describe('verwerkMelding en de factuur', () => {
  beforeEach(() => dienst.zetStatus(verwijzing, 'BETAALD'));

  test('maakt een factuur bij de eerste betaling', async () => {
    const uitkomst = await melding();

    expect(uitkomst.factuur?.nummer).toBe('2026-0001');
    expect(await opslag.vindFactuurBijBetaling(verwijzing)).toEqual(uitkomst.factuur);
  });

  test('maakt bij een dubbele melding geen tweede factuur', async () => {
    const eerste = await melding();
    const tweede = await melding();

    expect(tweede).toEqual({ ...eerste, alVerwerkt: true });
    expect(await opslag.volgendFactuurnummer('v1', 2026)).toBe(2);
  });

  test('maakt ook bij gelijktijdige meldingen een factuur', async () => {
    const uitkomsten = await Promise.all([melding(), melding()]);

    expect(uitkomsten.map((u) => u.alVerwerkt)).toEqual([false, true]);
    expect(await opslag.volgendFactuurnummer('v1', 2026)).toBe(2);
  });

  test('maakt geen tweede factuur voor een volgende termijn', async () => {
    await melding();
    const termijn = await dienst.maakBetaling({ ...verzoek, idempotentieSleutel: 'termijn-2' });
    await opslag.bewaarBetaling({
      verwijzing: termijn.verwijzing,
      bestellingId: 'b1',
      bedragCenten: 10000,
      valuta: 'EUR',
      status: 'OPEN',
    });
    dienst.zetStatus(termijn.verwijzing, 'BETAALD');

    const uitkomst = await melding(termijn.verwijzing);

    expect(uitkomst).toMatchObject({ status: 'BETAALD', alVerwerkt: false });
    expect(uitkomst.factuur).toBeUndefined();
  });

  test('herstelt na een fout halverwege zonder tweede factuur', async () => {
    const bewaar = opslag.bewaarBetaling.bind(opslag);
    opslag.bewaarBetaling = () => Promise.reject(new Error('database weg'));
    await expect(melding()).rejects.toThrow('database weg');
    opslag.bewaarBetaling = bewaar;

    const uitkomst = await melding();

    expect(uitkomst).toMatchObject({ status: 'BETAALD', factuur: { nummer: '2026-0001' } });
    expect(await opslag.volgendFactuurnummer('v1', 2026)).toBe(2);
  });
});
