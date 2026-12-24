import { z } from 'zod';
import type { Downsell } from './aanbod';
import type { Bestelling } from './bestelling';
import { btwOverzicht, splitsBtw } from './btw';
import { KassaFout } from './fout';

const UPSELL_VENSTER_MS = 30 * 60 * 1000;

const keuzeSchema = z.enum(['JA', 'NEE']);
export type UpsellKeuze = z.infer<typeof keuzeSchema>;

export interface UpsellContext {
  nu: Date;
  toestemming?: { toestemmingEenKlik: boolean; tijdstip?: Date } | undefined;
  machtigingGeldig: boolean;
}

export type UpsellWeigering =
  | 'NIET_BETAALD'
  | 'GEEN_UPSELL'
  | 'GEEN_TOESTEMMING'
  | 'GEEN_MACHTIGING'
  | 'AL_BEANTWOORD'
  | 'TE_LAAT';

export type UpsellUitkomst = { mag: true } | { mag: false; reden: UpsellWeigering };

export interface UpsellResultaat {
  /** De oorspronkelijke bestelling met de nieuwe stand. */
  bestelling: Bestelling;
  upsellBestelling?: Bestelling;
  volgendAanbod?: Downsell;
}

/** De weigerredenen die alleen van de bestelling en de tijd afhangen. */
function bestellingWeigering(bestelling: Bestelling, nu: Date): UpsellWeigering | undefined {
  const { status, betaaldOp, upsell, upsellStand } = bestelling;
  if (status !== 'BETAALD' || !betaaldOp) return 'NIET_BETAALD';
  if (!upsell) return 'GEEN_UPSELL';
  if (upsellStand === 'AFGESLOTEN') return 'AL_BEANTWOORD';
  if (nu.getTime() - betaaldOp.getTime() > UPSELL_VENSTER_MS) return 'TE_LAAT';
  return undefined;
}

export function magUpsell(bestelling: Bestelling, context: UpsellContext): UpsellUitkomst {
  const { toestemming, machtigingGeldig, nu } = context;
  const reden = bestellingWeigering(bestelling, nu);
  if (reden) return { mag: false, reden };
  if (!toestemming?.toestemmingEenKlik || !toestemming.tijdstip) {
    return { mag: false, reden: 'GEEN_TOESTEMMING' };
  }
  if (!machtigingGeldig) return { mag: false, reden: 'GEEN_MACHTIGING' };
  return { mag: true };
}

function losseBestelling(origineel: Bestelling, aanbod: Downsell, nu: Date): Bestelling {
  const { naam, prijsCenten, btwTarief } = aanbod;
  const { prijsWeergave } = origineel.verkoper;
  const splitsing = splitsBtw(prijsCenten, btwTarief, prijsWeergave);
  const sleutel = `upsell:${origineel.id}:${aanbod.id}`;
  const regel = {
    soort: 'HOOFD' as const,
    naam,
    aantal: 1,
    stukprijsCenten: prijsCenten,
    btwTarief,
    regelTotaalCenten: prijsCenten,
    kortingCenten: 0,
    ...splitsing,
  };
  return {
    id: sleutel,
    idempotentieSleutel: sleutel,
    bovenliggendeBestellingId: origineel.id,
    status: 'OPEN',
    aangemaaktOp: new Date(nu),
    aanbodId: origineel.aanbodId,
    verkoper: { ...origineel.verkoper },
    klant: { ...origineel.klant },
    regels: [regel],
    subtotaalCenten: prijsCenten,
    kortingCenten: 0,
    btw: btwOverzicht([{ bedragCenten: prijsCenten, btwTarief }], prijsWeergave),
    totaalExclCenten: splitsing.exclCenten,
    totaalBtwCenten: splitsing.btwCenten,
    totaalInclCenten: splitsing.inclCenten,
    nuTeBetalenCenten: splitsing.inclCenten,
    upsellStand: 'AFGESLOTEN',
  };
}

/**
 * Verwerkt het antwoord op de upsell. Roep eerst magUpsell aan: toestemming en
 * machtiging worden hier niet gecontroleerd.
 */
export function maakUpsellBestelling(
  bestelling: Bestelling,
  keuze: UpsellKeuze,
  nu: Date,
): UpsellResultaat {
  if (!keuzeSchema.safeParse(keuze).success) {
    throw new KassaFout('ONGELDIGE_INVOER', 'keuze moet JA of NEE zijn');
  }
  const reden = bestellingWeigering(bestelling, nu);
  const { upsell, upsellStand } = bestelling;
  if (reden || !upsell) {
    throw new KassaFout('UPSELL_NIET_TOEGESTAAN', reden);
  }
  const { downsell, ...eerste } = upsell;
  const huidig = upsellStand === 'DOWNSELL' && downsell ? downsell : eerste;
  const dicht: Bestelling = { ...bestelling, upsellStand: 'AFGESLOTEN' };
  if (keuze === 'JA') {
    return { bestelling: dicht, upsellBestelling: losseBestelling(bestelling, huidig, nu) };
  }
  if (upsellStand === 'UPSELL' && downsell) {
    return { bestelling: { ...bestelling, upsellStand: 'DOWNSELL' }, volgendAanbod: downsell };
  }
  return { bestelling: dicht };
}
