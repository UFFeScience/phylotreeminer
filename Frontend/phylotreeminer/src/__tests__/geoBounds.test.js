import { describe, it, expect } from "vitest";
import {
  PALETA_DOS_PAISES,
  RAIO_MAXIMO_M,
  RAIO_MINIMO_M,
  calcularRaio,
  corDosPaises,
  legendaDeRaio,
  limitesDosPaises,
} from "../components/analysis/Tree/geoBounds";
import { analisarData, serieAnual, ticksInteiros } from "../components/analysis/Tree/serieTemporal";

// Os 6 países do Zika-21 que o mapa antigo deixava fora da vista (S-01):
// centro fixo [20, 0] e zoom 3 mostravam só 4 de 7.
const ZIKA = [
  { country: "Canada", coordinates: [56.1, -106.3], count: 1 },
  { country: "Cambodia", coordinates: [12.6, 104.9], count: 2 },
  { country: "Micronesia", coordinates: [7.4, 150.5], count: 1 },
  { country: "Brazil", coordinates: [-14.2, -51.9], count: 5 },
  { country: "Singapore", coordinates: [1.35, 103.8], count: 3 },
  { country: "Uganda", coordinates: [1.4, 32.3], count: 1 },
];

describe("limitesDosPaises — o enquadramento do mapa (S-01, P1-4)", () => {
  it("contém todos os países, inclusive Canadá, Camboja e Micronésia", () => {
    const comRaio = ZIKA.map((p) => ({ ...p, radius: 50000 }));
    const [[sul, oeste], [norte, leste]] = limitesDosPaises(comRaio);
    for (const { coordinates: [lat, lon] } of ZIKA) {
      expect(lat).toBeGreaterThanOrEqual(sul);
      expect(lat).toBeLessThanOrEqual(norte);
      expect(lon).toBeGreaterThanOrEqual(oeste);
      expect(lon).toBeLessThanOrEqual(leste);
    }
    // O retângulo é de fato apertado: não é o mundo inteiro.
    expect(sul).toBeGreaterThan(-20);
    expect(norte).toBeLessThan(60);
  });

  it("inclui a borda do círculo, não só o centro", () => {
    const [[sul, oeste], [norte, leste]] = limitesDosPaises([
      { coordinates: [0, 0], radius: RAIO_MAXIMO_M },
    ]);
    // 400 km ~ 3,6 graus no equador.
    expect(norte).toBeGreaterThan(3.5);
    expect(sul).toBeLessThan(-3.5);
    expect(leste).toBeGreaterThan(3.5);
    expect(oeste).toBeLessThan(-3.5);
  });

  it("um país só dá um retângulo com área (nunca um ponto)", () => {
    const [[sul, oeste], [norte, leste]] = limitesDosPaises([{ coordinates: [-14.2, -51.9], count: 4 }]);
    expect(norte).toBeGreaterThan(sul);
    expect(leste).toBeGreaterThan(oeste);
  });

  it("sem país com coordenada válida devolve null, e ignora o que não é número", () => {
    expect(limitesDosPaises([])).toBeNull();
    expect(limitesDosPaises(null)).toBeNull();
    expect(limitesDosPaises([{ coordinates: [NaN, 3] }, { coordinates: null }, {}])).toBeNull();
    expect(limitesDosPaises([{ coordinates: [NaN, 3] }, { coordinates: [10, 20] }])).not.toBeNull();
  });

  it("não passa dos limites do mundo", () => {
    const [[sul, oeste], [norte, leste]] = limitesDosPaises([{ coordinates: [89.9, 179.9], radius: RAIO_MAXIMO_M }]);
    expect(norte).toBeLessThanOrEqual(90);
    expect(leste).toBeLessThanOrEqual(180);
    expect(sul).toBeGreaterThanOrEqual(-90);
    expect(oeste).toBeGreaterThanOrEqual(-180);
  });
});

describe("corDosPaises — uma cor por país (S-01)", () => {
  it("nenhum país repete cor, até muito além do tamanho da paleta", () => {
    const paises = Array.from({ length: 60 }, (_, i) => `Pais ${String(i).padStart(2, "0")}`);
    const cores = corDosPaises(paises);
    expect(new Set(cores.values()).size).toBe(60);
  });

  it("os 7 países do Zika-21 saem todos com cor própria (o hash antigo dava 3 roxos)", () => {
    const cores = corDosPaises([...ZIKA.map((p) => p.country), "Mexico"]);
    expect(new Set(cores.values()).size).toBe(7);
  });

  it("é determinística e não depende da ordem em que os países chegam", () => {
    const a = corDosPaises(["Brazil", "Canada", "Uganda"]);
    const b = corDosPaises(["Uganda", "Canada", "Brazil", "Canada"]);
    for (const p of ["Brazil", "Canada", "Uganda"]) expect(a.get(p)).toBe(b.get(p));
  });

  it("as primeiras cores são as da paleta, em ordem alfabética", () => {
    const cores = corDosPaises(["Canada", "Brazil"]);
    expect(cores.get("Brazil")).toBe(PALETA_DOS_PAISES[0]);
    expect(cores.get("Canada")).toBe(PALETA_DOS_PAISES[1]);
  });
});

describe("raio e legenda de raio (P1-4)", () => {
  it("o raio vai de 10 km (país sem sequência) a 400 km (o país com mais sequências)", () => {
    expect(calcularRaio(28, 28)).toBe(RAIO_MAXIMO_M);
    expect(calcularRaio(0, 28)).toBe(RAIO_MINIMO_M);
    expect(calcularRaio(7, 28)).toBeGreaterThan(RAIO_MINIMO_M);
    expect(calcularRaio(7, 28)).toBeLessThan(RAIO_MAXIMO_M);
    expect(calcularRaio(3, 0)).toBe(RAIO_MINIMO_M);
  });

  it("a legenda traz o menor, o do meio e o maior, com o raio em km que o mapa realmente usa", () => {
    const itens = legendaDeRaio(ZIKA);
    expect(itens.map((i) => i.count)).toEqual([1, 2, 5]);
    expect(itens.at(-1).raioKm).toBe(400);
    expect(itens[0].raioKm).toBe(Math.round(calcularRaio(1, 5) / 1000));
  });

  it("com um ou dois valores só, mostra os que há; sem dados, nada", () => {
    expect(legendaDeRaio([{ count: 4 }, { count: 4 }]).map((i) => i.count)).toEqual([4]);
    expect(legendaDeRaio([{ count: 1 }, { count: 9 }]).map((i) => i.count)).toEqual([1, 9]);
    expect(legendaDeRaio([])).toEqual([]);
  });
});

describe("serieAnual — eixo de tempo contínuo e inteiro (S-02, P1-4)", () => {
  it("preenche os anos sem sequência com 0 (antes o eixo pulava de 1969 para 1976 com o mesmo espaçamento)", () => {
    const { pontos } = serieAnual(
      [
        { year: "1969", count: 2 },
        { year: "1976", count: 1 },
        { year: "Unknown Date", count: 40 },
      ],
      [],
    );
    expect(pontos.map((p) => p.ano)).toEqual(["1969", "1970", "1971", "1972", "1973", "1974", "1975", "1976"]);
    expect(pontos.map((p) => p.n)).toEqual([2, 0, 0, 0, 0, 0, 0, 1]);
  });

  it("sem agregação do backend, conta por ano a partir das sequências e ignora as sem data", () => {
    const seqs = [
      { year: "2015-03-02" },
      { year: "Mar-2015" },
      { year: "2017" },
      { year: "Unknown Date" },
      { year: undefined },
    ];
    const { pontos } = serieAnual(null, seqs);
    expect(pontos).toEqual([
      { ano: "2015", n: 2 },
      { ano: "2016", n: 0 },
      { ano: "2017", n: 1 },
    ]);
  });

  it("o ano é o de UTC: new Date('2016') é a meia-noite UTC e não pode virar 2015 num fuso a oeste", () => {
    const { pontos } = serieAnual(null, [{ year: "2016" }]);
    expect(pontos).toEqual([{ ano: "2016", n: 1 }]);
  });

  it("sem nenhuma data não há série: o componente mostra o estado vazio", () => {
    expect(serieAnual([], [{ year: "Unknown Date" }, { year: undefined }]).pontos).toEqual([]);
    expect(serieAnual([{ year: "Unknown Date", count: 51 }], [{}]).pontos).toEqual([]);
  });

  it("analisarData lê DD-MM-YYYY, Mon-YYYY e ISO, e devolve null para o que não é data", () => {
    expect(analisarData("02-03-2015").getUTCFullYear()).toBe(2015);
    expect(analisarData("Mar-2015").getUTCMonth()).toBe(2);
    expect(analisarData("2015-03-02").getUTCFullYear()).toBe(2015);
    expect(analisarData("2015-12-31").getUTCMonth()).toBe(11); // antes: Invalid Date
    expect(analisarData("31-31-2015")).toBeNull(); // inválida vira null, não Invalid Date
    expect(analisarData("lixo")).toBeNull();
    expect(analisarData("Unknown Date")).toBeNull();
    expect(analisarData(undefined)).toBeNull();
  });
});

describe("ticksInteiros — contagem não tem ticks em 0,5", () => {
  it("só inteiros, de 0 ao máximo, e poucas marcas", () => {
    for (const max of [1, 2, 3, 5, 7, 10, 28, 100]) {
      const t = ticksInteiros(max);
      expect(t.every(Number.isInteger)).toBe(true);
      expect(t[0]).toBe(0);
      expect(t.at(-1)).toBeGreaterThanOrEqual(max);
      expect(t.length).toBeLessThanOrEqual(7);
    }
    expect(ticksInteiros(1)).toEqual([0, 1]);
    expect(ticksInteiros(0)).toEqual([0, 1]);
  });
});
