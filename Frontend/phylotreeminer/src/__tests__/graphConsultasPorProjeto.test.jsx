import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, fireEvent, waitFor, cleanup, screen } from "@testing-library/react";
import { UserProvider, USER_ID_STORAGE_KEY } from "../contexts/UserContext";
import GraphVisualization from "../components/analysis/GraphVisualization";

window.matchMedia =
  window.matchMedia ||
  (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));

vi.mock("vis-network", () => ({
  Network: vi.fn().mockImplementation(function () {
    this.destroy = vi.fn();
    this.on = vi.fn();
    this.fit = vi.fn();
    this.setOptions = vi.fn();
  }),
}));
vi.mock("vis-data", () => ({
  DataSet: vi.fn().mockImplementation(() => ({ getIds: () => [], update: vi.fn(), remove: vi.fn() })),
}));

const UID = "11111111-2222-3333-4444-555555555555";
const CATALOGO = {
  projects_in_graph: { name: "Projects in the graph", description: "d", type: "query", query: "MATCH (t:Tree) RETURN t.project AS project, count(t) AS trees", parametros: {}, query_projeto: null },
  frequence_geograph: {
    name: "Frequency by location",
    description: "d",
    type: "query",
    query: "MATCH (m:Metadata) RETURN m",
    parametros: { project: "nome do projeto" },
    query_projeto: "MATCH (t:Tree {project: $project}) RETURN t.name AS n",
  },
};

let pedidos;
function mockFetch() {
  pedidos = [];
  globalThis.fetch = vi.fn((url, opcoes) => {
    const u = String(url);
    const ok = (corpo) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(corpo) });
    if (u.includes("/predefined-queries")) return ok({ success: true, queries: CATALOGO });
    if (u.includes("/status")) return ok({ connected: true, uri: "bolt://x", username: "neo4j" });
    if (u.includes("/api/neo4j/query")) {
      const corpo = JSON.parse(opcoes.body);
      pedidos.push(corpo);
      if (corpo.query.includes("t.project AS project")) {
        return ok({ success: true, results: [{ project: "Zika_21seq_validacao", trees: 14 }] });
      }
      return ok({ success: true, results: [] });
    }
    return ok({});
  });
}

const montar = () =>
  render(
    <UserProvider>
      <GraphVisualization />
    </UserProvider>,
  );

describe("GraphVisualization — consultas prontas filtram por projeto", () => {
  beforeEach(() => localStorage.setItem(USER_ID_STORAGE_KEY, UID));
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("sem projeto escolhido, a consulta pronta fica desabilitada e não envia nada", async () => {
    mockFetch();
    montar();
    const cartao = (await screen.findByText("Frequency by location")).closest('[role="button"]');
    expect(cartao).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText("Choose a project first")).toBeInTheDocument();
    const antes = pedidos.length;
    fireEvent.click(cartao);
    expect(pedidos.length).toBe(antes);
  });

  it("o seletor vem da consulta de projetos; com projeto, a chamada leva parameters.project", async () => {
    mockFetch();
    montar();
    const seletor = await screen.findByLabelText("Project");
    fireEvent.mouseDown(seletor);
    const opcao = await screen.findByText(/Zika_21seq_validacao \(14 trees\)/);
    fireEvent.click(opcao);
    await waitFor(() =>
      expect(screen.getByText("Frequency by location").closest('[role="button"]')).toHaveAttribute("aria-disabled", "false"),
    );
    const cartao = screen.getByText("Frequency by location").closest('[role="button"]');
    expect(cartao).toHaveAttribute("aria-disabled", "false");
    fireEvent.click(cartao);
    await waitFor(() => expect(pedidos.some((p) => p.parameters)).toBe(true));
    const enviado = pedidos.find((p) => p.parameters);
    expect(enviado.parameters).toEqual({ project: "Zika_21seq_validacao" });
    expect(enviado.query).toContain("$project");
    expect(enviado.query).not.toContain("Zika_21seq_validacao");
    expect(await screen.findByText(/Parameters:/)).toBeInTheDocument();
  });

  it("D3: a lista de projetos e a consulta por projeto vão SEM filtro de uid; a caixa livre continua filtrada", async () => {
    mockFetch();
    montar();
    const seletor = await screen.findByLabelText("Project");
    fireEvent.mouseDown(seletor);
    fireEvent.click(await screen.findByText(/Zika_21seq_validacao \(14 trees\)/));
    const lista = pedidos.find((p) => p.query.includes("t.project AS project"));
    expect(lista.query).not.toContain(UID);
    fireEvent.click(screen.getByText("Frequency by location").closest('[role="button"]'));
    await waitFor(() => expect(pedidos.some((p) => p.parameters)).toBe(true));
    expect(pedidos.find((p) => p.parameters).query).not.toContain(UID);
    expect(pedidos.find((p) => p.parameters).query).not.toContain("uid");
  });
});
