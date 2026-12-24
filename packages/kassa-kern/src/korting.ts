import { z } from 'zod';
import { KassaFout } from './fout';
import { eisCenten, rondBreuk } from './geld';

const centen = z.number().int().nonnegative();
const hoofdletters = z.string().trim().min(1).toUpperCase();

export const kortingscodeSchema = z
  .strictObject({
    code: hoofdletters,
    soort: z.enum(['PROCENT', 'VAST']),
    waarde: centen,
    minimumCenten: centen.optional(),
    maxGebruik: centen.optional(),
    gebruikt: centen.default(0),
    perKlantMax: centen.optional(),
    geldigVanaf: z.date().optional(),
    geldigTot: z.date().optional(),
    actief: z.boolean(),
    alleenAanbodIds: z.array(z.string().min(1)).optional(),
  })
  .refine((k) => k.soort !== 'PROCENT' || (k.waarde >= 1 && k.waarde <= 100), {
    message: 'procent moet van 1 tot en met 100 zijn',
  });

export type Kortingscode = z.infer<typeof kortingscodeSchema>;

export interface CodeContext {
  nu: Date;
  subtotaalCenten: number;
  aanbodId: string;
  gebruikDoorKlant: number;
}

export type WeigerReden =
  | 'ONBEKEND'
  | 'INACTIEF'
  | 'NOG_NIET_GELDIG'
  | 'VERLOPEN'
  | 'OP'
  | 'KLANT_LIMIET'
  | 'MINIMUM_NIET_GEHAALD'
  | 'NIET_VOOR_DIT_AANBOD';

export type CodeUitkomst = { geldig: true } | { geldig: false; reden: WeigerReden };

export function zelfdeCode(ingevoerd: string, code: string): boolean {
  return ingevoerd.trim().toUpperCase() === code.trim().toUpperCase();
}

function weigerReden(code: Kortingscode, context: CodeContext): WeigerReden | undefined {
  const { nu, subtotaalCenten, aanbodId, gebruikDoorKlant } = context;
  if (!code.actief) return 'INACTIEF';
  if (code.geldigVanaf && nu < code.geldigVanaf) return 'NOG_NIET_GELDIG';
  if (code.geldigTot && nu > code.geldigTot) return 'VERLOPEN';
  if (code.maxGebruik !== undefined && code.gebruikt >= code.maxGebruik) return 'OP';
  if (code.perKlantMax !== undefined && gebruikDoorKlant >= code.perKlantMax) {
    return 'KLANT_LIMIET';
  }
  if (code.alleenAanbodIds && !code.alleenAanbodIds.includes(aanbodId)) {
    return 'NIET_VOOR_DIT_AANBOD';
  }
  if (code.minimumCenten !== undefined && subtotaalCenten < code.minimumCenten) {
    return 'MINIMUM_NIET_GEHAALD';
  }
  return undefined;
}

export function controleerCode(
  code: Kortingscode | undefined,
  context: CodeContext,
): CodeUitkomst {
  const reden = code ? weigerReden(code, context) : 'ONBEKEND';
  return reden ? { geldig: false, reden } : { geldig: true };
}

export function berekenKorting(code: Kortingscode, subtotaalCenten: number): number {
  eisCenten(subtotaalCenten, 'subtotaal');
  const gelezen = kortingscodeSchema.safeParse(code);
  if (!gelezen.success) {
    throw new KassaFout('ONGELDIGE_INVOER', 'kortingscode is niet goed ingesteld');
  }
  const { soort, waarde } = gelezen.data;
  const korting = soort === 'VAST' ? waarde : rondBreuk(subtotaalCenten * waarde, 100);
  return Math.min(korting, subtotaalCenten);
}
