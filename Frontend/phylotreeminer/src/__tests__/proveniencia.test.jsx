import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ProvenanceView from "../components/displayData/ProvenanceView";
import SystemHealth from "../components/displayData/SystemHealth";
import MethodologicalSupport from "../components/analysis/MethodologicalSupport";
import PainelDeRobustez from "../components/analysis/PainelDeRobustez";
import { rotuloDaChave } from "../components/displayData/utils/rotulosDaProveniencia";
import { REFERENCIAS_INTERNAS } from "../components/common/referenciasInternas";

window.matchMedia =
  window.matchMedia ||
  (() => ({
    matches: false,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
  }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const resposta = (corpo, status = 200) =>
  Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(corpo) });

describe("rotuloDaChave — chaves do manifesto legíveis (E-02, P1-7)", () => {
  it("as chaves que o pipeline escreve têm rótulo próprio", () => {
    expect(rotuloDaChave("cpu_count_logical")).toBe("Logical CPUs");
    expect(rotuloDaChave("memory_gb")).toBe("Memory (GB)");
    expect(rotuloDaChave("release")).toBe("Operating system release");
    expect(rotuloDaChave("random_seed")).toBe("Random seed");
    expect(rotuloDaChave("raxml_threads")).toBe("RAxML-NG threads");
  });

  it("uma chave nova cai na regra geral, com as siglas em maiúsculas, e nunca quebra", () => {
    expect(rotuloDaChave("gpu_memory_gb")).toBe("Gpu memory GB");
    expect(rotuloDaChave("cpu_model")).toBe("CPU model");
    expect(rotuloDaChave("")).toBe("");
    expect(rotuloDaChave(undefined)).toBe("");
  });
});

describe("ProvenanceView — rótulos legíveis e referências internas recolhidas (E-02, P1-7)", () => {
  const MANIFESTO = {
    run_id: "abc123",
    manifest_version: 3,
    started_at_utc: "2026-10-16T16:54:53Z",
    finished_at_utc: "2026-10-16T17:30:00Z",
    outcome: "completed",
    execution_mode: "advanced",
    git: { root: { commit: "0123456789abcdef", dirty: true } },
    environment: { cpu_count_logical: 48, memory_gb: 50.5, python: "3.10.21", release: "7.0.0-38-generic", system: "Linux" },
    reproducibility: { random_seed: 12345, iqtree_threads: 16 },
    tools_available: { iqtree: "3.1.3" },
    tools_invoked: {},
    params: {},
    inputs_sha256: {},
    outputs_sha256: {},
  };

  const montar = () => {
    globalThis.fetch = vi.fn((url) => {
      const u = String(url);
      if (u.includes("/projects/details")) return resposta({});
      if (u.includes("manifest.prov.json")) return resposta({ detail: "not found" }, 404);
      if (u.includes("manifest.json")) return resposta({ content: MANIFESTO });
      return resposta({});
    });
    return render(
      <MemoryRouter>
        <ProvenanceView projectName="Projeto_Teste" />
      </MemoryRouter>,
    );
  };

  it("mostra 'Logical CPUs', 'Memory (GB)' e 'Random seed', não 'Cpu count logical'", async () => {
    montar();
    expect(await screen.findByText("Logical CPUs")).toBeInTheDocument();
    expect(screen.getByText("Memory (GB)")).toBeInTheDocument();
    expect(screen.getByText("Random seed")).toBeInTheDocument();
    expect(screen.getByText("IQ-TREE threads")).toBeInTheDocument();
    for (const feio of ["Cpu count logical", "Memory gb", "Release"]) {
      expect(screen.queryByText(feio)).not.toBeInTheDocument();
    }
  });

  it("sem PROV: o texto principal não cita DEC nem script; o 'Technical details' recolhido sim", async () => {
    const { container } = montar();
    await screen.findByText(/This project has no PROV graph yet/);
    expect(container.textContent).not.toMatch(/DEC-\d+/);
    expect(container.textContent).not.toContain("gerar_prov.py");

    fireEvent.click(screen.getByText("Technical details"));
    await waitFor(() => expect(container.textContent).toContain(REFERENCIAS_INTERNAS.provRetroativo));
  });
});

describe("SystemHealth — os cinco estados somam o total (E-04, P1-7)", () => {
  it("o cartão 'Never Run Projects' existe e a soma dos cartões fecha com o número de projetos", async () => {
    const projetos = [
      ...Array.from({ length: 2 }, (_, i) => ({ name: `c${i}`, status: "completed", log_files: [] })),
      { name: "f0", status: "failed", log_files: [] },
      { name: "i0", status: "interrupted", log_files: [] },
      ...Array.from({ length: 3 }, (_, i) => ({ name: `n${i}`, status: "never_run", log_files: [] })),
      { name: "r0", status: "running", process_running: true, log_files: [] },
    ];
    globalThis.fetch = vi.fn(() =>
      resposta({ projects_status: Object.fromEntries(projetos.map((p) => [p.name, p])) }),
    );
    const { container } = render(<SystemHealth />);
    await screen.findByText("Never Run Projects");

    const valores = Array.from(container.querySelectorAll(".ant-statistic")).map((c) => ({
      titulo: c.querySelector(".ant-statistic-title").textContent,
      valor: Number(c.querySelector(".ant-statistic-content").textContent),
    }));
    const soma = valores
      .filter((v) => /^(Running|Completed|Failed|Interrupted|Never Run) Projects$/.test(v.titulo))
      .reduce((s, v) => s + v.valor, 0);
    expect(valores.find((v) => v.titulo === "Never Run Projects").valor).toBe(3);
    expect(soma).toBe(projetos.length);
  });
});

describe("referências internas fora do texto principal (R-06, D-01, P1-7)", () => {
  it("'No bootstrap' não cita DEC-064 à vista", async () => {
    globalThis.fetch = vi.fn((url) =>
      String(url).includes("/branch-support") ? resposta({ arvores: [], comparabilidade: {} }) : resposta({}),
    );
    const { container } = render(<MethodologicalSupport projectName="P" />);
    await screen.findByText("No bootstrap to cross with methodological support");
    expect(container.textContent).not.toMatch(/DEC-\d+/);
    fireEvent.click(screen.getByText("Technical details"));
    await waitFor(() => expect(container.textContent).toContain("DEC-064"));
  });

  it("'Linking unavailable' não cita D4/D5 nem M1.1 à vista", async () => {
    globalThis.fetch = vi.fn((url) => {
      const u = String(url);
      if (u.includes("/pattern-analysis/")) {
        return resposta({
          method_sensitive_signatures: [],
          topologically_robust: [],
          pattern_statistics: {
            total_patterns: 0,
            patterns_in_source: 0,
            discarded_by_size: 0,
            method_sensitive_count: 0,
            topologically_robust_count: 0,
            avg_pattern_size: 0,
            support_schema: { corrected: false },
          },
          tree_coverage: {},
        });
      }
      return resposta({});
    });
    const { container } = render(<PainelDeRobustez projectName="P" />);
    await screen.findByText("Linking unavailable for this project", {}, { timeout: 4000 });
    expect(container.textContent).not.toMatch(/D4\/D5|M1\.\d/);
    fireEvent.click(screen.getAllByText("Technical details")[0]);
    await waitFor(() => expect(container.textContent).toMatch(/D4\/D5/));
  });
});
