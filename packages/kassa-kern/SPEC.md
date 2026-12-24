# Kassa-kern: specificatie v0 (24 dec 2026)

Doel: een losse rekenkern voor een betaalpagina met kassakoopje, kortingscode, btw per regel, betaalstatus, factuur en upsell met een klik. Eerst voor eigen gebruik (Bezorgttijd, Klanttijd, De Groot Coaching en Training), later verkoopbaar.

Deze versie bevat geen echte betaalprovider, geen database en geen scherm. Alleen zuivere logica met tests, zodat de kern zonder herschrijven in een Next.js-app met Prisma en Mollie kan worden gehangen.

Achtergrond: `docs/onderzoek/PLUGANDPAY-benchmark-reverse-engineering-2026-12-24.md` en `docs/onderzoek/KASSA-KERN-inventaris-2026-12-24.md`.

## Vaste regels

1. Bedragen zijn altijd gehele centen (`number`, integer). Nooit kommagetallen voor geld. Een bedrag dat geen geheel getal is of negatief waar dat niet mag, is een fout.
2. De server rekent het totaal altijd opnieuw uit de eigen gegevens. Invoer van buiten bevat nooit prijzen, alleen sleutels en aantallen. Een optioneel `verwachtTotaalCenten` wordt alleen vergeleken; wijkt het af, dan is dat een fout.
3. Geen mutatie: functies geven nieuwe objecten terug.
4. Alle invoer van buiten gaat door een zod-schema.
5. Fouten zijn getypeerd: `KassaFout` met een `code` uit een vaste lijst en een Nederlandse melding voor de klant. Geen stil geslikte fouten.
6. Nederlandse namen voor het domein. Nergens een gedachtestreepje, ook niet in commentaar (een test bewaakt dit over alle bronbestanden).
7. Geen afhankelijkheden buiten zod. Tijd komt binnen als parameter (`nu: Date`), nooit `new Date()` in de kern.
8. Bestanden onder 300 regels, functies onder 50 regels.

## Modules

### `geld.ts`
- `isCenten(n)`: geheel getal en eindig.
- `eisCenten(n, naam)`: gooit `KassaFout('ONGELDIG_BEDRAG')` als het geen geldige, niet-negatieve centen zijn.
- `formatteerCenten(centen)`: `1234` wordt `€ 12,34`, `0` wordt `€ 0,00`, `123456` wordt `€ 1.234,56`. Negatief: `-€ 12,34`.
- `verdeelNaarRato(totaalCenten, gewichten)`: verdeelt een bedrag over regels naar gewicht, som van de uitkomst is exact het totaal (grootste-rest-methode). Nodig om korting over regels met verschillende btw te verdelen.

### `btw.ts`
- Tarieven: `HOOG` (21%), `LAAG` (9%), `NUL` (0%), `VRIJ` (vrijgesteld, bijvoorbeeld CRKBO-onderwijs). `VRIJ` en `NUL` geven allebei 0 btw maar blijven apart zichtbaar op de factuur.
- Prijzen staan per verkoper ingesteld als `INCL` of `EXCL` btw (`prijsWeergave`).
- `splitsBtw(bedragCenten, tarief, weergave)` geeft `{ exclCenten, btwCenten, inclCenten }`. Bij `INCL`: btw = afgerond(incl * tarief / (100 + tarief)). Bij `EXCL`: btw = afgerond(excl * tarief / 100). Afronden op hele centen, half omhoog.
- `btwOverzicht(regels)`: groepeert per tarief, geeft per tarief grondslag en btw, in vaste volgorde HOOG, LAAG, NUL, VRIJ. De btw per tarief wordt berekend over de som van de grondslag van dat tarief, niet per regel opgeteld.

### `aanbod.ts`
Types en zod-schema's.
- `Verkoper`: `id`, `naam`, `prijsWeergave`, `factuurPrefix` (optioneel), `kvk`, `btwNummer` (optioneel), `adres`.
- `Aanbod`: `id`, `verkoperId`, `slug`, `naam`, `prijsCenten`, `btwTarief`, `soort` (`EENMALIG`, `ABONNEMENT`, `TERMIJNEN`), `actief`, `maxAantal` (standaard 1), `kassakoopjes: Kassakoopje[]` (maximaal 3), `upsell` (optioneel).
  - Bij `ABONNEMENT`: `interval` (`MAAND` of `JAAR`), optioneel `proefDagen`, optioneel `eenmaligeStartCenten` (bijvoorbeeld inrichtkosten) met eigen btw-tarief.
  - Bij `TERMIJNEN`: `aantalTermijnen` (2 tot 12), optioneel `termijnToeslagCenten` op het totaal.
- `Kassakoopje`: `id`, `naam`, `prijsCenten`, `btwTarief`, optioneel `vanPrijsCenten` (doorgestreepte prijs, moet hoger zijn dan `prijsCenten`), `actief`.
- `Upsell`: `id`, `naam`, `prijsCenten`, `btwTarief`, optioneel `downsell` (zelfde vorm zonder verdere downsell).
- `valideerAanbod(aanbod)`: controleert de regels hierboven en geeft `KassaFout('ONGELDIG_AANBOD')` met reden.

### `korting.ts`
- `Kortingscode`: `code` (hoofdletterongevoelig, opgeslagen in hoofdletters), `soort` (`PROCENT` 1 tot 100, of `VAST` in centen), `waarde`, optioneel `minimumCenten`, `maxGebruik`, `gebruikt`, `perKlantMax`, `geldigVanaf`, `geldigTot`, `actief`, optioneel `alleenAanbodIds`.
- `controleerCode(code, context)` met `context = { nu, subtotaalCenten, aanbodId, gebruikDoorKlant }` geeft `{ geldig: true }` of `{ geldig: false, reden }` met redenen `ONBEKEND`, `INACTIEF`, `NOG_NIET_GELDIG`, `VERLOPEN`, `OP`, `KLANT_LIMIET`, `MINIMUM_NIET_GEHAALD`, `NIET_VOOR_DIT_AANBOD`.
- `berekenKorting(code, subtotaalCenten)`: procent afgerond half omhoog; nooit meer dan het subtotaal; nooit negatief.
- Korting geldt over hoofdproduct en kassakoopjes samen, niet over een eenmalige startprijs van een abonnement en niet over een upsell.

### `bestelling.ts`
- Invoer (zod): `{ aanbodId, aantal, kassakoopjeIds: string[], kortingscode?: string, klant: { email, naam }, verwachtTotaalCenten?: number }`.
- `berekenBestelling(invoer, gegevens, nu)` met `gegevens = { verkoper, aanbod, kortingscode?, gebruikDoorKlant }` geeft een `Bestelling`:
  - `regels`: hoofdproduct (aantal keer prijs), elk gekozen actief kassakoopje (altijd aantal 1), eventueel de eenmalige startprijs. Elke regel: `soort` (`HOOFD`, `KASSAKOOPJE`, `START`), `naam`, `aantal`, `stukprijsCenten`, `btwTarief`, `regelTotaalCenten`, `kortingCenten` (toegewezen deel), en de btw-splitsing na korting.
  - `subtotaalCenten` (som regels voor korting), `kortingCenten`, `btw` (overzicht per tarief), `totaalExclCenten`, `totaalBtwCenten`, `totaalInclCenten`.
  - Het te betalen bedrag is altijd `totaalInclCenten`.
  - Bij `ABONNEMENT` met `proefDagen > 0`: `nuTeBetalenCenten` is alles wat eenmalig is, dus de startprijs plus de gekozen kassakoopjes incl. btw (of 0), en `eersteIncassoOp` is `nu` plus de proefdagen. Zonder proef: nu het eerste termijnbedrag plus start.
  - Bij `TERMIJNEN`: `termijnen` is een lijst van bedragen die samen exact het totaal (plus toeslag) zijn; een rest gaat in de eerste termijn. `nuTeBetalenCenten` is de eerste termijn.
- Fouten: onbekend of inactief aanbod (`AANBOD_NIET_BESCHIKBAAR`), aantal boven `maxAantal` of onder 1 (`ONGELDIG_AANTAL`), onbekend of inactief kassakoopje (`KASSAKOOPJE_NIET_BESCHIKBAAR`), dubbel kassakoopje (`ONGELDIGE_INVOER`), ongeldige code (`KORTINGSCODE_ONGELDIG` met de reden), afwijkend verwacht totaal (`TOTAAL_GEWIJZIGD`).
- Een totaal van 0 is toegestaan (volledige korting of gratis proef) en geeft `nuTeBetalenCenten = 0`.

### `betaling.ts`
- `BetaalDienst`-interface (zoals in Bezorgttijd en Klanttijd): `maakBetaling(verzoek)`, `haalBetaling(verwijzing)`, `betaalTerug(verwijzing, centen, sleutel)`. `verzoek` bevat `bedragCenten`, `valuta: 'EUR'`, `omschrijving`, `bestellingId`, `idempotentieSleutel`, optioneel `klantRef` en `reeks` (`EERSTE` of `TERUGKEREND`) voor machtigingen.
- `NepBetaalDienst`: in het geheugen, voor tests en ontwikkeling. Dezelfde `idempotentieSleutel` geeft dezelfde betaling terug en maakt geen tweede.
- Statusmachine `BetaalStatus`: `OPEN`, `BETAALD`, `MISLUKT`, `VERLOPEN`, `GEANNULEERD`, `TERUGBETAALD`, `TERUGGEBOEKT`. `magOvergang(van, naar)`: toegestaan zijn OPEN naar elk; BETAALD naar TERUGBETAALD of TERUGGEBOEKT; verder niets. Een eindstatus gaat nooit terug naar OPEN of BETAALD.
- `verwerkMelding(verwijzing, opslag, dienst, nu)`: de inhoud van een webhook wordt nooit vertrouwd. De functie haalt de betaling op bij de dienst en controleert valuta en exact bedrag tegen de opgeslagen betaling. Afwijking geeft `KassaFout('BEDRAG_KLOPT_NIET')` en verandert niets. Dezelfde melding twee keer verwerken geeft dezelfde uitkomst en maakt geen tweede factuur (`alVerwerkt: true`). Een terugboeking na `BETAALD` zet de status op `TERUGGEBOEKT` en geeft een signaal `TOEGANG_INTREKKEN`.
- `Opslag`-interface (repository): `vindBetaling`, `bewaarBetaling`, `vindBestelling`, `bewaarBestelling`, `volgendFactuurnummer(verkoperId, jaar)`, `bewaarFactuur`, `vindFactuurBijBetaling`. Plus `GeheugenOpslag` voor tests. `volgendFactuurnummer` moet in een echte database in een transactie; in de geheugenversie is het een teller.

### `factuur.ts`
- `maakFactuur(bestelling, verkoper, nummer, nu)`: alleen voor een betaalde bestelling of een bestelling van 0 euro; anders `KassaFout('NIET_BETAALD')`.
- Nummer: `<prefix><jaar>-<volgnummer met 4 cijfers>`, bijvoorbeeld `2026-0001` of `BT2026-0042`. Een reeks per verkoper per jaar, zonder gaten.
- Bevat: verkopergegevens, klant, datum, regels met btw-tarief, korting als eigen zichtbaar bedrag, btw-overzicht per tarief, totalen. De som van de regels min korting is exact gelijk aan het totaal incl. btw van de bestelling. Een test controleert dit met willekeurige invoer.
- `maakCreditfactuur(factuur, nummer, nu)`: zelfde regels met negatieve bedragen en een verwijzing naar het origineel.

### `upsell.ts`
- `magUpsell(bestelling, context)` geeft `{ mag: true }` of `{ mag: false, reden }`. Voorwaarden: bestelling is `BETAALD`; het aanbod heeft een upsell; de klant heeft bij de eerste betaling uitdrukkelijk toestemming gegeven voor afschrijven met een klik (`toestemmingEenKlik: true` met tijdstip); er is een geldige machtiging; het aanbod is nog niet eerder aangenomen of afgewezen; niet langer dan 30 minuten na de betaling.
- `maakUpsellBestelling(bestelling, keuze, nu)`: maakt een aparte bestelling met een regel, gekoppeld aan de oorspronkelijke (`bovenliggendeBestellingId`), met `idempotentieSleutel = 'upsell:' + bestellingId + ':' + upsellId` zodat dubbel klikken een keer afschrijft. Bij `keuze = 'NEE'` en een aanwezige downsell wordt de downsell het volgende aanbod; een tweede keer nee sluit af.
- Geen korting op upsells.

### `statistiek.ts`
- Gebeurtenissen: `PAGINA_BEKEKEN`, `KASSA_GESTART`, `BESTELLING_BETAALD`, `KASSAKOOPJE_GEKOZEN`, `UPSELL_GETOOND`, `UPSELL_AANGENOMEN`.
- `berekenCijfers(gebeurtenissen, bestellingen)`: conversie (betaald gedeeld door bekeken), gemiddelde orderwaarde in centen, aandeel bestellingen met kassakoopje, aandeel aangenomen upsells, omzet. Delen door nul geeft 0, geen `NaN`.

### `index.ts`
Exporteert de openbare functies en types.

## Tests (vitest)

Per module een testbestand naast de bron. Minimaal:
- `geld`: opmaak, verdeling met rest (som blijft exact), ongeldige invoer.
- `btw`: 21% en 9% incl en excl met bekende bedragen (12100 incl hoog geeft 10000 en 2100; 10900 incl laag geeft 10000 en 900; 2995 incl hoog geeft 2475 en 520), vrijgesteld, overzicht met gemengde tarieven.
- `korting`: elke weigerreden, procent en vast, begrenzing op subtotaal, hoofdletters.
- `bestelling`: het Bezorgttijd-geval (inrichten 14900 als start, abonnement 4900 per maand, menu overzetten 9900 als kassakoopje, alles `EXCL` hoog tarief): met kassakoopje is het totaal excl 29700, btw 6237, incl 35937. Het coaching-geval (7500 incl hoog, pakket van 5 als kassakoopje). Een gemengd geval met hoog en laag tarief plus procentkorting waarbij de som exact klopt. Proefperiode. Termijnen met rest. Alle foutcodes. Afwijkend verwacht totaal.
- `betaling`: elke overgang toegestaan of geweigerd, dubbele melding, afwijkend bedrag, afwijkende valuta, terugboeking, idempotentie van `maakBetaling`.
- `factuur`: nummering per verkoper en per jaar, prefix, som klopt, creditfactuur, weigering bij niet betaald.
- `upsell`: elke weigerreden, dubbel klikken, downsell-pad.
- `statistiek`: delen door nul, bekende cijfers.
- Een eigenschapstest zonder extra pakket: 500 willekeurige bestellingen met een vaste zaadwaarde (eigen kleine generator), en voor elk geldt `totaalExcl + totaalBtw === totaalIncl`, som van de toegewezen korting is exact de korting, en geen enkel bedrag is negatief of geen geheel getal.
- Een bewaker die alle bronbestanden leest en faalt op een gedachtestreepje (U+2014 en U+2013).

Klaar is: `npm run typecheck` zonder fouten, `npm test` groen, dekking van regels minimaal 90% over de bronbestanden.

## Buiten deze versie

Echte Mollie-koppeling per verkoper, database (Prisma), de betaalpagina zelf, mail, factuur als pdf, boekhoudkoppeling, EU-btw voor consumenten in andere landen (OSS), btw-verlegging, affiliate-commissie, split-test, automatisch opnieuw proberen van een mislukte incasso.

## Open punten na de eerste bouw (24 dec 2026)

Gevonden bij de bouw en de keuring. Nog niet opgelost; elk punt vraagt een besluit of een vervolgklus.

1. **Termijntoeslag heeft geen btw en geen factuurregel.** De toeslag staat alleen in `termijnen` en als los veld, buiten de totalen. Voor echt gebruik is eerst een fiscaal besluit nodig.
2. **Factuur bij proef en termijnen dekt de hele bestelling** zodra de eerste betaling binnen is, terwijl dan pas een deel betaald is. Een proef met 0 nu te betalen krijgt geen factuur.
3. **`totaalInclCenten` is niet altijd het af te schrijven bedrag.** Bij proef en termijnen is dat `nuTeBetalenCenten`.
4. **`maakUpsellBestelling` controleert zelf geen toestemming of machtiging.** De aanroeper moet eerst `magUpsell` vragen. Ook krijgt de functie geen aanbod-id mee: een verouderde pagina die na "nee" nog "ja" stuurt, neemt de downsell aan tegen een andere prijs dan getoond. Oplossing: een verwacht aanbod-id in de aanroep.
5. **Volgorde bij gelijktijdige meldingen** is alleen binnen een proces geregeld. Met meer processen moet de database dit afdwingen met een transactie of unieke sleutel; dat houdt ook de factuurnummers sluitend.
6. **Latere termijnen en verlengingen krijgen geen factuur.** Alleen de eerste betaalde betaling van een bestelling.
7. **Een terugbetaling maakt geen creditfactuur vanzelf.**
8. **Korting geldt alleen voor deze bestelling**, niet voor latere incasso's van een abonnement.

Gewijzigd na keuring: tijdens een proef worden kassakoopjes direct afgerekend, samen met de start. In de eerste bouw vielen ze buiten de eerste betaling en werden ze nooit geind.
