import type { Bestelling } from './bestelling';
import type { Betaling } from './betaling';
import type { Factuur } from './factuur';

export interface Opslag {
  vindBetaling(verwijzing: string): Promise<Betaling | undefined>;
  bewaarBetaling(betaling: Betaling): Promise<void>;
  vindBestelling(id: string): Promise<Bestelling | undefined>;
  bewaarBestelling(bestelling: Bestelling): Promise<void>;
  /** In een echte database hoort dit in dezelfde transactie als bewaarFactuur. */
  volgendFactuurnummer(verkoperId: string, jaar: number): Promise<number>;
  bewaarFactuur(factuur: Factuur, betalingVerwijzing?: string): Promise<void>;
  vindFactuurBijBetaling(verwijzing: string): Promise<Factuur | undefined>;
}

function kopie<T>(waarde: T | undefined): T | undefined {
  return waarde === undefined ? undefined : structuredClone(waarde);
}

/** Opslag in het geheugen, voor tests. */
export class GeheugenOpslag implements Opslag {
  readonly #betalingen = new Map<string, Betaling>();
  readonly #bestellingen = new Map<string, Bestelling>();
  readonly #tellers = new Map<string, number>();
  readonly #facturen = new Map<string, Factuur>();
  readonly #factuurBijBetaling = new Map<string, string>();

  async vindBetaling(verwijzing: string) {
    return kopie(this.#betalingen.get(verwijzing));
  }

  async bewaarBetaling(betaling: Betaling) {
    this.#betalingen.set(betaling.verwijzing, structuredClone(betaling));
  }

  async vindBestelling(id: string) {
    return kopie(this.#bestellingen.get(id));
  }

  async bewaarBestelling(bestelling: Bestelling) {
    this.#bestellingen.set(bestelling.id, structuredClone(bestelling));
  }

  async volgendFactuurnummer(verkoperId: string, jaar: number) {
    const sleutel = JSON.stringify([verkoperId, jaar]);
    const nummer = (this.#tellers.get(sleutel) ?? 0) + 1;
    this.#tellers.set(sleutel, nummer);
    return nummer;
  }

  async bewaarFactuur(factuur: Factuur, betalingVerwijzing?: string) {
    const sleutel = JSON.stringify([factuur.verkoper.id, factuur.nummer]);
    this.#facturen.set(sleutel, structuredClone(factuur));
    if (betalingVerwijzing !== undefined) {
      this.#factuurBijBetaling.set(betalingVerwijzing, sleutel);
    }
  }

  async vindFactuurBijBetaling(verwijzing: string) {
    const sleutel = this.#factuurBijBetaling.get(verwijzing);
    return sleutel === undefined ? undefined : kopie(this.#facturen.get(sleutel));
  }
}
