# kassa-kern

Losse rekenkern voor een betaalpagina: kassakoopje, kortingscode, btw per regel,
betaalstatus, factuur en upsell met een klik. Alleen zuivere logica met tests, zonder
betaalprovider, database of scherm.

De afspraken staan in [SPEC.md](./SPEC.md).

## Tests draaien

```bash
npm install
npm run typecheck
npm test
npm run coverage
```

## Gebruik

Alles wordt geëxporteerd uit `src/index.ts`. Geld is altijd een geheel aantal centen en
de tijd komt binnen als parameter (`nu`).

Let op bij het aansluiten op een echte app:

- De app levert het `bestellingId` aan in de gegevens van `berekenBestelling`.
- Roep `magUpsell` aan voordat je `maakUpsellBestelling` gebruikt.
- `volgendFactuurnummer`, `bewaarFactuur` en het bewaren van de status horen in een
  database in een transactie. De wachtrij in `verwerkMelding` werkt alleen binnen een proces.
- De app hoogt `gebruikt` van een kortingscode zelf op.
