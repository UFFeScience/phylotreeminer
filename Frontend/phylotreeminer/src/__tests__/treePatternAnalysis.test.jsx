import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup, screen, fireEvent } from "@testing-library/react";
import fonteDaTerminologia from "../components/analysis/terminologiaFpmax.js?raw";
import fonteDoPainel from "../components/analysis/TreePatternAnalysis.jsx?raw";
import TreePatternAnalysis from "../components/analysis/TreePatternAnalysis";
import {
  CLADO_TOOLTIP,
  CLADO_UNIDADE,
  PADRAO_DEFINICAO,
} from "../components/analysis/terminologiaFpmax";

window.matchMedia =
  window.matchMedia ||
  (() => ({
    matches: false,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
  }));

const padrao = (ids, support) => ({
  pattern: ids,
  node_names: ids.map((i) => `Inner${i}`),
  terminals_by_node: Object.fromEntries(ids.map((i) => [`Inner${i}`, ["A", "B"]])),
  terminals: ["A", "B"],
  support,
  size: ids.length,
});

const ANALISE = {
  method_sensitive_signatures: [padrao([1, 2], 0.2)],
  topologically_robust: [padrao([3, 4, 5], 0.8)],
  pattern_statistics: {
    total_patterns: 100,
    patterns_in_source: 100,
    discarded_by_size: 0,
    method_sensitive_count: 42,
    topologically_robust_count: 58,
    avg_pattern_size: 33.83,
    support_schema: { corrected: true },
  },
  tree_coverage: {
    "tree_a.nexus": { pattern_count: 3153, avg_support: 0.4, size_range: { min: 2, max: 71, avg: 33.8 } },
  },
};

function montar() {
  globalThis.fetch = vi.fn(() =>
    Promise.resolve({ ok: true, json: () => Promise.resolve(ANALISE) }),
  );
  return render(<TreePatternAnalysis projectName="Projeto_Teste" />);
}

describe("TreePatternAnalysis — terminologia do FPMax (R-05, P1-6, parecer do D29 §5)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("usa o texto DEFINITIVO do parecer (D29 corrigido): padrão = conjunto de bipartições; unidade = bipartição (lado menor)", async () => {
    montar();
    expect(await screen.findByText(new RegExp(PADRAO_DEFINICAO))).toBeInTheDocument();
    expect(PADRAO_DEFINICAO).toBe("Pattern = set of bipartitions shared by the same trees");
    expect(CLADO_UNIDADE).toBe("Bipartition (shown by its smaller side)");
    expect(CLADO_TOOLTIP).toMatch(/^Each item is a canonical bipartition/);

    // A unidade rotula a coluna dos clados de cada padrão (a tabela está num painel recolhido).
    fireEvent.click(screen.getByText(/Patterns shared by at most θ = 30% of the trees/, { selector: ".ant-collapse-header-text" }));
    expect(await screen.findByText(CLADO_UNIDADE)).toBeInTheDocument();
  });

  it("não diz mais 'Total Patterns (clades or subtrees)', 'Clades/Subtrees' nem 'Terminal(s)'", async () => {
    const { container } = montar();
    await screen.findByText("Tree Pattern Analysis");
    for (const antigo of [
      "Total Patterns (clades or subtrees)",
      "Clades/Subtrees",
      "Method-Sensitive Clades",
      "Robust Evolutionary Clades",
      "Topologically Robust Clades",
      "Terminal(s)",
      "Terminal (nodes)",
    ]) {
      expect(container.textContent, antigo).not.toContain(antigo);
    }
  });

  it("cada número aparece uma vez só nos cartões (os antigos repetiam 42 e 58)", async () => {
    const { container } = montar();
    await screen.findByText("Tree Pattern Analysis");
    const cartoes = Array.from(container.querySelectorAll(".ant-statistic")).map((c) => ({
      titulo: c.querySelector(".ant-statistic-title").textContent,
      valor: c.querySelector(".ant-statistic-content").textContent,
    }));
    expect(cartoes).toEqual([
      { titulo: "Patterns", valor: "100" },
      { titulo: "Patterns shared by at most θ = 30% of the trees", valor: "42" },
      { titulo: "Patterns shared by at least θ = 40% of the trees", valor: "58" },
      { titulo: "Average pattern size", valor: "33.83clades" },
    ]);
  });

  it("os limiares são frações de 0 a 1, não '%'", async () => {
    const { container } = montar();
    await screen.findByText("Tree Pattern Analysis");
    expect(container.textContent).toContain("At most: θ (0–1)");
    expect(container.textContent).toContain("At least: θ (0–1)");
    expect(container.textContent).not.toMatch(/\((Max|Min) %\)/);
    expect(container.textContent).toContain("θ is a choice, not a natural threshold");
    expect(container.textContent).not.toMatch(/Strong evolutionary|Phylogenetic Interpretation/);
  });

  it("a cobertura por árvore diz o que o número conta, sem a palavra 'Pattern' solta nem 'Terminal(s)'", async () => {
    montar();
    expect(await screen.findByText("Bipartition occurrences in patterns: 3153")).toBeInTheDocument();
    expect(screen.getByText(/Pattern size: 2-71 clades \(avg: 33.8\)/)).toBeInTheDocument();
  });

  it("o painel dos robustos não repete o título do painel dos sensíveis (era cópia dele)", () => {
    // O título vive num dropdown que só abre com o mouse e só existe quando há
    // sequências compartilhadas; por isso a conferência é no texto-fonte.
    const fonte = fonteDoPainel;
    expect(fonte.split("Shared sequences in patterns shared by at most θ of the trees")).toHaveLength(2);
    expect(fonte.split("Shared sequences in patterns shared by at least θ of the trees")).toHaveLength(2);
  });

  it("o texto PROVISÓRIO fica num comentário, para voltar se preciso, e há o aviso de projeto minerado antes do D29-a", () => {
    const fonte = fonteDaTerminologia;
    expect(fonte).toContain("Pattern = set of clades found together in the same trees");
    expect(fonte).toContain("Clade (as written in the tree file)");
    expect(fonte).toMatch(/PROVISÓRIO/);
    expect(fonte).toMatch(/D29-a/);
  });
});
