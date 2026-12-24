# Plug&Pay: benchmark en reverse-engineering (24 dec 2026)

Ik heb het nagekeken: de homepage `plugandpay.nl/` en de tarievenpagina `plugandpay.nl/tarieven`, beide op 24 dec 2026 rond 01:39 UTC opgehaald als gerenderde tekst, plus de ruwe HTML van de tarievenpagina (561.457 tekens). Eerdere voorkennis: Notion-pagina "Plug&Pay AI-revolutie, funnel-onderzoek (27 aug 2026)".

Labels: **GEMETEN** = letterlijk op de pagina of in de broncode gezien. **AFGELEID** = mijn conclusie uit gemeten feiten. **ONBEKEND** = niet gezien.

Werkafspraak nabootsen: mechaniek overnemen mag, hun teksten en merk niet woordelijk kopiëren. Geen beveiliging omzeild; alleen publieke pagina's gelezen.

## 1. Kern in vijf regels

1. Plug&Pay verkoopt geen betaalpagina maar **meer omzet per bezoeker**. De hele homepage bewijst die ene belofte met cijfers van klanten.
2. De prijsladder is **€15 / €59 / €119 per maand bij jaarbetaling** en **€25 / €69 / €149 bij maandbetaling**. De jaarprijs staat standaard aan.
3. De instap is bewust **krap** (3 producten, 10 pagina's, geen eigen domein, geen upsells). De functies waar de homepage mee adverteert zitten pas in Premium.
4. Elke knop op de homepage gaat naar **één plek**: de tarievenpagina. Daar is de eerste stap "14 dagen voor €0".
5. Het verdienmodel is een **ecosysteem**: Plug&Pay verkoopt, Huddle levert, de Marketplace brengt affiliates, cursussen van de oprichters zijn het cadeau per pakket.

## 2. Prijzen (GEMETEN)

Bron: zichtbare kaarten plus de prijstabel in de schakelaar-code (`var P`, `var S`, `var U`).

| Pakket | Per maand, jaarlijks gefactureerd | Per maand, maandelijks | Besparing per jaar | Limieten | Gebruikers | Trainingen cadeau |
|---|---|---|---|---|---|---|
| Lite ("Voor je eerste producten") | €15 | €25 | €120 | max. 3 producten, 10 pagina's | 1 | 1 |
| Premium ("Voor groeiende ondernemers", label Aanbevolen) | €59 | €69 | €120 | onbeperkt producten en pagina's | 3 | 4 |
| Ultimate ("Alles, zonder limieten") | €119 | €149 | €360 | onbeperkt | 10 | 6 |

Rekencontrole: (25−15)×12 = 120, (69−59)×12 = 120, (149−119)×12 = 360. Klopt met de tabel in de code.

- Proef: 14 dagen gratis, alle drie de pakketten. Kop: "Probeer Plug&Pay 14 dagen voor €0,-".
- Garantie: 14 dagen niet goed, geld terug.
- Looptijd: maandabonnement per maand opzegbaar, jaarabonnement per jaar, automatische verlenging.
- Betaalprovider verplicht: Mollie of Stripe. Zonder werkt het niet. Hun kosten komen er dus bovenop.
- Checkout-adressen: `/checkout/lite-trial`, `/checkout/plug-pay-free-trial`, `/checkout/plug-pay-ultimate-free-trial`, elk met `?plan=yearly` of `monthly`.

ONBEKEND: of de prijzen excl. of incl. btw zijn (staat niet op de pagina). Of er transactiekosten of een orderlimiet van Plug&Pay zelf zijn: op de pagina staat er niets over. Eén externe reviewsite noemt een limiet van 250 transacties op Premium; dat is niet bevestigd door de bron zelf. Of de proef een betaalmiddel vraagt: de checkout zelf is niet geopend.

### Wat zit waar (GEMETEN)

- **Lite:** pagina's en funnels met AI, kassakoopjes (order bumps), staffelkorting, statistieken, administratie (facturen, OSS-btw, Peppol, herinneringen), koppelingen en webhooks.
- **Premium erbij:** eigen domeinnaam, upsells en downsells, abonnementen en termijnen, dynamische prijzen, omzetverhogers (voorraad, live bezoekers, afteller, FOMO-meldingen, exit-pop-up, value stack), video sales letter, kortingscodes, eigen checkout-velden, split-testing, rollenbeheer, premium support en community.
- **Ultimate erbij:** affiliatesysteem, affiliate-marketplace, debiteurensysteem.

## 3. De prijspsychologie ontleed (AFGELEID)

| Mechaniek | Hoe zij het doen | Waarom het werkt |
|---|---|---|
| Jaarprijs als standaard | Schakelaar staat op Jaarlijks, met het woord "Korting" erbij | De laagste prijs is het eerste getal dat je ziet |
| Lokprijs | €15 staat ook in de zoekresultaat-data ("vanaf € 15 per maand") | Lage drempel in Google en in advertenties |
| Krappe instap | Geen eigen domein, geen upsells, 3 producten | Wie serieus verkoopt, moet naar Premium. De sprong €15 → €59 is bijna 4× |
| Middelste pakket aanbevolen | Label "Aanbevolen" op Premium | Ultimate maakt Premium redelijk; Lite maakt Premium compleet |
| Gelijke besparing | Lite en Premium besparen allebei €120 per jaar | Bij Lite is dat 40% korting, bij Premium 14%. Jaarbetaling wordt vooral bij de instap aangemoedigd |
| Cadeaus in plaats van korting | 1, 4 of 6 trainingen per pakket | Kost hen niets extra, verhoogt de ervaren waarde, en leidt klanten op tot betere verkopers (dus langer klant) |
| Proef vóór de prijs | Elke kaart toont eerst "Eerste 14 dagen €0", daarna pas het bedrag | De beslissing voelt als gratis starten, niet als kopen |
| Dubbele zekerheid | 14 dagen proef én 14 dagen geld terug | Haalt het risico weg zonder de prijs te verlagen |

## 4. Homepage, sectie voor sectie (GEMETEN)

1. **Menu** met 22 functies in vier groepen (Website & funnels, Verkopen, Beheren, Uitbreiden met Huddle). Knop rechtsboven: "Probeer gratis".
2. **Hero.** Rangclaim (#1 van Nederland en België), kop over meer omzet uit je bezoekers, één zin uitleg, drie opsommingspunten, één knop: "Probeer 14 dagen gratis". Daaronder acht gezichten van bekende klanten, reviewscore, en het label "Favoriet van coaches en influencers".
3. **Cijferbalk.** 9.000+ ondernemers, € 1,5 miljard+ verwerkt, € 3.426 gemiddelde maandomzet per gebruiker, 1.400+ haalden € 100.000+, 270+ haalden € 1 miljoen+. Onderaan loopt een teller: € 1.588.072.942 verwerkt.
4. **Partnerbewijs.** Citaat van de CCO van Mollie: Mollie-klanten hebben gemiddeld 23% meer omzet na de overstap.
5. **Muur van 20+ klantcitaten**, bijna allemaal met een getal (bijvoorbeeld conversie van 40,9% naar 52,3%, of € 58.363 extra omzet via kassakoopjes).
6. **Tussenknop:** gratis bellen met een funnel-expert.
7. **"Zo werkt het"**, vijf blokken met elk een nagebouwd productscherm: bouwen met AI, betaalpagina's, statistieken, affiliate-marketplace (40.000+ affiliates), administratie.
8. **Succesverhalen:** 13 klantverhalen, elk met een eigen pagina.
9. **Koppelingen:** 23 logo's plus Zapier.
10. **Alle functies** in drie groepen (6, 7 en 7 functies), elk met een eigen pagina.
11. **Plug&Pay en Huddle:** de een verkoopt, de ander levert.
12. **"9.000+ ondernemers zoals jij"** met de Netflix-vergelijking (geen techniek nodig).
13. **Veelgestelde vragen** (7 stuks), ook als gestructureerde data voor Google.
14. **Google-reviews** via een widget (4,9 uit 1.180).
15. **Slotblok** met drie beloften: 14 dagen gratis, support binnen 15 minuten, snel online.

### Het patroon erachter (AFGELEID)

- **Eén belofte, één knop.** Alle knoppen leiden naar de tarievenpagina. Geen aanmeldformulier op de homepage.
- **Bewijs vóór uitleg.** Cijfers en citaten komen vóór de productuitleg. De bezoeker gelooft eerst, begrijpt daarna.
- **Elk citaat draagt een getal en noemt een functie.** De citaten verkopen de duurdere functies (kassakoopje, upsell, affiliate, VSL), niet het product in het algemeen.
- **Het product laat zichzelf zien.** De voorbeeldschermen tonen precies de trucs die ze verkopen: doorgestreepte prijs, afteller, value stack, kassakoopje.
- **Functiepagina's als vangnet voor Google.** 20 functies hebben een eigen pagina; de homepage is de verdeler.
- **AI en MCP als nieuwslaag.** "AI richt het in 5 minuten in" en "laat Claude of ChatGPT in je account werken" staan bovenaan.

## 5. Techniek (GEMETEN, tenzij anders vermeld)

- **Eigen paginabouwer.** De marketingsite draait op hun eigen product: `tid=3` (tenant 3), `page-type=companypage`, media op `aws.cdn-plugandpay.com/media/tenants/3/`. Tailwind-klassen en Vue-sporen in de HTML. De pagina meldt zelf `environment=development`.
- **Domeinen:** `admin.plugandpay.com` (inloggen), `checkout.plugandpay.nl`, `marketplace.plugandpay.nl`, `community.plugandpay.nl`, `help.plugandpay.com`, `status.plugandpay.com`, `thehuddle.nl`, `media-new.imu.nl` (voorwaarden staan bij IMU).
- **Meten en volgen:** Google Tag Manager, Hyros (`209922.t.hyros.com`, advertentie-attributie), Facebook-pixel en TikTok-pixel achter de cookiekeuze, Cloudflare Insights.
- **Reviews:** EmbedSocial-widget met Google-reviews. **Afspraken:** Calendly.
- **Zoekmachine-data:** `SoftwareApplication` met score 4,7 uit 1.144 en prijs 15,00, plus `FAQPage`.
- **Advertentie:** jouw link komt uit een Google-zoekadvertentie op hun eigen merknaam (`h_keyword=plugandpay`). Ze beschermen dus hun merkzoekwoord met betaalde advertenties.

## 6. Zwakke plekken (GEMETEN)

| Wat | Waar | Gevolg |
|---|---|---|
| Drie verschillende reviewscores | 4,9 uit 1.100+ (menu), 4,7 uit 1.144 (hero en Google-data), 4,9 uit 1.180 (widget) | Oogt slordig; de bronnen zijn niet benoemd |
| Twee affiliate-aantallen | 40.000+ op de homepage, 30.000 op de tarievenpagina | Idem |
| Klantaantal wisselt | "9.000+" en "9.000" | Klein, maar zichtbaar |
| Btw niet vermeld bij de prijs | Tarievenpagina | Onzekerheid op het beslismoment |
| Kosten van Mollie/Stripe niet in beeld | Alleen in de vragen | De echte maandprijs is hoger dan de kaart |
| `environment=development` in de live pagina | Meta-tag | Instelling staat verkeerd of is vergeten |
| Veelgestelde vraag noemt alleen Mollie | "koppelt met je Mollie account" | Tekst loopt achter op Stripe-koppeling |

## 7. Wat dit voor ons betekent (AFGELEID)

Eerder besluit (27 aug) blijft staan: niet nabouwen als platform, wel oogsten als blauwdruk.

**Overnemen als mechaniek**

1. **Citaten met een getal en een functie.** Voor Klanttijd: per citaat één cijfer (minder no-shows, uren bespaard) en één functie. Nu is er één echte klant; dus eerst meten, dan pas tonen. Geen verzonnen cijfers.
2. **Proef vóór prijs op de kaart.** Klanttijd heeft 30 dagen gratis: zet "eerste 30 dagen €0" boven het maandbedrag.
3. **Eén knop, één bestemming.** Alle knoppen naar één start-stap.
4. **Cadeau in plaats van korting.** Een korte training of sjabloon bij het pakket, in plaats van de prijs te verlagen.
5. **Productscherm als bewijs.** Toon een nagebouwd scherm van de eigen app in plaats van een foto.
6. **Veelgestelde vragen als gestructureerde data** op de prijspagina.

**Niet overnemen**

- Aftellers en "nog X op voorraad" zonder echte grens. Staat al in skill `masterclass-funnel` (nep-schaarste eruit).
- Wisselende cijfers. Eén getal, één bron, overal gelijk.

**Prijsvergelijking met eigen aanbod (GEMETEN uit het register)**

| | Instap per maand | Proef | Commissie |
|---|---|---|---|
| Plug&Pay Lite | €15 (jaar) / €25 (maand) | 14 dagen | geen eigen, wel Mollie/Stripe |
| Klanttijd | €9,95 eerste jaar (founders), daarna €14,95 | 30 dagen | 0% |
| Bezorgttijd | €49 plus €149 inrichten | onbekend | 0% |

Klanttijd zit onder Plug&Pay Lite en heeft een langere proef. Er is geen tweede en derde trede. Een hogere trede bouwen is een prijsbesluit en ligt bij Lex.

## 8. Niet nagekeken

- De checkout zelf (velden, betaalmiddel bij proef, btw-regel). Niet geopend.
- De 20 functiepagina's, `/formule`, `/succesverhalen`, `/affiliate-programma`, Huddle-prijzen.
- Mobiele weergave en laadsnelheid.
- Schermafbeeldingen: alleen tekst en broncode gelezen, geen beeld.

## 9. Bronnen en kosten

- `https://plugandpay.nl/` en `https://plugandpay.nl/tarieven`, opgehaald via Firecrawl (Composio), omdat het sessienetwerk de site zelf blokkeert (proxy 403).
- Externe prijsvermeldingen ter controle: laura.nl, digitalnerd.nl, dememarketing.com. Die noemen voor Ultimate €125 of €119; de officiële pagina toont nu €119.
- Kosten: $0,0024 aan Composio-tegoed (3 pagina-opvragingen). Geen sleutels, niets verstuurd, geen proefaccount.
