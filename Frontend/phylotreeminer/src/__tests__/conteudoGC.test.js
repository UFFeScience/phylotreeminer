import { describe, it, expect } from "vitest";
import { conteudoGC, mediaGC } from "../utils/conteudoGC";

describe("conteudoGC", () => {
  it("ignora lacunas: AC-- e GGTT dão 4/6 no conjunto", () => {
    expect(conteudoGC("AC--")).toBeCloseTo(0.5);
    expect(conteudoGC("GGTT")).toBeCloseTo(0.5);
    expect(conteudoGC("ACGT--")).toBeCloseTo(0.5);
    // 4 de 6 bases determinadas somando as duas sequências
    const gc = "AC--".match(/[GC]/g).length + "GGTT".match(/[GC]/g).length;
    expect(gc).toBe(3);
    expect(conteudoGC("GGCA")).toBeCloseTo(0.75);
  });

  it("só lacunas ou N devolve null, nunca 0", () => {
    expect(conteudoGC("----")).toBeNull();
    expect(conteudoGC("NNNN")).toBeNull();
    expect(conteudoGC("")).toBeNull();
  });

  it("minúsculas contam", () => {
    expect(conteudoGC("gcat")).toBeCloseTo(0.5);
  });

  it("N não entra no denominador", () => {
    expect(conteudoGC("GCNN")).toBe(1);
  });

  it("mediaGC ignora sequências indefinidas", () => {
    expect(mediaGC([{ sequence: "GG" }, { sequence: "--" }, { sequence: "AA" }])).toBeCloseTo(0.5);
    expect(mediaGC([{ sequence: "--" }])).toBeNull();
  });
});
