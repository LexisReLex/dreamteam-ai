import { z } from 'zod';
import type { Bestelling } from './bestelling';
import { factuurJaar, maakFactuur, type Factuur } from './factuur';
import { KassaFout } from './fout';
import { eisCenten } from './geld';
import type { Opslag } from './opslag';

export const BETAAL_STATUSSEN = [
  'OPEN',
  'BETAALD',
  'MISLUKT',
  'VERLOPEN',
  'GEANNULEERD',
  'TERUGBETAALD',
  'TERUGGEBOEKT',
] as const;
export type BetaalStatus = (typeof BETAAL_STATUSSEN)[number];

export interface BetaalVerzoek {
  bedragCenten: number;
  valuta: 'EUR';
  omschrijving: string;
  bestellingId: string;
  idempotentieSleutel: string;
  klantRef?: string;
  reeks?: 'EERSTE' | 'TERUGKEREND';
}

const dienstBetalingSchema = z.object({
  verwijzing: z.string().min(1),
  bestellingId: z.string().min(1),
  bedragCenten: z.number().int().nonnegative(),
  valuta: z.string(),
  status: z.enum(BETAAL_STATUSSEN),
});

/** Een betaling zoals de betaaldienst die teruggeeft. */
export type DienstBetaling = z.infer<typeof dienstBetalingSchema>;

/** Een betaling zoals wij die zelf bewaren. */
export interface Betaling {
  verwijzing: string;
  bestellingId: string;
  bedragCenten: number;
  valuta: 'EUR';
  status: BetaalStatus;
  betaaldOp?: Date;
}

export interface Terugbetaling {
  terugbetalingId: string;
  verwijzing: string;
  centen: number;
}

export interface BetaalDienst {
  maakBetaling(verzoek: BetaalVerzoek): Promise<DienstBetaling>;
  haalBetaling(verwijzing: string): Promise<DienstBetaling>;
  betaalTerug(verwijzing: string, centen: number, sleutel: string): Promise<Terugbetaling>;
}

export function magOvergang(van: BetaalStatus, naar: BetaalStatus): boolean {
  if (van === 'OPEN') return naar !== 'OPEN';
  return van === 'BETAALD' && (naar === 'TERUGBETAALD' || naar === 'TERUGGEBOEKT');
}

/** Betaaldienst in het geheugen, voor tests en ontwikkeling. */
export class NepBetaalDienst implements BetaalDienst {
  readonly #betalingen = new Map<string, DienstBetaling>();
  readonly #perSleutel = new Map<string, string>();
  readonly #terug = new Map<string, Terugbetaling>();

  get aantalBetalingen(): number {
    return this.#betalingen.size;
  }

  async maakBetaling(verzoek: BetaalVerzoek): Promise<DienstBetaling> {
    const bestaand = this.#perSleutel.get(verzoek.idempotentieSleutel);
    if (bestaand !== undefined) {
      return this.haalBetaling(bestaand);
    }
    const verwijzing = `nep_${this.#betalingen.size + 1}`;
    this.#betalingen.set(verwijzing, {
      verwijzing,
      bestellingId: verzoek.bestellingId,
      bedragCenten: eisCenten(verzoek.bedragCenten, 'bedrag'),
      valuta: verzoek.valuta,
      status: 'OPEN',
    });
    this.#perSleutel.set(verzoek.idempotentieSleutel, verwijzing);
    return this.haalBetaling(verwijzing);
  }

  async haalBetaling(verwijzing: string): Promise<DienstBetaling> {
    return { ...this.#vind(verwijzing) };
  }

  async betaalTerug(verwijzing: string, centen: number, sleutel: string) {
    const eerder = this.#terug.get(sleutel);
    if (eerder) {
      return { ...eerder };
    }
    const betaling = this.#vind(verwijzing);
    if (betaling.status !== 'BETAALD') {
      throw new KassaFout('NIET_BETAALD');
    }
    const alTerug = [...this.#terug.values()]
      .filter((t) => t.verwijzing === verwijzing)
      .reduce((som, t) => som + t.centen, 0);
    const open = betaling.bedragCenten - alTerug;
    if (eisCenten(centen, 'terugbetaling') === 0 || centen > open) {
      throw new KassaFout('ONGELDIG_BEDRAG', `terugbetaling: ${centen}, open: ${open}`);
    }
    const terugbetaling = { terugbetalingId: `terug_${this.#terug.size + 1}`, verwijzing, centen };
    this.#terug.set(sleutel, terugbetaling);
    if (centen === open) {
      this.zetStatus(verwijzing, 'TERUGBETAALD');
    }
    return { ...terugbetaling };
  }

  zetStatus(verwijzing: string, status: BetaalStatus): void {
    this.zetAntwoord(verwijzing, { status });
  }

  /** Laat de dienst iets anders antwoorden, om afwijkingen te testen. */
  zetAntwoord(verwijzing: string, afwijking: Partial<DienstBetaling>): void {
    this.#betalingen.set(verwijzing, { ...this.#vind(verwijzing), ...afwijking });
  }

  #vind(verwijzing: string): DienstBetaling {
    const betaling = this.#betalingen.get(verwijzing);
    if (!betaling) {
      throw new KassaFout('BETALING_ONBEKEND', verwijzing);
    }
    return betaling;
  }
}

export interface MeldingUitkomst {
  status: BetaalStatus;
  alVerwerkt: boolean;
  signaal?: 'TOEGANG_INTREKKEN';
  /** De factuur die bij deze betaling hoort, als die er is. */
  factuur?: Factuur;
}

async function uitkomstVan(
  betaling: Betaling,
  alVerwerkt: boolean,
  opslag: Opslag,
): Promise<MeldingUitkomst> {
  const intrekken = betaling.status === 'TERUGGEBOEKT' && betaling.betaaldOp !== undefined;
  const factuur = await opslag.vindFactuurBijBetaling(betaling.verwijzing);
  return {
    ...(factuur ? { factuur } : {}),
    status: betaling.status,
    alVerwerkt,
    ...(intrekken ? { signaal: 'TOEGANG_INTREKKEN' as const } : {}),
  };
}

async function controleerBijDienst(
  betaling: Betaling,
  dienst: BetaalDienst,
): Promise<BetaalStatus> {
  const gelezen = dienstBetalingSchema.safeParse(await dienst.haalBetaling(betaling.verwijzing));
  if (!gelezen.success || gelezen.data.verwijzing !== betaling.verwijzing) {
    throw new KassaFout('ONGELDIGE_INVOER', 'onbruikbaar antwoord van de betaaldienst');
  }
  const { valuta, bedragCenten, status } = gelezen.data;
  if (valuta !== betaling.valuta || bedragCenten !== betaling.bedragCenten) {
    throw new KassaFout('BEDRAG_KLOPT_NIET', `${valuta} ${bedragCenten}`);
  }
  return status;
}

/** Alleen de eerste betaling van een bestelling krijgt hier een factuur. */
async function factureer(
  betaald: Bestelling,
  verwijzing: string,
  opslag: Opslag,
  nu: Date,
): Promise<void> {
  if (await opslag.vindFactuurBijBetaling(verwijzing)) {
    return;
  }
  const { verkoper } = betaald;
  const nummer = await opslag.volgendFactuurnummer(verkoper.id, factuurJaar(nu));
  await opslag.bewaarFactuur(maakFactuur(betaald, verkoper, nummer, nu), verwijzing);
}

async function werkBestellingBij(betaling: Betaling, opslag: Opslag, nu: Date): Promise<void> {
  const bestelling = await opslag.vindBestelling(betaling.bestellingId);
  if (!bestelling) {
    throw new KassaFout('BESTELLING_ONBEKEND', betaling.bestellingId);
  }
  const { status } = betaling;
  const mislukt = status === 'MISLUKT' || status === 'VERLOPEN' || status === 'GEANNULEERD';
  // Een mislukte poging sluit de bestelling niet: de klant mag opnieuw betalen.
  if (mislukt || !magOvergang(bestelling.status, status)) {
    return;
  }
  const betaaldOp = status === 'BETAALD' ? { betaaldOp: new Date(nu) } : {};
  const bijgewerkt = { ...bestelling, status, ...betaaldOp };
  if (status === 'BETAALD') {
    await factureer(bijgewerkt, betaling.verwijzing, opslag, nu);
  }
  await opslag.bewaarBestelling(bijgewerkt);
}

const wachtrijen = new WeakMap<Opslag, Map<string, Promise<unknown>>>();

/**
 * Voert taken met dezelfde sleutel na elkaar uit, binnen dit proces. Met meer
 * processen moet de database dit met een transactie of unieke sleutel afdwingen.
 */
async function naElkaar<T>(opslag: Opslag, sleutel: string, taak: () => Promise<T>): Promise<T> {
  const rij = wachtrijen.get(opslag) ?? new Map<string, Promise<unknown>>();
  wachtrijen.set(opslag, rij);
  const deze = (rij.get(sleutel) ?? Promise.resolve()).then(taak, taak);
  rij.set(sleutel, deze);
  try {
    return await deze;
  } finally {
    if (rij.get(sleutel) === deze) rij.delete(sleutel);
  }
}

async function leesBetaling(verwijzing: string, opslag: Opslag): Promise<Betaling> {
  const betaling = await opslag.vindBetaling(verwijzing);
  if (!betaling) {
    throw new KassaFout('BETALING_ONBEKEND', verwijzing);
  }
  return betaling;
}

async function verwerk(
  verwijzing: string,
  opslag: Opslag,
  dienst: BetaalDienst,
  nu: Date,
): Promise<MeldingUitkomst> {
  const betaling = await leesBetaling(verwijzing, opslag);
  const status = await controleerBijDienst(betaling, dienst);
  if (!magOvergang(betaling.status, status)) {
    return uitkomstVan(betaling, true, opslag);
  }
  const betaaldOp = status === 'BETAALD' ? { betaaldOp: new Date(nu) } : {};
  const bijgewerkt: Betaling = { ...betaling, status, ...betaaldOp };
  // De betaling als laatste bewaren: gaat er eerder iets mis, dan kan de melding opnieuw.
  await werkBestellingBij(bijgewerkt, opslag, nu);
  await opslag.bewaarBetaling(bijgewerkt);
  return uitkomstVan(bijgewerkt, false, opslag);
}

/**
 * Verwerkt een melding van de betaaldienst. Alleen de verwijzing wordt gebruikt,
 * de rest komt uit de eigen opslag en van de dienst zelf.
 */
export async function verwerkMelding(
  verwijzing: unknown,
  opslag: Opslag,
  dienst: BetaalDienst,
  nu: Date,
): Promise<MeldingUitkomst> {
  const gelezen = z.string().min(1).safeParse(verwijzing);
  if (!gelezen.success) {
    throw new KassaFout('ONGELDIGE_INVOER', 'verwijzing ontbreekt');
  }
  const { bestellingId } = await leesBetaling(gelezen.data, opslag);
  return naElkaar(opslag, bestellingId, () => verwerk(gelezen.data, opslag, dienst, nu));
}
