import { z } from 'zod';
import { valideerAanbod, type Aanbod, type Upsell, type Verkoper } from './aanbod';
import type { BetaalStatus } from './betaling';
import { btwOverzicht, splitsRegelsBtw, type BtwGroep, type BtwTarief, type Splitsing } from './btw';
import { KassaFout } from './fout';
import { eisCenten, verdeelNaarRato } from './geld';
import {
  berekenKorting,
  controleerCode,
  kortingscodeSchema,
  zelfdeCode,
  type Kortingscode,
} from './korting';

const tekst = z.string().trim().min(1);

export const klantSchema = z.strictObject({ email: z.email(), naam: tekst });

export const bestelInvoerSchema = z.strictObject({
  aanbodId: tekst,
  aantal: z.number(),
  kassakoopjeIds: z
    .array(tekst)
    .refine((ids) => new Set(ids).size === ids.length, { message: 'dubbel kassakoopje' }),
  kortingscode: tekst.optional(),
  klant: klantSchema,
  verwachtTotaalCenten: z.number().int().nonnegative().optional(),
});

export type BestelInvoer = z.infer<typeof bestelInvoerSchema>;
export type Klant = z.infer<typeof klantSchema>;

export interface BestelGegevens {
  /** De kern maakt zelf geen ids, die komen van de aanroeper. */
  bestellingId: string;
  verkoper: Verkoper;
  aanbod?: Aanbod | undefined;
  kortingscode?: Kortingscode | undefined;
  gebruikDoorKlant: number;
}

export type RegelSoort = 'HOOFD' | 'KASSAKOOPJE' | 'START' | 'TOESLAG';

interface Basisregel {
  soort: RegelSoort;
  naam: string;
  aantal: number;
  stukprijsCenten: number;
  btwTarief: BtwTarief;
  regelTotaalCenten: number;
}

export interface Bestelregel extends Basisregel, Splitsing {
  kortingCenten: number;
}

export type UpsellStand = 'UPSELL' | 'DOWNSELL' | 'AFGESLOTEN';

export interface Bestelling {
  id: string;
  status: BetaalStatus;
  aangemaaktOp: Date;
  betaaldOp?: Date;
  aanbodId: string;
  verkoper: Verkoper;
  klant: Klant;
  regels: Bestelregel[];
  subtotaalCenten: number;
  kortingCenten: number;
  kortingscode?: string;
  btw: BtwGroep[];
  totaalExclCenten: number;
  totaalBtwCenten: number;
  totaalInclCenten: number;
  nuTeBetalenCenten: number;
  eersteIncassoOp?: Date;
  termijnen?: number[];
  upsell?: Upsell;
  upsellStand: UpsellStand;
  bovenliggendeBestellingId?: string;
  idempotentieSleutel?: string;
}

const DAG_MS = 24 * 60 * 60 * 1000;

function leesInvoer(ruw: unknown): BestelInvoer {
  const uitkomst = bestelInvoerSchema.safeParse(ruw);
  if (!uitkomst.success) {
    const reden = uitkomst.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
    throw new KassaFout('ONGELDIGE_INVOER', reden.join('; '));
  }
  return uitkomst.data;
}

function leesAanbod(invoer: BestelInvoer, gegevens: BestelGegevens): Aanbod {
  const aanbod = gegevens.aanbod ? valideerAanbod(gegevens.aanbod) : undefined;
  const beschikbaar =
    aanbod?.actief &&
    aanbod.id === invoer.aanbodId &&
    aanbod.verkoperId === gegevens.verkoper.id;
  if (!aanbod || !beschikbaar) {
    throw new KassaFout('AANBOD_NIET_BESCHIKBAAR');
  }
  const { aantal } = invoer;
  if (!Number.isInteger(aantal) || aantal < 1 || aantal > aanbod.maxAantal) {
    throw new KassaFout('ONGELDIG_AANTAL', `aantal: ${aantal}`);
  }
  return aanbod;
}

function maakRegel(
  soort: RegelSoort,
  naam: string,
  aantal: number,
  stukprijsCenten: number,
  btwTarief: BtwTarief,
): Basisregel {
  const regelTotaalCenten = eisCenten(aantal * stukprijsCenten, 'regeltotaal');
  return { soort, naam, aantal, stukprijsCenten, btwTarief, regelTotaalCenten };
}

function bouwRegels(invoer: BestelInvoer, aanbod: Aanbod): Basisregel[] {
  const { naam, prijsCenten, btwTarief } = aanbod;
  const hoofd = maakRegel('HOOFD', naam, invoer.aantal, prijsCenten, btwTarief);
  const koopjes = invoer.kassakoopjeIds.map((id) => {
    const koopje = aanbod.kassakoopjes.find((k) => k.id === id && k.actief);
    if (!koopje) {
      throw new KassaFout('KASSAKOOPJE_NIET_BESCHIKBAAR', id);
    }
    return maakRegel('KASSAKOOPJE', koopje.naam, 1, koopje.prijsCenten, koopje.btwTarief);
  });
  if (aanbod.soort === 'TERMIJNEN' && aanbod.termijnToeslagCenten) {
    const toeslag = aanbod.termijnToeslagCenten;
    return [hoofd, ...koopjes, maakRegel('TOESLAG', 'Termijntoeslag', 1, toeslag, btwTarief)];
  }
  if (aanbod.soort !== 'ABONNEMENT' || !aanbod.eenmaligeStartCenten || !aanbod.startBtwTarief) {
    return [hoofd, ...koopjes];
  }
  const startNaam = `${naam} (eenmalige start)`;
  const start = aanbod.eenmaligeStartCenten;
  return [hoofd, ...koopjes, maakRegel('START', startNaam, 1, start, aanbod.startBtwTarief)];
}

function kortingsbasis(regel: Basisregel): number {
  return regel.soort === 'START' || regel.soort === 'TOESLAG' ? 0 : regel.regelTotaalCenten;
}

function bepaalKorting(
  invoer: BestelInvoer,
  gegevens: BestelGegevens,
  basisCenten: number,
  nu: Date,
): { kortingCenten: number; kortingscode?: string } {
  if (invoer.kortingscode === undefined) {
    return { kortingCenten: 0 };
  }
  const gevonden = gegevens.kortingscode;
  const past = gevonden && zelfdeCode(invoer.kortingscode, gevonden.code);
  const gelezen = past ? kortingscodeSchema.safeParse(gevonden) : undefined;
  if (gelezen && !gelezen.success) {
    throw new KassaFout('ONGELDIGE_INVOER', 'kortingscode is niet goed ingesteld');
  }
  const code = gelezen?.data;
  const uitkomst = controleerCode(code, {
    nu,
    subtotaalCenten: basisCenten,
    aanbodId: invoer.aanbodId,
    gebruikDoorKlant: gegevens.gebruikDoorKlant,
  });
  if (!uitkomst.geldig || !code) {
    throw new KassaFout('KORTINGSCODE_ONGELDIG', uitkomst.geldig ? 'ONBEKEND' : uitkomst.reden);
  }
  return { kortingCenten: berekenKorting(code, basisCenten), kortingscode: code.code };
}

type Betaalplan = Pick<
  Bestelling,
  'nuTeBetalenCenten' | 'eersteIncassoOp' | 'termijnen'
>;

function termijnPlan(totaal: number, aantal: number): Betaalplan {
  if (totaal === 0) {
    return { nuTeBetalenCenten: 0, termijnen: [] };
  }
  const rest = totaal % aantal;
  const basis = (totaal - rest) / aantal;
  const termijnen = Array.from({ length: aantal }, (_, i) => (i === 0 ? basis + rest : basis));
  return { nuTeBetalenCenten: basis + rest, termijnen };
}

function betaalplan(aanbod: Aanbod, regels: Bestelregel[], totaal: number, nu: Date): Betaalplan {
  if (aanbod.soort === 'TERMIJNEN') {
    return termijnPlan(totaal, aanbod.aantalTermijnen);
  }
  if (aanbod.soort === 'ABONNEMENT' && aanbod.proefDagen) {
    // Tijdens de proef betaalt de klant alleen wat eenmalig is: de start en de kassakoopjes.
    const eenmalig = regels.filter((r) => r.soort !== 'HOOFD');
    return {
      nuTeBetalenCenten: somVan(eenmalig, (r) => r.inclCenten),
      eersteIncassoOp: new Date(nu.getTime() + aanbod.proefDagen * DAG_MS),
    };
  }
  return { nuTeBetalenCenten: totaal };
}

function somVan<T>(lijst: readonly T[], veld: (item: T) => number): number {
  return eisCenten(
    lijst.reduce((som, item) => som + veld(item), 0),
    'som',
  );
}

function prijsRegels(basis: Basisregel[], kortingCenten: number, verkoper: Verkoper) {
  const delen = verdeelNaarRato(kortingCenten, basis.map(kortingsbasis));
  const metKorting = basis.map((regel, i) => ({ ...regel, kortingCenten: delen[i] ?? 0 }));
  const netto = metKorting.map((r) => ({
    bedragCenten: r.regelTotaalCenten - r.kortingCenten,
    btwTarief: r.btwTarief,
  }));
  const splitsingen = splitsRegelsBtw(netto, verkoper.prijsWeergave);
  const regels = metKorting.map((r, i) => ({ ...r, ...(splitsingen[i] as Splitsing) }));
  return { regels, btw: btwOverzicht(netto, verkoper.prijsWeergave) };
}

/** Rekent een bestelling uit met alleen de eigen prijzen. */
export function berekenBestelling(
  ruweInvoer: unknown,
  gegevens: BestelGegevens,
  nu: Date,
): Bestelling {
  const invoer = leesInvoer(ruweInvoer);
  const aanbod = leesAanbod(invoer, gegevens);
  const alle = bouwRegels(invoer, aanbod);
  const kortbaar = somVan(alle, kortingsbasis);
  const korting = bepaalKorting(invoer, gegevens, kortbaar, nu);
  // Is alles weggekort, dan valt er niets in termijnen te betalen en vervalt de toeslag.
  const gratis = kortbaar > 0 && korting.kortingCenten >= kortbaar;
  const basis = gratis ? alle.filter((r) => r.soort !== 'TOESLAG') : alle;
  const { regels, btw } = prijsRegels(basis, korting.kortingCenten, gegevens.verkoper);
  const totaalInclCenten = somVan(btw, (g) => g.inclCenten);
  const verwacht = invoer.verwachtTotaalCenten;
  if (verwacht !== undefined && verwacht !== totaalInclCenten) {
    throw new KassaFout('TOTAAL_GEWIJZIGD', `verwacht ${verwacht}, nu ${totaalInclCenten}`);
  }
  return {
    id: gegevens.bestellingId,
    status: 'OPEN',
    aangemaaktOp: new Date(nu),
    aanbodId: aanbod.id,
    verkoper: { ...gegevens.verkoper },
    klant: invoer.klant,
    regels,
    subtotaalCenten: somVan(basis, (r) => r.regelTotaalCenten),
    ...korting,
    btw,
    totaalExclCenten: somVan(btw, (g) => g.grondslagCenten),
    totaalBtwCenten: somVan(btw, (g) => g.btwCenten),
    totaalInclCenten,
    ...betaalplan(aanbod, regels, totaalInclCenten, nu),
    ...(aanbod.upsell ? { upsell: aanbod.upsell } : {}),
    upsellStand: 'UPSELL',
  };
}
