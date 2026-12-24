import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const BRONMAP = fileURLToPath(new URL('.', import.meta.url));
const GEDACHTESTREEPJE = /[\u2013\u2014]/;

function bronbestanden(map: string): string[] {
  return readdirSync(map, { withFileTypes: true }).flatMap((item) => {
    const pad = join(map, item.name);
    return item.isDirectory() ? bronbestanden(pad) : [pad];
  });
}

const regelsMetStreepje = (tekst: string): number[] =>
  tekst.split('\n').flatMap((regel, i) => (GEDACHTESTREEPJE.test(regel) ? [i + 1] : []));

describe('bewaker tegen gedachtestreepjes', () => {
  test('herkent beide tekens', () => {
    expect(regelsMetStreepje('goed-zo\nfout \u2013 hier\nfout \u2014 daar')).toEqual([2, 3]);
  });

  test('geen enkel bronbestand bevat er een', () => {
    const bestanden = bronbestanden(BRONMAP);
    const treffers = bestanden.flatMap((pad) =>
      regelsMetStreepje(readFileSync(pad, 'utf8')).map((n) => `${relative(BRONMAP, pad)}:${n}`),
    );

    expect(bestanden.length).toBeGreaterThan(10);
    expect(treffers).toEqual([]);
  });
});
