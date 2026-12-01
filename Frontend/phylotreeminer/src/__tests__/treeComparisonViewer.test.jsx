import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup, screen } from "@testing-library/react";
import TreeComparisonViewer from "../components/analysis/TreeComparisonViewer";

window.matchMedia =
  window.matchMedia ||
  (() => ({
    matches: false,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
  }));

// O desenho D3 das duas árvores não é o assunto aqui.
const propsDasArvores = [];
vi.mock("../components/analysis/PhylogeneticTreeViewer", () => ({
  default: (props) => {
    propsDasArvores.push(props);
    return <div data-testid="arvore" />;
  },
}));

afterEach(cleanup);

// VARV-52, IQ-TREE × RAxML (execução pós-D28, ainda com dirty:true): RF 4 de 96.
const comparacao = (extra = {}) => ({
  similarity_score: 95.83,
  rf_distance: 4,
  rf_max: 96,
  rf_normalized: 0.0417,
  quartet_distance: null,
  quartet_max: null,
  quartet_note: "Quartet distance needs binary trees.",
  common_clades: 46,
  conflicting_clades: 4,
  taxon_count: 51,
  comparison_notes: {
    similarity_interpretation: "Trees are nearly identical",
    rf_interpretation: "RF 4 of 96",
  },
  tree1_stats: { total_nodes: 100, leaf_nodes: 51, internal_nodes: 49 },
  tree2_stats: { total_nodes: 100, leaf_nodes: 51, internal_nodes: 49 },
  ...extra,
});

const montar = (dados) =>
  render(
    <TreeComparisonViewer
      tree1="(A,B);"
      tree2="(A,B);"
      tree1Name="iqtree"
      tree2Name="raxml"
      comparisonData={dados}
      projectName={null}
    />,
  );

describe("TreeComparisonViewer — texto coerente e neutro (M-02..M-05, P0-8)", () => {
  it("com RF 4/96 não diz 'significant differences' e traz os números", () => {
    montar(comparacao());

    expect(document.body.textContent).not.toMatch(/significant differences/i);
    expect(document.body.textContent).toContain("4 of 50 clades appear in only one of the two trees");
    expect(document.body.textContent).toContain("RF = 4 of a possible 96");
  });

  it("os clados em comum também saem como número, sem 'consistent aspects'", () => {
    montar(comparacao());

    expect(document.body.textContent).toContain("46 of 50 clades are present in both trees");
    expect(document.body.textContent).not.toMatch(/consistent aspects/i);
  });

  it("quarteto indefinido mostra 'not defined', nunca 'undefined'", () => {
    montar(comparacao());

    expect(screen.getByText("not defined")).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("undefined");
  });

  it("a similaridade aparece uma vez como número (a barra), não em um cartão repetido", () => {
    montar(comparacao());

    expect(screen.queryByText("Percentage of shared clades")).not.toBeInTheDocument();
    const ocorrencias = document.body.textContent.match(/95\.83/g) || [];
    expect(ocorrencias.length).toBeLessThanOrEqual(1);
  });

  it("RF e quarteto não ficam vermelhos só porque são maiores que zero", () => {
    const { container } = montar(comparacao({ quartet_distance: 12, quartet_max: 100, quartet_note: null }));

    const valores = Array.from(container.querySelectorAll(".ant-statistic-content-value")).map(
      (el) => el.closest(".ant-statistic-content")?.style.color || el.parentElement.style.color,
    );
    expect(valores.length).toBeGreaterThan(0);
    const vermelhos = valores.filter((c) => /cf1322|rgb\(207, 19, 34\)/i.test(c));
    expect(vermelhos).toEqual([]);
  });

  it("sem rf_max o texto ainda sai, só sem o máximo", () => {
    montar(comparacao({ rf_max: null }));

    expect(document.body.textContent).toContain("4 of 50 clades appear in only one of the two trees.");
    expect(document.body.textContent).not.toContain("possible");
  });
});

// P1-2 (M-01, A-09): árvores empilhadas, em largura total, com Normalize ligado.
describe("TreeComparisonViewer — árvores empilhadas e normalizadas (M-01, P1-2)", () => {
  it("cada árvore ocupa a largura inteira (uma embaixo da outra), com altura de leitura", () => {
    const { container } = montar(comparacao());
    const cartoes = Array.from(container.querySelectorAll(".ant-card")).filter((c) =>
      /^Tree [12]:/.test(c.querySelector(".ant-card-head-title")?.textContent || ""),
    );
    expect(cartoes).toHaveLength(2);
    // As duas abrem com o espaçamento por profundidade ligado, e cada uma
    // exporta com o próprio nome.
    const recentes = propsDasArvores.slice(-2);
    expect(recentes.map((p) => p.normalizeByDefault)).toEqual([true, true]);
    expect(recentes.map((p) => p.treeName)).toEqual(["iqtree", "raxml"]);
    for (const cartao of cartoes) {
      // Antes: `Col span={12}`, lado a lado, 400 px de altura.
      expect(cartao.closest(".ant-col").className).toContain("ant-col-24");
      expect(cartao.closest(".ant-col").className).not.toContain("ant-col-12");
      const altura = cartao.querySelector(".ant-card-body > div").style.height;
      expect(altura).toBe("clamp(380px, 48vh, 520px)");
    }
  });
});

// Sem veredito do backend: fração e razão, em cor neutra.
describe("TreeComparisonViewer — sem frases de veredito do backend", () => {
  const comVeredito = () =>
    comparacao({
      rf_distance: 28,
      rf_max: 96,
      quartet_distance: 12,
      quartet_max: 100,
      quartet_note: null,
      common_clades: 36,
      conflicting_clades: 28,
      comparison_notes: {
        similarity_interpretation: "Trees are very similar",
        rf_interpretation: "similar with small differences",
        quartet_interpretation: "Moderate quartet discordance",
        consistency: "Results are consistent",
      },
    });

  it("não exibe as frases do backend e exibe a fração e a razão", () => {
    montar(comVeredito());
    const texto = document.body.textContent;

    expect(texto).not.toMatch(/very similar/i);
    expect(texto).not.toMatch(/small differences/i);
    expect(texto).not.toMatch(/Moderate/);
    expect(texto).not.toMatch(/consistent/i);
    expect(texto).toContain("28 / 96");
    expect(texto).toContain("ratio: 0.292");
    expect(texto).toContain("Shared clades");
    expect(texto).toContain("36 / 64");
  });
});
