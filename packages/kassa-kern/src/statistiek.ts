import { z } from 'zod';
import type { Bestelling } from './bestelling';
import { KassaFout } from './fout';
import { eisCenten, rondBreuk } from './geld';

export const GEBEURTENIS_TYPES = [
  'PAGINA_BEKEKEN',
  'KASSA_GESTART',
  'BESTELLING_BETAALD',
  'KASSAKOOPJE_GEKOZEN',
  'UPSELL_GETOOND',
  'UPSELL_AANGENOMEN',
] as const;
export type GebeurtenisType = (typeof GEBEURTENIS_TYPES)[number];

export const gebeurtenisSchema = z.object({
  type: z.enum(GEBEURTENIS_TYPES),
  tijdstip: z.date().optional(),
  bestellingId: z.string().optional(),
});
export type Gebeurtenis = z.infer<typeof gebeurtenisSchema>;

export interface Cijfers {
  conversie: number;
  gemiddeldeOrderwaardeCenten: number;
  aandeelMetKassakoopje: number;
  aandeelUpsellAangenomen: number;
  omzetCenten: number;
}

const deel = (teller: number, noemer: number): number => (noemer === 0 ? 0 : teller / noemer);

export function berekenCijfers(
  gebeurtenissen: readonly Gebeurtenis[],
  bestellingen: readonly Bestelling[],
): Cijfers {
  const gelezen = z.array(gebeurtenisSchema).safeParse(gebeurtenissen);
  if (!gelezen.success) {
    throw new KassaFout('ONGELDIGE_INVOER', 'onbekende gebeurtenis');
  }
  const aantal = (type: GebeurtenisType) => gelezen.data.filter((g) => g.type === type).length;
  const betaald = bestellingen.filter((b) => b.status === 'BETAALD');
  // Een upsell hoort bij zijn bestelling: wel omzet, geen extra bestelling.
  const hoofd = betaald.filter((b) => b.bovenliggendeBestellingId === undefined);
  const metKoopje = hoofd.filter((b) => b.regels.some((r) => r.soort === 'KASSAKOOPJE'));
  const omzetCenten = eisCenten(
    betaald.reduce((som, b) => som + b.totaalInclCenten, 0),
    'omzet',
  );
  return {
    conversie: deel(aantal('BESTELLING_BETAALD'), aantal('PAGINA_BEKEKEN')),
    gemiddeldeOrderwaardeCenten: hoofd.length === 0 ? 0 : rondBreuk(omzetCenten, hoofd.length),
    aandeelMetKassakoopje: deel(metKoopje.length, hoofd.length),
    aandeelUpsellAangenomen: deel(aantal('UPSELL_AANGENOMEN'), aantal('UPSELL_GETOOND')),
    omzetCenten,
  };
}
