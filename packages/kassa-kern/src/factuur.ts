import type { Verkoper } from './aanbod';
import type { Bestelling, Bestelregel, Klant } from './bestelling';
import type { BtwGroep, PrijsWeergave } from './btw';
import { KassaFout } from './fout';

export interface Factuur {
  soort: 'FACTUUR' | 'CREDIT';
  nummer: string;
  datum: Date;
  bestellingId: string;
  verkoper: Verkoper;
  klant: Klant;
  prijsWeergave: PrijsWeergave;
  regels: Bestelregel[];
  kortingCenten: number;
  btw: BtwGroep[];
  totaalExclCenten: number;
  totaalBtwCenten: number;
  totaalInclCenten: number;
  /** Staat buiten de totalen, zie de specificatie. */
  termijnToeslagCenten: number;
  verwijstNaar?: string;
}

const jaarInNederland = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Europe/Amsterdam',
  year: 'numeric',
});

export function factuurJaar(datum: Date): number {
  return Number(jaarInNederland.format(datum));
}

export function factuurNummer(
  prefix: string | undefined,
  volgnummer: number,
  datum: Date,
): string {
  if (!Number.isSafeInteger(volgnummer) || volgnummer < 1) {
    throw new KassaFout('ONGELDIGE_INVOER', `volgnummer: ${volgnummer}`);
  }
  return `${prefix ?? ''}${factuurJaar(datum)}-${String(volgnummer).padStart(4, '0')}`;
}

/** Het argument nummer is het volgnummer binnen de reeks van deze verkoper en dit jaar. */
export function maakFactuur(
  bestelling: Bestelling,
  verkoper: Verkoper,
  nummer: number,
  nu: Date,
): Factuur {
  if (bestelling.status !== 'BETAALD' && bestelling.totaalInclCenten !== 0) {
    throw new KassaFout('NIET_BETAALD', bestelling.id);
  }
  if (verkoper.id !== bestelling.verkoper.id) {
    throw new KassaFout('ONGELDIGE_INVOER', 'verkoper hoort niet bij de bestelling');
  }
  return {
    soort: 'FACTUUR',
    nummer: factuurNummer(verkoper.factuurPrefix, nummer, nu),
    datum: new Date(nu),
    bestellingId: bestelling.id,
    verkoper: { ...verkoper },
    klant: { ...bestelling.klant },
    prijsWeergave: bestelling.verkoper.prijsWeergave,
    regels: bestelling.regels.map((r) => ({ ...r })),
    kortingCenten: bestelling.kortingCenten,
    btw: bestelling.btw.map((g) => ({ ...g })),
    totaalExclCenten: bestelling.totaalExclCenten,
    totaalBtwCenten: bestelling.totaalBtwCenten,
    totaalInclCenten: bestelling.totaalInclCenten,
    termijnToeslagCenten: bestelling.termijnToeslagCenten ?? 0,
  };
}

/** Draait het teken om, zonder -0 op te leveren. */
const min = (centen: number): number => (centen === 0 ? 0 : -centen);

function creditRegel(regel: Bestelregel): Bestelregel {
  return {
    ...regel,
    stukprijsCenten: min(regel.stukprijsCenten),
    regelTotaalCenten: min(regel.regelTotaalCenten),
    kortingCenten: min(regel.kortingCenten),
    exclCenten: min(regel.exclCenten),
    btwCenten: min(regel.btwCenten),
    inclCenten: min(regel.inclCenten),
  };
}

export function maakCreditfactuur(factuur: Factuur, nummer: number, nu: Date): Factuur {
  if (factuur.soort !== 'FACTUUR') {
    throw new KassaFout('ONGELDIGE_INVOER', 'een creditfactuur kan niet gecrediteerd worden');
  }
  return {
    ...factuur,
    soort: 'CREDIT',
    nummer: factuurNummer(factuur.verkoper.factuurPrefix, nummer, nu),
    datum: new Date(nu),
    verkoper: { ...factuur.verkoper },
    klant: { ...factuur.klant },
    regels: factuur.regels.map(creditRegel),
    kortingCenten: min(factuur.kortingCenten),
    btw: factuur.btw.map((g) => ({
      tarief: g.tarief,
      grondslagCenten: min(g.grondslagCenten),
      btwCenten: min(g.btwCenten),
      inclCenten: min(g.inclCenten),
    })),
    totaalExclCenten: min(factuur.totaalExclCenten),
    totaalBtwCenten: min(factuur.totaalBtwCenten),
    totaalInclCenten: min(factuur.totaalInclCenten),
    termijnToeslagCenten: min(factuur.termijnToeslagCenten),
    verwijstNaar: factuur.nummer,
  };
}
