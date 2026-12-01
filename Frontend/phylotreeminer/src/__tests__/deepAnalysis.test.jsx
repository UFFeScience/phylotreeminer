import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, cleanup, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";

import { SECOES_DA_ANALISE } from "../components/analysis/secoesDaAnalise";

// O mapa e a série temporal têm os seus próprios testes e pedem Leaflet/recharts.
vi.mock("../components/analysis/Tree/GeographicDistribution", () => ({
  default: () => <div>mapa</div>,
}));
vi.mock("../components/analysis/Tree/TemporalInsights", () => ({
  default: () => <div>serie temporal</div>,
}));

import DeepAnalysis from "../components/analysis/DeepAnalysis";

window.matchMedia =
  window.matchMedia ||
  (() => ({
    matches: false,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
  }));

const PROJETO = "Projeto_Teste";

function mockFetch({ pendentes = [] } = {}) {
  globalThis.fetch = vi.fn((url) => {
    if (pendentes.some((trecho) => url.includes(trecho))) return new Promise(() => {});
    const corpo = url.includes("/pattern-analysis/")
      ? {
          method_sensitive_signatures: [],
          topologically_robust: [],
          pattern_statistics: {
            total_patterns: 0,
            patterns_in_source: 0,
            discarded_by_size: 0,
            method_sensitive_count: 0,
            topologically_robust_count: 0,
            avg_pattern_size: 0,
            support_schema: { corrected: true },
          },
          tree_coverage: {},
        }
      : url.includes("/divergence-dates")
        ? {}
        : url.includes("/methodological-support")
          ? { M: 1, clados: [] }
          : url.includes("/branch-support")
            ? { arvores: [] }
            : url.includes("/insights")
              ? { metrics: {}, timelineData: [], countryData: [] }
              : url.includes("/search-nodes")
                ? []
                : {};
    return Promise.resolve({ ok: true, json: () => Promise.resolve(corpo) });
  });
}

const comCliente = (ui) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    {ui}
  </QueryClientProvider>
);

describe("DeepAnalysis — índice fixo e âncoras (P1-1, R-01)", () => {
  beforeEach(() => {
    mockFetch();
    Element.prototype.scrollIntoView = vi.fn();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("toda seção do índice tem um âncora com o mesmo id no painel", async () => {
    const { container } = render(comCliente(<DeepAnalysis projectName={PROJETO} />));
    await waitFor(() => expect(container.querySelector("#deep-sequencias")).not.toBeNull(), { timeout: 4000 });

    for (const { id } of SECOES_DA_ANALISE) {
      expect(container.querySelector(`#${id}`), `âncora ${id}`).not.toBeNull();
    }
    // ids únicos: um duplicado levaria o salto à seção errada.
    const ids = SECOES_DA_ANALISE.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(container.querySelectorAll(`#${id}`)).toHaveLength(1);
  });

  it("o índice é um <nav> com um link #id por seção, todos habilitados quando a seção existe", async () => {
    const { container } = render(comCliente(<DeepAnalysis projectName={PROJETO} />));
    const nav = await screen.findByRole("navigation", { name: /sections of the deep analysis/i });
    await waitFor(() => expect(container.querySelector("#deep-sequencias")).not.toBeNull(), { timeout: 4000 });

    for (const { id, rotulo } of SECOES_DA_ANALISE) {
      const link = within(nav).getByRole("link", { name: rotulo });
      expect(link).toHaveAttribute("href", `#${id}`);
      await waitFor(() => expect(link).toHaveAttribute("aria-disabled", "false"));
    }
  });

  it("a seção que ainda não carregou aparece desabilitada, e não leva a lugar nenhum", async () => {
    // O insights nunca responde: Sequences/Map/Time series não existem.
    mockFetch({ pendentes: ["/insights", "/search-nodes"] });
    render(comCliente(<DeepAnalysis projectName={PROJETO} />));
    const nav = await screen.findByRole("navigation", { name: /sections of the deep analysis/i });

    const mapa = within(nav).getByRole("link", { name: "Map" });
    await waitFor(() => expect(mapa).toHaveAttribute("aria-disabled", "true"));
    fireEvent.click(mapa);
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
  });

  it("clicar num item rola até a seção certa", async () => {
    const { container } = render(comCliente(<DeepAnalysis projectName={PROJETO} />));
    const nav = await screen.findByRole("navigation", { name: /sections of the deep analysis/i });
    await waitFor(() => expect(container.querySelector("#deep-datas")).not.toBeNull());

    const link = within(nav).getByRole("link", { name: "Divergence dates" });
    await waitFor(() => expect(link).toHaveAttribute("aria-disabled", "false"));
    fireEvent.click(link);

    expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1);
    expect(Element.prototype.scrollIntoView.mock.contexts[0].id).toBe("deep-datas");
  });

  it("o índice fica fixo no topo da área que rola", async () => {
    render(comCliente(<DeepAnalysis projectName={PROJETO} />));
    const nav = await screen.findByRole("navigation", { name: /sections of the deep analysis/i });
    expect(nav.style.position).toBe("sticky");
    expect(nav.style.top).toBe("0px");
  });
});

// Cartões de ação do detalhe do projeto (P-03)
const comandosRecebidos = [];
vi.mock("../components/displayData/projectExplorer", () => ({
  default: ({ initialProjectName, comando }) => {
    comandosRecebidos.push(comando);
    return <div data-testid="explorador">{initialProjectName}</div>;
  },
}));

import ProjectDetailView from "../components/displayData/projectDetailsView";

const LocalAtual = () => <div data-testid="local">{useLocation().pathname + useLocation().search}</div>;

describe("ProjectDetailView — cartões de ação (P-03)", () => {
  afterEach(() => {
    cleanup();
    comandosRecebidos.length = 0;
  });

  const abrir = () =>
    render(
      <MemoryRouter initialEntries={["/projects"]}>
        <Routes>
          <Route path="/projects" element={<ProjectDetailView projectName="Variola_X" onBack={() => {}} />} />
          <Route path="/provenance" element={<LocalAtual />} />
        </Routes>
      </MemoryRouter>,
    );

  it("mostra Trees, Deep Analysis, Compare trees e Provenance como botões", () => {
    abrir();
    for (const nome of [/^Trees:/, /^Deep Analysis:/, /^Compare trees:/, /^Provenance:/]) {
      expect(screen.getByRole("button", { name: nome })).toBeInTheDocument();
    }
  });

  it("cada cartão pede ao explorador a ação certa, e repetir o pedido muda o `n`", () => {
    abrir();
    expect(comandosRecebidos.at(-1)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /^Deep Analysis:/ }));
    expect(comandosRecebidos.at(-1)).toEqual({ tipo: "deep", n: 1 });
    fireEvent.click(screen.getByRole("button", { name: /^Deep Analysis:/ }));
    expect(comandosRecebidos.at(-1)).toEqual({ tipo: "deep", n: 2 });

    fireEvent.click(screen.getByRole("button", { name: /^Compare trees:/ }));
    expect(comandosRecebidos.at(-1)).toEqual({ tipo: "compare", n: 3 });
    fireEvent.click(screen.getByRole("button", { name: /^Trees:/ }));
    expect(comandosRecebidos.at(-1)).toEqual({ tipo: "trees", n: 4 });
  });

  it("o cartão de proveniência leva à tela do projeto", () => {
    abrir();
    fireEvent.click(screen.getByRole("button", { name: /^Provenance:/ }));
    expect(screen.getByTestId("local")).toHaveTextContent("/provenance?project=Variola_X");
  });

  it("Enter e Espaço também acionam o cartão", () => {
    abrir();
    fireEvent.keyDown(screen.getByRole("button", { name: /^Deep Analysis:/ }), { key: "Enter" });
    expect(comandosRecebidos.at(-1)?.tipo).toBe("deep");
    fireEvent.keyDown(screen.getByRole("button", { name: /^Compare trees:/ }), { key: " " });
    expect(comandosRecebidos.at(-1)?.tipo).toBe("compare");
  });
});
