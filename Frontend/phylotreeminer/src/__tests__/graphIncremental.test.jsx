import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, fireEvent, waitFor, cleanup, screen } from "@testing-library/react";
import { UserProvider } from "../contexts/UserContext";
import GraphVisualization from "../components/analysis/GraphVisualization";

// jsdom não implementa matchMedia; o <Row> do antd usa isto para breakpoints.
window.matchMedia =
  window.matchMedia ||
  (() => ({
    matches: false,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
  }));

// vis-network desenha em <canvas>, que o jsdom não implementa — mocka-se a
// classe inteira para poder inspecionar chamadas sem depender de canvas real.
const networkInstances = [];
vi.mock("vis-network", () => {
  return {
    Network: vi.fn().mockImplementation(function (container) {
      // Guarda o <div> ao qual a rede foi presa: é o que o Network real usa
      // para desenhar, e o que o mock antigo não deixava ver (Gr-01).
      this.container = container;
      this.destroy = vi.fn();
      this.on = vi.fn();
      this.fit = vi.fn();
      this.setOptions = vi.fn();
      networkInstances.push(this);
    }),
  };
});

class FakeDataSet {
  constructor(itens = []) {
    this._mapa = new Map(itens.map((item) => [item.id, item]));
  }
  getIds() {
    return Array.from(this._mapa.keys());
  }
  update = vi.fn((itens) => {
    itens.forEach((item) =>
      this._mapa.set(item.id, { ...this._mapa.get(item.id), ...item }),
    );
  });
  remove = vi.fn((ids) => {
    (Array.isArray(ids) ? ids : [ids]).forEach((id) => this._mapa.delete(id));
  });
}
vi.mock("vis-data", () => ({
  DataSet: vi.fn().mockImplementation((itens) => new FakeDataSet(itens)),
}));

const grafo1 = {
  nodes: [{ id: "n1", label: "Tree" }],
  edges: [],
};
const grafo2 = {
  nodes: [
    { id: "n1", label: "Tree" },
    { id: "n2", label: "Subtree" },
  ],
  edges: [{ id: "e1", from: "n1", to: "n2", label: "HAS_SUBTREE" }],
};

function mockFetchSequencial(respostasGrafo) {
  let chamadasGrafo = 0;
  globalThis.fetch = vi.fn((url) => {
    if (url.includes("/predefined-queries")) {
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ success: true, queries: {} }),
      });
    }
    if (url.includes("/status")) {
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ connected: true, uri: "", username: "" }),
      });
    }
    if (url.includes("/api/neo4j/graph")) {
      const data = respostasGrafo[chamadasGrafo];
      chamadasGrafo += 1;
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ success: true, data }),
      });
    }
    return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
  });
}

const montar = () =>
  render(
    <UserProvider>
      <GraphVisualization />
    </UserProvider>,
  );

async function rodarConsultaDeGrafo(container, texto) {
  const textarea = container.querySelector(
    'textarea[placeholder="MATCH (n) RETURN n LIMIT 25"]',
  );
  fireEvent.change(textarea, { target: { value: texto } });
  const botao = Array.from(container.querySelectorAll("button")).find((b) =>
    b.textContent.includes("View Graph"),
  );
  fireEvent.click(botao);
}

describe("GraphVisualization — vis-network atualiza DataSet em vez de recriar (M4.22)", () => {
  beforeEach(() => {
    networkInstances.length = 0;
    // `clearAllMocks` zera só as chamadas: `restoreAllMocks` apagava também a
    // implementação do mock de `Network`, o que só não aparecia enquanto este
    // arquivo tinha um único teste.
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("cria a instância de Network uma única vez e atualiza os DataSets nas mudanças seguintes", async () => {
    mockFetchSequencial([grafo1, grafo2]);
    const { Network } = await import("vis-network");

    const { container } = montar();

    await rodarConsultaDeGrafo(container, "MATCH (n:Tree) RETURN n");
    await waitFor(() => expect(Network).toHaveBeenCalledTimes(1));

    const instancia = networkInstances[0];
    const nodesDataSet = Network.mock.calls[0][1].nodes;
    const edgesDataSet = Network.mock.calls[0][1].edges;

    await rodarConsultaDeGrafo(container, "MATCH (n:Subtree) RETURN n");
    await waitFor(() => expect(nodesDataSet.update).toHaveBeenCalled());

    // A instância não foi recriada nem destruída entre as duas mudanças.
    expect(Network).toHaveBeenCalledTimes(1);
    expect(instancia.destroy).not.toHaveBeenCalled();

    // Os DataSets já existentes foram atualizados, não substituídos.
    expect(nodesDataSet.update).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ id: "n2" })]),
    );
    expect(edgesDataSet.update).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ id: "e1" })]),
    );
  });

  it("a rede viva continua presa a um <div> do documento na 2ª consulta (Gr-01, P0-2)", async () => {
    mockFetchSequencial([grafo1, grafo2]);
    const { Network } = await import("vis-network");

    const { container } = montar();

    await rodarConsultaDeGrafo(container, "MATCH (n:Tree) RETURN n");
    await waitFor(() => expect(Network).toHaveBeenCalledTimes(1));
    expect(networkInstances[0].container.isConnected).toBe(true);

    const nodesDataSet = Network.mock.calls[0][1].nodes;
    await rodarConsultaDeGrafo(container, "MATCH (n:Subtree) RETURN n");
    await waitFor(() => expect(nodesDataSet.update).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByText(/2 Nodes/)).toBeInTheDocument());

    // Toda rede que não foi destruída precisa estar presa a um contêiner que
    // ainda está no documento; antes, a 2ª consulta atualizava os DataSets de
    // uma rede presa ao <div> do cartão desmontado e a tela ficava em branco.
    const vivas = networkInstances.filter((n) => n.destroy.mock.calls.length === 0);
    expect(vivas.length).toBeGreaterThan(0);
    for (const rede of vivas) {
      expect(rede.container.isConnected).toBe(true);
    }
    // E o contêiner da rede viva é o que a tela mostra agora.
    expect(container.contains(vivas[vivas.length - 1].container)).toBe(true);
  });

  it("recria a rede quando o cartão do grafo é remontado depois de uma tabela (Gr-01)", async () => {
    let chamadasGrafo = 0;
    globalThis.fetch = vi.fn((url) => {
      if (url.includes("/predefined-queries")) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true, queries: {} }) });
      }
      if (url.includes("/status")) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ connected: true, uri: "", username: "" }) });
      }
      if (url.includes("/api/neo4j/query")) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ success: true, results: [{ n: 1 }] }),
        });
      }
      if (url.includes("/api/neo4j/graph")) {
        const data = [grafo1, grafo2][chamadasGrafo];
        chamadasGrafo += 1;
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true, data }) });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    });
    const { Network } = await import("vis-network");
    const { container } = montar();

    await rodarConsultaDeGrafo(container, "MATCH (n:Tree) RETURN n");
    await waitFor(() => expect(Network).toHaveBeenCalledTimes(1));

    // Troca para a tabela: o cartão do grafo sai da tela e a rede é destruída.
    const botaoTabela = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent.includes("View Results"),
    );
    fireEvent.click(botaoTabela);
    await waitFor(() => expect(screen.getByText("Query Results")).toBeInTheDocument());
    expect(networkInstances[0].destroy).toHaveBeenCalled();

    // Volta ao grafo: nova rede, presa ao <div> novo.
    await rodarConsultaDeGrafo(container, "MATCH (n:Subtree) RETURN n");
    await waitFor(() => expect(Network).toHaveBeenCalledTimes(2));
    expect(networkInstances[1].container.isConnected).toBe(true);
    expect(container.contains(networkInstances[1].container)).toBe(true);
  });

  it("desliga a física depois de estabilizar e a religa com dado novo (Gr-06, P0-3)", async () => {
    mockFetchSequencial([grafo1, grafo2]);
    const { Network } = await import("vis-network");
    const { container } = montar();

    await rodarConsultaDeGrafo(container, "MATCH (n:Tree) RETURN n");
    await waitFor(() => expect(Network).toHaveBeenCalledTimes(1));

    const opcoes = Network.mock.calls[0][2];
    expect(opcoes.nodes.shadow).toBe(false);
    expect(opcoes.edges.shadow).toBe(false);
    expect(opcoes.edges.font.size).toBeLessThan(12);

    const rede = networkInstances[0];
    const estabilizou = rede.on.mock.calls.find(([evento]) => evento === "stabilized");
    expect(estabilizou).toBeDefined();
    estabilizou[1]();
    expect(rede.setOptions).toHaveBeenLastCalledWith({ physics: { enabled: false } });

    const nodesDataSet = Network.mock.calls[0][1].nodes;
    await rodarConsultaDeGrafo(container, "MATCH (n:Subtree) RETURN n");
    await waitFor(() => expect(nodesDataSet.update).toHaveBeenCalled());
    expect(rede.setOptions).toHaveBeenLastCalledWith({ physics: { enabled: true } });
  });

  it("cada nó recebe cor e forma do seu rótulo, e a legenda mostra os rótulos presentes (Gr-06)", async () => {
    mockFetchSequencial([grafo2]);
    const { Network } = await import("vis-network");
    const { container } = montar();

    await rodarConsultaDeGrafo(container, "MATCH (n) RETURN n");
    await waitFor(() => expect(Network).toHaveBeenCalledTimes(1));

    const nodesDataSet = Network.mock.calls[0][1].nodes;
    const porId = Object.fromEntries(
      nodesDataSet.getIds().map((id) => [id, nodesDataSet._mapa.get(id)]),
    );
    expect(porId.n1.color.background).not.toBe(porId.n2.color.background);
    expect(porId.n1.shape).not.toBe(porId.n2.shape);

    const legenda = screen.getByLabelText("Graph legend");
    expect(legenda.textContent).toContain("Tree (1)");
    expect(legenda.textContent).toContain("Subtree (1)");
    expect(legenda.textContent).not.toContain("Qualifier");
  });

  it("um erro de rede não troca a tela por \"0 Nodes, 0 Edges\" (Gr-05)", async () => {
    globalThis.fetch = vi.fn((url) => {
      if (url.includes("/api/neo4j/graph")) return Promise.reject(new TypeError("Failed to fetch"));
      if (url.includes("/status")) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ connected: true, uri: "", username: "" }) });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true, queries: {} }) });
    });
    const { container } = montar();

    await rodarConsultaDeGrafo(container, "MATCH (n:Tree) RETURN n");
    await waitFor(() => expect(globalThis.fetch.mock.calls.some(([u]) => u.includes("/api/neo4j/graph"))).toBe(true));
    await waitFor(() => expect(screen.getByText("Run a query to view the graph or table")).toBeInTheDocument());

    expect(screen.queryByText("Graph Viewer")).not.toBeInTheDocument();
    expect(screen.queryByText(/0 Nodes/)).not.toBeInTheDocument();
  });
});
