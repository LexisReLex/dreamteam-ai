import { z } from 'zod';
import { BTW_TARIEVEN } from './btw';
import { KassaFout } from './fout';

const centen = z.number().int().nonnegative();
const tekst = z.string().trim().min(1);
const tarief = z.enum(BTW_TARIEVEN);

export const verkoperSchema = z.strictObject({
  id: tekst,
  naam: tekst,
  prijsWeergave: z.enum(['INCL', 'EXCL']),
  factuurPrefix: z.string().max(10).optional(),
  kvk: tekst,
  btwNummer: tekst.optional(),
  adres: tekst,
});

const kassakoopjeSchema = z
  .strictObject({
    id: tekst,
    naam: tekst,
    prijsCenten: centen,
    btwTarief: tarief,
    vanPrijsCenten: centen.optional(),
    actief: z.boolean(),
  })
  .refine((k) => k.vanPrijsCenten === undefined || k.vanPrijsCenten > k.prijsCenten, {
    message: 'vanPrijsCenten moet hoger zijn dan prijsCenten',
  });

const downsellSchema = z.strictObject({
  id: tekst,
  naam: tekst,
  prijsCenten: centen,
  btwTarief: tarief,
});

const upsellSchema = downsellSchema
  .extend({ downsell: downsellSchema.optional() })
  .refine((u) => u.downsell?.id !== u.id, { message: 'downsell moet een eigen id hebben' });

const gedeeld = {
  id: tekst,
  verkoperId: tekst,
  slug: tekst,
  naam: tekst,
  prijsCenten: centen,
  btwTarief: tarief,
  actief: z.boolean(),
  maxAantal: z.number().int().min(1).default(1),
  kassakoopjes: z
    .array(kassakoopjeSchema)
    .max(3)
    .default([])
    .refine((lijst) => new Set(lijst.map((k) => k.id)).size === lijst.length, {
      message: 'kassakoopjes moeten een eigen id hebben',
    }),
  upsell: upsellSchema.optional(),
};

export const aanbodSchema = z
  .discriminatedUnion('soort', [
    z.strictObject({ ...gedeeld, soort: z.literal('EENMALIG') }),
    z.strictObject({
      ...gedeeld,
      soort: z.literal('ABONNEMENT'),
      interval: z.enum(['MAAND', 'JAAR']),
      proefDagen: z.number().int().nonnegative().optional(),
      eenmaligeStartCenten: centen.optional(),
      startBtwTarief: tarief.optional(),
    }),
    z.strictObject({
      ...gedeeld,
      soort: z.literal('TERMIJNEN'),
      aantalTermijnen: z.number().int().min(2).max(12),
      termijnToeslagCenten: centen.optional(),
    }),
  ])
  .refine(
    (a) =>
      a.soort !== 'ABONNEMENT' ||
      a.eenmaligeStartCenten === undefined ||
      a.startBtwTarief !== undefined,
    { message: 'startBtwTarief is verplicht bij eenmaligeStartCenten' },
  );

export type Verkoper = z.infer<typeof verkoperSchema>;
export type Aanbod = z.infer<typeof aanbodSchema>;
export type Kassakoopje = z.infer<typeof kassakoopjeSchema>;
export type Upsell = z.infer<typeof upsellSchema>;
export type Downsell = z.infer<typeof downsellSchema>;

export function valideerAanbod(aanbod: unknown): Aanbod {
  const uitkomst = aanbodSchema.safeParse(aanbod);
  if (!uitkomst.success) {
    const reden = uitkomst.error.issues
      .map((i) => `${i.path.join('.') || 'aanbod'}: ${i.message}`)
      .join('; ');
    throw new KassaFout('ONGELDIG_AANBOD', reden);
  }
  return uitkomst.data;
}
