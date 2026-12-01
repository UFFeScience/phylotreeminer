import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ProjectGallery from "../components/displayData/projectsGallery";
import ProjectsCardsView from "../components/displayData/projectsCardsView";
import { ListaDeResultados } from "../pages/AnalysisPage";
import { fetchProjects, anexarStatus } from "../services/dataServices";

window.matchMedia =
  window.matchMedia ||
  (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));

vi.mock("../components/analysis/DeepAnalysis", () => ({ default: () => null }));
vi.mock("../components/analysis/PhylogeneticTreeViewer", () => ({ default: () => null }));
vi.mock("../components/analysis/MSAViewer", () => ({ default: () => null }));
vi.mock("../components/analysis/InsightsPanelAntd", () => ({ default: () => null }));
vi.mock("../components/analysis/GraphVisualization", () => ({ default: () => null }));
vi.mock("../components/CQLExecutor", () => ({ default: () => null }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const ok = (corpo) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(corpo) });
// O que o nginx devolveu ao `fetch` no defeito D1: HTML, que não é JSON.
const html = () =>
  Promise.resolve({ ok: true, status: 200, json: () => Promise.reject(new SyntaxError("Unexpected token <")) });

// Forma real de `GET /projects` (sem `status`) e de `GET /projects/status`.
const LISTA = [
  { name: "Zika_21seq_d1", last_modified: "2026-10-19T17:56:50", duration: 396 },
  { name: "emAndamento", last_modified: "2026-10-19T17:56:50", duration: null },
];
const STATUS = { Zika_21seq_d1: "completed", emAndamento: "running" };

describe("D1 — a chamada de dados pede JSON e a tela não quebra com resposta inesperada", () => {
  it("fetchProjects usa Accept: application/json e uma chave de cache própria", async () => {
    globalThis.fetch = vi.fn(() => ok(LISTA));
    await fetchProjects();
    const [url, opcoes] = globalThis.fetch.mock.calls[0];
    expect(String(url)).toMatch(/\/projects\?format=json$/);
    expect(opcoes.headers.Accept).toBe("application/json");
  });

  it("resposta que não é lista vira erro, não exceção de `.length`", async () => {
    globalThis.fetch = vi.fn(() => html());
    await expect(fetchProjects()).rejects.toThrow(/Unexpected response/);
  });

  it("ProjectGallery mostra o estado de erro existente quando recebe HTML", async () => {
    globalThis.fetch = vi.fn(() => html());
    render(
      <MemoryRouter>
        <ProjectGallery onProjectSelect={() => {}} />
      </MemoryRouter>,
    );
    expect(await screen.findByText(/Unexpected response/)).toBeInTheDocument();
    expect(screen.queryByText(/reading 'length'/)).toBeNull();
  });
});

describe("D2 — Completed projects usa o estado vindo de /projects/status", () => {
  it("anexarStatus: ausente ou fora do vocabulário vira unknown", () => {
    expect(anexarStatus(LISTA, { Zika_21seq_d1: "completed", emAndamento: "xyz" }).map((p) => p.status)).toEqual([
      "completed",
      "unknown",
    ]);
  });

  it("com a resposta real das duas rotas, a lista mostra o concluído e não o em andamento", async () => {
    globalThis.fetch = vi.fn((url) => (String(url).includes("/projects/status") ? ok(STATUS) : ok(LISTA)));
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <ListaDeResultados />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByRole("link", { name: "Zika_21seq_d1" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "emAndamento" })).toBeNull();
  });
});

describe("D4 — cartão com nome longo", () => {
  it("o título abrevia com reticências NO MEIO (o fim continua visível) e o nome completo vai no tooltip", async () => {
    const nome = "Variola_VARV52_reexec_20261016_com_um_nome_bem_comprido";
    const { container } = render(
      <MemoryRouter>
        <ProjectsCardsView
          projects={[{ name: nome, status: "completed", last_modified: null, duration: null }]}
          statusMap={{ completed: { color: "success", icon: null, text: "Completed" } }}
          onProjectSelect={() => {}}
        />
      </MemoryRouter>,
    );
    await waitFor(() => expect(container.querySelector(".ant-card-head-title")).not.toBeNull());
    const titulo = container.querySelector(".ant-card-head-title").textContent;
    expect(titulo).toContain("…");
    expect(titulo.endsWith("comprido")).toBe(true);
    expect(titulo.startsWith("Variola_")).toBe(true);
    expect(titulo).not.toBe(nome);
  });
});

describe("Lista de resultados — ordem e busca", () => {
  const LISTA_VARIOS = [
    { name: "Antigo_20260901", last_modified: "2026-09-01T10:00:00", duration: 10 },
    { name: "Zika_novo_20261029b", last_modified: "2026-10-29T16:01:55", duration: 10 },
    { name: "Meio_20261016", last_modified: "2026-10-16T09:00:00", duration: 10 },
  ];
  const STATUS_VARIOS = {
    Antigo_20260901: "completed",
    Zika_novo_20261029b: "completed",
    Meio_20261016: "completed",
  };
  const montarLista = () => {
    globalThis.fetch = vi.fn((url) =>
      String(url).includes("/projects/status") ? ok(STATUS_VARIOS) : ok(LISTA_VARIOS),
    );
    return render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <ListaDeResultados />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };

  it("ordena do mais recente para o mais antigo", async () => {
    montarLista();
    await screen.findByRole("link", { name: "Zika_novo_20261029b" });
    const nomes = screen.getAllByRole("link").map((a) => a.textContent);
    expect(nomes).toEqual(["Zika_novo_20261029b", "Meio_20261016", "Antigo_20260901"]);
  });

  it("o campo de busca filtra por trecho do nome", async () => {
    const { fireEvent } = await import("@testing-library/react");
    montarLista();
    await screen.findByRole("link", { name: "Meio_20261016" });
    fireEvent.change(screen.getByLabelText("Search completed projects"), { target: { value: "meio" } });
    expect(screen.queryByRole("link", { name: "Antigo_20260901" })).toBeNull();
    expect(screen.getByRole("link", { name: "Meio_20261016" })).toBeInTheDocument();
  });
});
