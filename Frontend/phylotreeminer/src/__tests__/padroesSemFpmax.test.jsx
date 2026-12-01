import { describe, it, expect, vi, afterEach } from "vitest";
import { render, waitFor, cleanup, screen } from "@testing-library/react";
import TreePatternAnalysis from "../components/analysis/TreePatternAnalysis";

window.matchMedia =
  window.matchMedia ||
  (() => ({
    matches: false,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
  }));

function mockFetch(status, corpo) {
  global.fetch = vi.fn(() =>
    Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(corpo) }),
  );
}

// Revisão do BMC (DEC-150): o ZIKV-478 interrompido não tem FPMax, e o painel
// abria com "Analysis Error". Projeto sem padrões é estado, não falha.
describe("TreePatternAnalysis — projeto sem saída do FPMax", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("404 mostra aviso informativo, não erro", async () => {
    mockFetch(404, { detail: "Arquivo FPMax não encontrado" });
    render(<TreePatternAnalysis projectName="Projeto_Interrompido" />);

    await waitFor(() =>
      expect(screen.getByText("No FPMax patterns for this project")).toBeInTheDocument(),
    );
    expect(screen.queryByText("Analysis Error")).not.toBeInTheDocument();
    expect(screen.queryByText(/Arquivo FPMax/)).not.toBeInTheDocument();
  });

  it("500 continua sendo erro", async () => {
    mockFetch(500, { detail: "Erro na análise de padrões." });
    render(<TreePatternAnalysis projectName="Projeto_Quebrado" />);

    await waitFor(() => expect(screen.getByText("Analysis Error")).toBeInTheDocument());
    expect(screen.queryByText("No FPMax patterns for this project")).not.toBeInTheDocument();
  });
});
