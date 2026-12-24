import { describe, expect, test } from 'vitest';
import { valideerAanbod } from './aanbod';
import { berekenBestelling, type Bestelling } from './bestelling';
import { BTW_TARIEVEN } from './btw';
import { maakFactuur } from './factuur';

const ZAAD = 20261224;
const AANTAL_BESTELLINGEN = 500;
const nu = new Date('2026-12-24T12:00:00Z');

/** mulberry32: kleine generator met een vaste uitkomst per zaad. */
function mulberry32(zaad: number): () => number {
  let staat = zaad >>> 0;
  return () => {
    staat = (staat + 0x6d2b79f5) >>> 0;
    let t = Math.imul(staat ^ (staat >>> 15), 1 | staat);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const kans = mulberry32(ZAAD);
const getal = (min: number, max: number) => min + Math.floor(kans() * (max - min + 1));
const kies = <T>(lijst: readonly T[]): T => lijst[getal(0, lijst.length - 1)] as T;
const tarief = () => kies(BTW_TARIEVEN);
/** Vaak kleine bedragen, want daar zitten de afrondingsgevallen. */
const bedrag = () => (kans() < 0.3 ? getal(0, 20) : getal(0, 500_000));

function soortVelden(): object {
  const soort = kies(['EENMALIG', 'ABONNEMENT', 'TERMIJNEN'] as const);
  if (soort === 'EENMALIG') return { soort };
  if (soort === 'TERMIJNEN') {
    return { soort, aantalTermijnen: getal(2, 12), termijnToeslagCenten: getal(0, 2000) };
  }
  const start = { eenmaligeStartCenten: bedrag(), startBtwTarief: tarief() };
  const proef = { proefDagen: getal(0, 30) };
  return { soort, interval: 'MAAND', ...(kans() < 0.6 ? start : {}), ...proef };
}

function willekeurig(nummer: number): Bestelling {
  const kassakoopjes = Array.from({ length: getal(0, 3) }, (_, i) => ({
    id: `k${i}`,
    naam: `Koopje ${i}`,
    prijsCenten: bedrag(),
    btwTarief: tarief(),
    actief: true,
  }));
  const aanbod = valideerAanbod({
    id: 'a1',
    verkoperId: 'v1',
    slug: 'a',
    naam: 'Product',
    prijsCenten: bedrag(),
    btwTarief: tarief(),
    actief: true,
    maxAantal: 9,
    kassakoopjes,
    ...soortVelden(),
  });
  const soort = kies(['PROCENT', 'VAST', 'GEEN'] as const);
  const waarde = soort === 'PROCENT' ? getal(1, 100) : bedrag();
  const invoer = {
    aanbodId: 'a1',
    aantal: getal(1, 9),
    kassakoopjeIds: kassakoopjes.filter(() => kans() < 0.6).map((k) => k.id),
    klant: { email: 'klant@example.com', naam: 'Klant' },
    ...(soort === 'GEEN' ? {} : { kortingscode: 'X' }),
  };
  const gegevens = {
    bestellingId: `b${nummer}`,
    verkoper: {
      id: 'v1',
      naam: 'Zaak',
      prijsWeergave: kies(['INCL', 'EXCL'] as const),
      kvk: '1',
      adres: 'S 1',
    },
    aanbod,
    kortingscode:
      soort === 'GEEN' ? undefined : { code: 'X', soort, waarde, gebruikt: 0, actief: true },
    gebruikDoorKlant: 0,
  };
  return berekenBestelling(invoer, gegevens, nu);
}

function alleGetallen(waarde: unknown): number[] {
  if (typeof waarde === 'number') return [waarde];
  if (typeof waarde !== 'object' || waarde === null || waarde instanceof Date) return [];
  return Object.values(waarde).flatMap(alleGetallen);
}

const som = (getallen: number[]) => getallen.reduce((a, b) => a + b, 0);
const bestellingen = Array.from({ length: AANTAL_BESTELLINGEN }, (_, i) => willekeurig(i));

describe(`eigenschappen van ${AANTAL_BESTELLINGEN} willekeurige bestellingen`, () => {
  test('de steekproef dekt alle vormen', () => {
    expect(bestellingen.some((b) => b.verkoper.prijsWeergave === 'INCL')).toBe(true);
    expect(bestellingen.some((b) => b.verkoper.prijsWeergave === 'EXCL')).toBe(true);
    expect(bestellingen.some((b) => b.kortingCenten > 0 && b.btw.length > 1)).toBe(true);
    expect(bestellingen.some((b) => b.termijnen?.length)).toBe(true);
    expect(bestellingen.some((b) => b.eersteIncassoOp)).toBe(true);
    expect(bestellingen.some((b) => b.totaalInclCenten === 0)).toBe(true);
  });

  test.each(bestellingen.map((b) => [b.id, b] as const))('%s klopt', (_id, b) => {
    const getallen = alleGetallen(b);
    expect(getallen.every((n) => Number.isSafeInteger(n) && n >= 0)).toBe(true);
    expect(b.totaalExclCenten + b.totaalBtwCenten).toBe(b.totaalInclCenten);
    expect(som(b.regels.map((r) => r.kortingCenten))).toBe(b.kortingCenten);
    expect(som(b.regels.map((r) => r.exclCenten))).toBe(b.totaalExclCenten);
    expect(som(b.regels.map((r) => r.btwCenten))).toBe(b.totaalBtwCenten);
    expect(som(b.regels.map((r) => r.inclCenten))).toBe(b.totaalInclCenten);
    const netto = som(b.regels.map((r) => r.regelTotaalCenten)) - b.kortingCenten;
    const { prijsWeergave } = b.verkoper;
    expect(netto).toBe(prijsWeergave === 'INCL' ? b.totaalInclCenten : b.totaalExclCenten);
    if (b.termijnen?.length) {
      expect(som(b.termijnen)).toBe(b.totaalInclCenten + (b.termijnToeslagCenten ?? 0));
    }
  });

  test('de factuur telt op: regels min korting is het totaal', () => {
    for (const b of bestellingen) {
      const f = maakFactuur({ ...b, status: 'BETAALD' }, b.verkoper, 1, nu);
      const netto = som(f.regels.map((r) => r.regelTotaalCenten)) - f.kortingCenten;
      const btwErbij = f.prijsWeergave === 'EXCL' ? f.totaalBtwCenten : 0;
      expect(netto + btwErbij).toBe(f.totaalInclCenten);
    }
  });
});
