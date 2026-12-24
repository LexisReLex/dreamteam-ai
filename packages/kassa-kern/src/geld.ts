import { KassaFout } from './fout';

export function isCenten(n: number): boolean {
  return Number.isSafeInteger(n);
}

export function eisCenten(n: number, naam: string): number {
  if (!isCenten(n) || n < 0) {
    throw new KassaFout('ONGELDIG_BEDRAG', `${naam}: ${n}`);
  }
  return n;
}

export function formatteerCenten(centen: number): string {
  if (!isCenten(centen)) {
    throw new KassaFout('ONGELDIG_BEDRAG', `bedrag: ${centen}`);
  }
  const absoluut = Math.abs(centen);
  const rest = absoluut % 100;
  const euros = String((absoluut - rest) / 100).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const teken = centen < 0 ? '-' : '';
  return `${teken}€ ${euros},${String(rest).padStart(2, '0')}`;
}

/** Deelt twee niet-negatieve gehele getallen en rondt half omhoog, zonder kommagetallen. */
export function rondBreuk(teller: number, noemer: number): number {
  const t = BigInt(teller);
  const n = BigInt(noemer);
  return Number((2n * t + n) / (2n * n));
}

/** Grootste-rest-methode. Bij gelijke rest gaat de eerste regel voor. */
export function verdeelNaarRato(totaalCenten: number, gewichten: readonly number[]): number[] {
  eisCenten(totaalCenten, 'totaal');
  const groot = gewichten.map((g) => BigInt(eisCenten(g, 'gewicht')));
  const som = groot.reduce((a, b) => a + b, 0n);
  if (som === 0n) {
    if (totaalCenten !== 0) {
      throw new KassaFout('ONGELDIG_BEDRAG', 'niets om het totaal over te verdelen');
    }
    return gewichten.map(() => 0);
  }
  const totaal = BigInt(totaalCenten);
  const delen = groot.map((g, index) => ({
    index,
    basis: (totaal * g) / som,
    rest: (totaal * g) % som,
  }));
  const over = Number(totaal - delen.reduce((a, d) => a + d.basis, 0n));
  const opRest = [...delen].sort((a, b) => Number(b.rest - a.rest) || a.index - b.index);
  const extra = new Set(opRest.slice(0, over).map((d) => d.index));
  return delen.map((d) => Number(d.basis) + (extra.has(d.index) ? 1 : 0));
}
