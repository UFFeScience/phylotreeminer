import { describe, it, expect } from "vitest";
import {
  arredondarNumerosLongos,
  estruturarMotivoDaRecusa,
} from "../components/analysis/motivoDaRecusa";

// Recorte do motivo real do Zika-21 (manifesto 20261029b).
const MOTIVO =
  "nenhuma árvore foi datada — tree_dataset_final_mafft_iqtree.nexus: sem sinal temporal no grupo interno: " +
  "regressão raiz-ponta com inclinação -0.0006204221470019343 (R² 0.07003527698090467, n=17) — datar produziria " +
  "número sem lastro (E12 §4); tree_dataset_final_mafft_iterative_iqtree.nexus: sem sinal temporal no grupo interno: " +
  "regressão raiz-ponta com inclinação -3.4587765957446835e-05 (R² 0.0004511114757861557, n=17) — datar produziria " +
  "número sem lastro (E12 §4)";

describe("arredondarNumerosLongos", () => {
  it("usa 3 algarismos significativos nos decimais longos", () => {
    expect(arredondarNumerosLongos("R² 0.07003527698090467")).toBe("R² 0.0700");
    expect(arredondarNumerosLongos("inclinação -0.0006204221470019343")).toBe("inclinação -0.000620");
  });

  it("trata a notação científica", () => {
    expect(arredondarNumerosLongos("-3.4587765957446835e-05")).toBe("-0.0000346");
  });

  it("não mexe em contagens, anos curtos nem acessos", () => {
    const t = "n=17, 1944.93, NC_008030.1, KF268948.1, 2026-10-29";
    expect(arredondarNumerosLongos(t)).toBe(t);
  });

  it("nulo vira texto vazio", () => {
    expect(arredondarNumerosLongos(null)).toBe("");
  });
});

describe("estruturarMotivoDaRecusa", () => {
  it("quebra um item por árvore e separa o cabeçalho", () => {
    const { cabecalho, itens } = estruturarMotivoDaRecusa(MOTIVO);
    expect(cabecalho).toBe("nenhuma árvore foi datada");
    expect(itens).toHaveLength(2);
    expect(itens[0].startsWith("tree_dataset_final_mafft_iqtree.nexus:")).toBe(true);
    expect(itens[1].startsWith("tree_dataset_final_mafft_iterative_iqtree.nexus:")).toBe(true);
    expect(itens[0]).toContain("R² 0.0700");
    expect(itens[1]).toContain("-0.0000346");
    expect(itens.join(" ")).not.toMatch(/\d\.\d{10,}/);
  });

  it("motivo sem itens por árvore volta inteiro, sem lista", () => {
    const t = "nenhuma árvore foi datada — sem sinal temporal no grupo interno";
    expect(estruturarMotivoDaRecusa(t)).toEqual({ cabecalho: t, itens: [] });
  });

  it("vazio devolve estrutura vazia", () => {
    expect(estruturarMotivoDaRecusa(undefined)).toEqual({ cabecalho: "", itens: [] });
  });
});
