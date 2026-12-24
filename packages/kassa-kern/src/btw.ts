import { eisCenten, rondBreuk, verdeelNaarRato } from './geld';

export const BTW_TARIEVEN = ['HOOG', 'LAAG', 'NUL', 'VRIJ'] as const;
export type BtwTarief = (typeof BTW_TARIEVEN)[number];
export type PrijsWeergave = 'INCL' | 'EXCL';

const PERCENTAGES: Readonly<Record<BtwTarief, number>> = { HOOG: 21, LAAG: 9, NUL: 0, VRIJ: 0 };

export interface Splitsing {
  exclCenten: number;
  btwCenten: number;
  inclCenten: number;
}

export interface BtwRegel {
  /** Bedrag in de prijsweergave van de verkoper. */
  bedragCenten: number;
  btwTarief: BtwTarief;
}

export interface BtwGroep {
  tarief: BtwTarief;
  grondslagCenten: number;
  btwCenten: number;
  inclCenten: number;
}

export function splitsBtw(
  bedragCenten: number,
  tarief: BtwTarief,
  weergave: PrijsWeergave,
): Splitsing {
  eisCenten(bedragCenten, 'bedrag');
  const procent = PERCENTAGES[tarief];
  if (weergave === 'INCL') {
    const btwCenten = rondBreuk(bedragCenten * procent, 100 + procent);
    return { exclCenten: bedragCenten - btwCenten, btwCenten, inclCenten: bedragCenten };
  }
  const btwCenten = rondBreuk(bedragCenten * procent, 100);
  const inclCenten = eisCenten(bedragCenten + btwCenten, 'bedrag incl. btw');
  return { exclCenten: bedragCenten, btwCenten, inclCenten };
}

function somVanTarief(regels: readonly BtwRegel[], tarief: BtwTarief): number {
  const som = regels
    .filter((r) => r.btwTarief === tarief)
    .reduce((totaal, r) => totaal + eisCenten(r.bedragCenten, 'bedrag'), 0);
  return eisCenten(som, 'som per tarief');
}

export function btwOverzicht(regels: readonly BtwRegel[], weergave: PrijsWeergave): BtwGroep[] {
  return BTW_TARIEVEN.filter((t) => regels.some((r) => r.btwTarief === t)).map((tarief) => {
    const splitsing = splitsBtw(somVanTarief(regels, tarief), tarief, weergave);
    return {
      tarief,
      grondslagCenten: splitsing.exclCenten,
      btwCenten: splitsing.btwCenten,
      inclCenten: splitsing.inclCenten,
    };
  });
}

/**
 * Btw per regel. De btw van een tarief wordt over de som berekend en daarna naar rato
 * over de regels verdeeld, zodat de regels exact optellen tot het overzicht.
 */
export function splitsRegelsBtw(
  regels: readonly BtwRegel[],
  weergave: PrijsWeergave,
): Splitsing[] {
  const btwPerRegel = regels.map(() => 0);
  for (const groep of btwOverzicht(regels, weergave)) {
    const posities = regels.flatMap((r, i) => (r.btwTarief === groep.tarief ? [i] : []));
    const gewichten = posities.map((i) => regels[i]?.bedragCenten ?? 0);
    const delen = verdeelNaarRato(groep.btwCenten, gewichten);
    posities.forEach((positie, i) => {
      btwPerRegel[positie] = delen[i] ?? 0;
    });
  }
  return regels.map(({ bedragCenten }, i) => {
    const btwCenten = btwPerRegel[i] ?? 0;
    return weergave === 'INCL'
      ? { exclCenten: bedragCenten - btwCenten, btwCenten, inclCenten: bedragCenten }
      : { exclCenten: bedragCenten, btwCenten, inclCenten: bedragCenten + btwCenten };
  });
}
