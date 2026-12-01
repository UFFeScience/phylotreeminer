import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import MultiQCStats from "../components/analysis/msaComponents/MultiQCStats";

window.matchMedia =
  window.matchMedia ||
  (() => ({
    matches: false,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
  }));

afterEach(cleanup);

const sequencias = [
  { id: "A", subtitle: "primeira", sequence: "GC--AT" },
  { id: "B", subtitle: "segunda", sequence: "GCGCAT" },
];

describe("MultiQCStats — cabeçalhos verdadeiros para um alinhamento (Ms-02, P0-5)", () => {
  it("usa GC (%), Non-gap (%), Gaps (%) e Length (bp)", () => {
    const { container } = render(<MultiQCStats sequences={sequencias} />);
    const cabecalhos = Array.from(container.querySelectorAll("thead th")).map((th) =>
      th.textContent.trim(),
    );

    expect(cabecalhos).toEqual([
      "Sample Name",
      "GC (%)",
      "Non-gap (%)",
      "Gaps (%)",
      "Length (bp)",
    ]);
  });

  it("nenhum termo de RNA-Seq sobrevive na tela", () => {
    const { container } = render(<MultiQCStats sequences={sequencias} />);
    const texto = container.textContent;

    for (const proibido of ["mRNA", "rRNA", "Insert Size", "Dups", "% Aligned"]) {
      expect(texto, proibido).not.toContain(proibido);
    }
  });

  it("os números não mudaram: GC e gaps sobre o comprimento do alinhamento", () => {
    const { container } = render(<MultiQCStats sequences={sequencias} />);
    const linhaA = container.querySelector("tr.ant-table-row");
    const textos = Array.from(linhaA.querySelectorAll("td")).map((td) => td.textContent.trim());

    // "GC--AT": G+C = 2 de 6 (33,3%); sem gap = 4 de 6 (66,7%); gaps = 2 de 6 (33,3%).
    expect(textos).toContain("33.3%");
    expect(textos).toContain("66.7%");
    expect(textos).toContain("6 bp");
  });
});
