import { describe, expect, test } from 'vitest';
import { eisCenten, formatteerCenten, isCenten, rondBreuk, verdeelNaarRato } from './geld';

describe('isCenten en eisCenten', () => {
  test('accepteert gehele getallen', () => {
    expect(isCenten(0)).toBe(true);
    expect(isCenten(-5)).toBe(true);
  });

  test.each([1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 60])('weigert %s', (n) => {
    expect(isCenten(n)).toBe(false);
  });

  test.each([-1, 0.1, Number.NaN])('eisCenten gooit ONGELDIG_BEDRAG bij %s', (n) => {
    expect(() => eisCenten(n, 'prijs')).toThrowError(
      expect.objectContaining({ code: 'ONGELDIG_BEDRAG' }),
    );
  });

  test('eisCenten geeft het bedrag terug', () => {
    expect(eisCenten(12, 'prijs')).toBe(12);
  });
});

describe('formatteerCenten', () => {
  test.each([
    [1234, '€ 12,34'],
    [0, '€ 0,00'],
    [-0, '€ 0,00'],
    [5, '€ 0,05'],
    [123456, '€ 1.234,56'],
    [123456789, '€ 1.234.567,89'],
    [-1234, '-€ 12,34'],
  ])('%s wordt %s', (centen, tekst) => {
    expect(formatteerCenten(centen)).toBe(tekst);
  });

  test('weigert een kommagetal', () => {
    expect(() => formatteerCenten(1.5)).toThrowError(
      expect.objectContaining({ code: 'ONGELDIG_BEDRAG' }),
    );
  });
});

describe('rondBreuk', () => {
  test.each([
    [1, 2, 1],
    [1, 3, 0],
    [5, 2, 3],
    [2995 * 21, 121, 520],
  ])('rondt %s / %s half omhoog naar %s', (teller, noemer, uitkomst) => {
    expect(rondBreuk(teller, noemer)).toBe(uitkomst);
  });
});

describe('verdeelNaarRato', () => {
  test('verdeelt de rest naar de grootste rest en de som blijft exact', () => {
    expect(verdeelNaarRato(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(verdeelNaarRato(10, [1, 2])).toEqual([3, 7]);
  });

  test('geeft nooit meer dan het gewicht als het totaal eronder blijft', () => {
    expect(verdeelNaarRato(5, [3, 3, 0])).toEqual([3, 2, 0]);
  });

  test('blijft exact bij grote bedragen', () => {
    const delen = verdeelNaarRato(900_000_000_001, [900_000_000_000, 900_000_000_000, 1]);

    expect(delen.reduce((a, b) => a + b, 0)).toBe(900_000_000_001);
  });

  test('verdeelt nul over lege of nulgewichten', () => {
    expect(verdeelNaarRato(0, [])).toEqual([]);
    expect(verdeelNaarRato(0, [0, 0])).toEqual([0, 0]);
  });

  test('wijzigt de gewichten niet', () => {
    const gewichten = Object.freeze([2, 1]);

    expect(verdeelNaarRato(3, gewichten)).toEqual([2, 1]);
  });

  test.each([
    [10, []],
    [10, [0]],
    [10, [-1, 2]],
    [-1, [1]],
    [1.5, [1]],
  ])('weigert totaal %s met gewichten %j', (totaal, gewichten) => {
    expect(() => verdeelNaarRato(totaal, gewichten)).toThrowError(
      expect.objectContaining({ code: 'ONGELDIG_BEDRAG' }),
    );
  });
});
