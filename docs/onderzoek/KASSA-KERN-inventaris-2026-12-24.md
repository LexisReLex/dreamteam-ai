# Kassa-kern: wat is er al en wat moet nog (24 dec 2026)

Ik heb het nagekeken: de repo's `klanttijd` (commit 90f5c5b) en `bezorgttijd` (commit 39201aa, tak `feat/afrekenen-account`), alleen gelezen. Er zijn geen tests gedraaid en er is niets gewijzigd in die repo's. Wat hieronder "ongetest tegen echte Mollie" heet, komt uit de eigen resultaatbestanden van die repo's.

Hoort bij: `PLUGANDPAY-benchmark-reverse-engineering-2026-12-24.md` (wat Plug&Pay doet) en `packages/kassa-kern/SPEC.md` (wat wij bouwen).

## 1. Uitkomst in vier regels

1. Klanttijd heeft bijna alle moeilijke onderdelen al gebouwd en getest: Mollie per zaak, machtiging en terugkerend afschrijven, factuurnummering, kortingscodes, cadeaubonnen, uitgaande webhooks. Ongeveer 70 testbestanden gaan over betalen.
2. Vrijwel al die code hangt vast aan `Shop` en `Booking`. Hergebruik vraagt loskoppelen, geen nieuwbouw.
3. Bezorgttijd heeft een eigen, dunnere betaallaag met een platformsleutel. Die is nooit tegen echte Mollie gedraaid en staat live uit (`BETAAL_MODUS=uit`).
4. Wat nergens bestaat: een los aanbod met prijs, een kassakoopje in de kassa, een upsell met een klik, btw per product, een factuur van de verkoper aan zijn eigen klant.

## 2. Wat er in huis is

| Onderdeel | Klanttijd | Bezorgttijd | Oordeel voor de kern |
|---|---|---|---|
| Mollie per zaak (Connect) | `src/lib/mollie-connect.ts`, met tests | ontbreekt | hergebruiken na loskoppelen van `Shop` |
| Betaling aanmaken | `src/lib/payments.ts` (`PaymentProvider`) | `src/lib/betaling.ts` (`BetaalDienst`) | zelfde patroon; de kern neemt dit over |
| Bestelling eerst open, dan betalen | `pos-server.ts`, `pos-webhook.ts` (kassa en webwinkel) | `lib/bestelling.ts` `maakBestelling` | sterkste basis |
| Webhook: status ophalen, bedrag controleren | ja, op de meeste takken | ja, status ophalen | patroon overnemen, bedragcontrole overal |
| Machtiging en afschrijven met een klik | `kaart-bewaren-server.ts`, `membership-recurring.ts` | eerste betaling plus Mollie-abonnement | patroon voor de upsell |
| Abonnement innen | `abonnement-mollie.ts`, cron 06:30 | `lib/abonnement.ts` | Klanttijd is verder |
| Mislukte incasso opvolgen | mail en een laatste waarschuwing, geen nieuwe poging | alleen status | nieuwe poging moet gebouwd |
| Factuur en nummering | `src/lib/invoice/*`, reeks `2026-0001`, vast 21% | ontbreekt | hergebruiken na reeks per verkoper en btw per regel |
| Boekhouding (Moneybird) | een dagfactuur per zaak | ontbreekt | later |
| Kortingscodes | compleet, veilig bij gelijktijdig gebruik | ontbreekt | regels overnemen |
| Cadeaubonnen | gebouwd | ontbreekt | later |
| Verwijsbeloning | klant brengt klant, beloning is een code | ontbreekt | kiem van affiliate, geen commissie |
| Suggestie in het mandje | tip op de boekpagina | "Iets vergeten?" in `MandjeVenster.tsx` | dichtst bij een kassakoopje |
| Mail | `email.ts`, vijf talen | tekstlaag, echte bezorging open | later |
| Uitgaande webhooks | ondertekend, met bescherming tegen interne adressen | ontbreekt | hergebruiken |
| Cijfers voor de eigenaar | per boeking | alleen vandaag | bouwen |

## 3. Wat ontbreekt voor de kern

- Verkoper los van `Shop`, en een algemeen aanbod met prijs (eenmalig, abonnement, termijnen).
- Betaalpagina per aanbod, met bedankpagina.
- Kassakoopje in de kassa en upsell met een klik, met uitdrukkelijke toestemming van de klant.
- Termijnen met een vast aantal.
- Btw per product (21, 9, 0, vrijgesteld) en later EU-regels.
- Factuur van de verkoper aan zijn eigen klant, en een creditfactuur.
- Nieuwe poging na een mislukte incasso, en afhandeling van een terugboeking.
- Cijfers per pagina: bezoek, conversie, aandeel kassakoopje en upsell.

De rekenkern voor deze lijst (zonder Mollie, database, scherm en nieuwe incassopoging) staat in `packages/kassa-kern/`.

## 4. Gevonden risico's in bestaande code

Alleen gelezen, niet nagespeeld. Niets hiervan is aangepast; elk punt is een eigen klus.

### Bezorgttijd

| Nr | Risico | Plek | Ernst |
|---|---|---|---|
| B1 | Omzet van elke bestelling komt op de platformrekening zodra `BETAAL_MODUS=mollie` aan gaat. Een schakelaar voor alles, dus abonnement innen kan niet aan zonder ook online bestellen aan te zetten | `lib/betaling.ts` | hoog, nu afgedekt doordat de modus uit staat |
| B2 | Dubbele incasso mogelijk: een zaak met achterstand ziet nog "Abonnement starten" en kan een tweede Mollie-abonnement maken | `zaak/page.tsx:122`, `abonnement.ts:73` | hoog |
| B3 | Fout bij het starten van de maandincasso wordt geslikt: de zaak blijft actief zonder abonnement | `abonnement.ts:153` | hoog |
| B4 | Een late betaling zet een gestopte zaak weer op actief | `abonnement.ts:121` | middel |
| B5 | Startdatum aan het eind van de maand: 31 januari plus een maand komt in maart uit | `abonnement.ts:141` | middel |
| B6 | Site zegt "excl. btw", maar er wordt exact 149,00 en 49,00 afgeschreven | `prijzen.ts`, `app/page.tsx` | middel, besluit nodig |
| B7 | Geen terugbetaling en geen afhandeling van een terugboeking | `bestelling.ts` | middel |
| B8 | Bevestigingspagina kan omvallen als Mollie niet bereikbaar is | `bestelling/[token]/page.tsx:32` | laag, afgeleid |
| B9 | Geen idempotentiesleutel op Mollie-aanvragen | `lib/betaling.ts` | laag, afgeleid |
| B10 | "Menu overzetten € 99" staat alleen als tekst op de site; er is geen betaling voor | `app/page.tsx:158` | gemiste omzet |

### Klanttijd

| Nr | Risico | Plek | Ernst |
|---|---|---|---|
| K1 | Mollie-tokens staan onversleuteld op `Shop`, terwijl Moneybird-, Meta- en TikTok-tokens wel versleuteld zijn | `prisma/schema.prisma`, `mollie-connect.ts` | hoog |
| K2 | De tak "kaart bewaren" in de webhook controleert alleen de status, niet het bedrag | `kaart-bewaren-server.ts:110` | middel |
| K3 | Als het bijwerken van de zaak mislukt nadat de factuur op betaald staat, stopt de herhaling van Mollie bij de bestaande factuur en wordt het abonnement nooit verlengd | `abonnement-mollie.ts:279-311` | middel |
| K4 | Als Mollie de afschrijving aanneemt en het wegschrijven daarna mislukt, wordt de regel verwijderd en de volgende dag opnieuw geprobeerd. Of dat dubbel afschrijft hangt af van hoe lang Mollie de sleutel bewaart; niet gemeten | `membership-recurring.ts:180-201` | middel |
| K5 | Geen afhandeling van terugboekingen en van terugbetalingen die in het Mollie-scherm zijn gedaan | webhook | middel |
| K6 | Harde grens van € 1.000 per betaling en per factuur. Blokkeert duurdere trajecten | `admin-input.ts:8`, `invoice/input.ts` | beperking |

## 5. Wat dit Bezorgttijd oplevert

1. **Mollie per zaak** is het enige wat online betalen tegenhoudt. De Connect-code van Klanttijd (246 regels, getest) lost B1 op.
2. **Een aanmeldkassa**: inrichten € 149, eerste maand € 49 en "menu overzetten € 99" als vinkje, in een betaling. Rekenvoorbeeld in de kern: excl. € 297,00, btw € 62,37, incl. € 359,37. Lost B6 en B10 op zodra het btw-besluit er ligt.
3. **Kassakoopje in de bestelkassa**: de bestaande suggesties (`Gerecht.suggestie`) ook boven de samenvatting in `Afrekenformulier.tsx`. Voegt een gewone regel toe, dus de server hoeft niet te veranderen.

Let op de eigen productregel van Bezorgttijd: "Geen gesponsorde plekken en geen kortingsdruk vanuit het platform". Een kassakoopje dat de zaak zelf kiest past daarbinnen; aftellers en nep-schaarste niet.

## 6. Regels van de repo's die het werk sturen

- **Bezorgttijd**: niets pushen en niets deployen vóór de go-live; het Prisma-schema wijzigt alleen via het fundament; `package.json` niet wijzigen; tests hebben een eigen lokale Postgres 17 nodig.
- **Klanttijd**: eigen worktree en tak vanaf `main`; geen wijziging aan `prisma/migrations/` of `.env` zonder vraag; live alleen na GO van Lex in zijn eigen woorden; echte Mollie-transacties nooit zonder toestemming.

Daarom staat de kern als losse map in deze repo en is er vannacht niets in de twee productrepo's gewijzigd.

## 7. Open besluiten voor Lex

1. Bezorgttijd: zijn € 149 en € 49 excl. of incl. btw? De site zegt excl., de code schrijft het kale bedrag af.
2. Mag de kassa-kern een eigen repo krijgen, of blijft hij voorlopig in deze repo?
3. Volgorde van aansluiten. Mijn advies: eerst Bezorgttijd (Mollie per zaak en de aanmeldkassa), omdat daar het grootste open werk wegvalt en er nog geen live klanten zijn.
