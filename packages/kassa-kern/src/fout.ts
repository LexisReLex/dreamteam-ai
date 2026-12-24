const MELDINGEN = {
  ONGELDIG_BEDRAG: 'Het bedrag is ongeldig.',
  ONGELDIG_AANBOD: 'Dit aanbod is niet goed ingesteld.',
  AANBOD_NIET_BESCHIKBAAR: 'Dit aanbod is niet beschikbaar.',
  ONGELDIG_AANTAL: 'Dit aantal kan niet besteld worden.',
  KASSAKOOPJE_NIET_BESCHIKBAAR: 'Deze extra aanbieding is niet beschikbaar.',
  ONGELDIGE_INVOER: 'De ingevulde gegevens kloppen niet.',
  KORTINGSCODE_ONGELDIG: 'Deze kortingscode kan niet gebruikt worden.',
  TOTAAL_GEWIJZIGD: 'De prijs is gewijzigd. Controleer het nieuwe totaal.',
  BEDRAG_KLOPT_NIET: 'Het betaalde bedrag klopt niet met de bestelling.',
  BETALING_ONBEKEND: 'Deze betaling is niet bekend.',
  BESTELLING_ONBEKEND: 'Deze bestelling is niet bekend.',
  NIET_BETAALD: 'Deze bestelling is nog niet betaald.',
  UPSELL_NIET_TOEGESTAAN: 'Deze extra aanbieding kan niet meer worden aangenomen.',
} as const;

export type FoutCode = keyof typeof MELDINGEN;

export const FOUT_CODES = Object.keys(MELDINGEN) as FoutCode[];

/** Fout met een vaste code, een melding voor de klant en een optionele reden. */
export class KassaFout extends Error {
  readonly code: FoutCode;
  readonly reden: string | undefined;

  constructor(code: FoutCode, reden?: string) {
    super(MELDINGEN[code]);
    this.name = 'KassaFout';
    this.code = code;
    this.reden = reden;
  }
}
