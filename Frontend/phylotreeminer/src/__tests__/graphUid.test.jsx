import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, fireEvent, waitFor, cleanup, screen, within } from "@testing-library/react";
import { notification } from "antd";
import { UserProvider, USER_ID_STORAGE_KEY } from "../contexts/UserContext";
import GraphVisualization from "../components/analysis/GraphVisualization";

window.matchMedia =
  window.matchMedia ||
  (() => ({
    matches: false,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
  }));

// vis-network: o mock guarda o canvas que o PNG exporta.
const canvasFalso = { width: 40, height: 30, toBlob: (cb) => cb(new Blob(["png"], { type: "image/png" })) };
const redes = [];
vi.mock("vis-network", () => ({
  Network: vi.fn().mockImplementation(function (container) {
    this.container = container;
    this.destroy = vi.fn();
    this.on = vi.fn();
    this.fit = vi.fn();
    this.setOptions = vi.fn();
    this.canvas = { frame: { canvas: canvasFalso } };
    redes.push(this);
  }),
}));
class FakeDataSet {
  constructor(itens = []) {
    this._mapa = new Map(itens.map((i) => [i.id, i]));
  }
  getIds() {
    return Array.from(this._mapa.keys());
  }
  update = vi.fn((itens) => itens.forEach((i) => this._mapa.set(i.id, { ...this._mapa.get(i.id), ...i })));
  remove = vi.fn((ids) => (Array.isArray(ids) ? ids : [ids]).forEach((id) => this._mapa.delete(id)));
}
vi.mock("vis-data", () => ({ DataSet: vi.fn().mockImplementation((itens) => new FakeDataSet(itens)) }));

const UID = "11111111-2222-3333-4444-555555555555";

const grafoDe = (n) => ({
  nodes: Array.from({ length: n }, (_, i) => ({ id: `n${i}`, label: i === 0 ? "Tree" : "Subtree" })),
  edges: Array.from({ length: n - 1 }, (_, i) => ({ id: `e${i}`, from: "n0", to: `n${i + 1}`, label: "HAS_SUBTREE" })),
});

const espioes = [];
const espiar = (...args) => {
  const e = vi.spyOn(...args);
  espioes.push(e);
  return e;
};

let pedidos;
function mockFetch({ conectado = true, resultados = [], grafo = grafoDe(2), status503 = false } = {}) {
  pedidos = [];
  globalThis.fetch = vi.fn((url, opcoes) => {
    const u = String(url);
    if (u.includes("/predefined-queries")) {
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ success: true, queries: {} }) });
    }
    if (u.includes("/status")) {
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ connected: conectado, uri: "bolt://x", username: "neo4j" }) });
    }
    if (u.includes("/api/neo4j/query") || u.includes("/api/neo4j/graph")) {
      pedidos.push(JSON.parse(opcoes.body));
      if (status503) {
        return Promise.resolve({
          ok: false,
          status: 503,
          json: () => Promise.resolve({ detail: { connected: false, message: "Neo4j indisponível." } }),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve(u.includes("/graph") ? { success: true, data: grafo } : { success: true, results: resultados }),
      });
    }
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) });
  });
}

const montar = () =>
  render(
    <UserProvider>
      <GraphVisualization />
    </UserProvider>,
  );

async function rodar(container, consulta, botao) {
  const textarea = container.querySelector('textarea[placeholder="MATCH (n) RETURN n LIMIT 25"]');
  await waitFor(() => expect(textarea).toBeInTheDocument());
  fireEvent.change(textarea, { target: { value: consulta } });
  fireEvent.click(Array.from(container.querySelectorAll("button")).find((b) => b.textContent.includes(botao)));
}

describe("GraphVisualization — a consulta efetiva aparece, e o filtro por uid avisa (Gr-04, P1-5)", () => {
  beforeEach(() => {
    redes.length = 0;
    localStorage.setItem(USER_ID_STORAGE_KEY, UID);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
    // `restoreAllMocks` apagaria a implementação do mock de `Network` (ver o
    // comentário de graphIncremental.test.jsx): só os espiões são restaurados.
    espioes.splice(0).forEach((e) => e.mockRestore());
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("mostra a consulta REAL enviada, igual ao corpo do pedido, e avisa que o filtro foi acrescentado", async () => {
    mockFetch({ resultados: [{ x: 1 }] });
    const { container } = montar();
    await rodar(container, "MATCH (t:Tree) RETURN t", "View Results (Table)");

    expect(await screen.findByText("A filter for this browser was added to your query")).toBeInTheDocument();
    const enviada = pedidos[0].query;
    expect(enviada).toBe(`MATCH (t:Tree) WHERE t.uid = '${UID}' \nRETURN t`);
    // O que a tela mostra é o que foi pelo fio, não uma reconstrução.
    const bloco = screen.getByLabelText("Query sent to the database");
    expect(bloco.querySelector("pre").textContent).toBe(enviada);
    expect(within(bloco).getAllByText(UID, { exact: false }).length).toBeGreaterThanOrEqual(1);
  });

  it("resultado vazio COM o filtro explica que dado ingerido por outro navegador não casa", async () => {
    mockFetch({ resultados: [] });
    const { container } = montar();
    await rodar(container, "MATCH (t:Tree) RETURN t", "View Results (Table)");
    expect(await screen.findByText(/A filter for this browser was added to it/)).toBeInTheDocument();
  });

  it("sem filtro (Metadata não tem uid) não há aviso; a consulta enviada fica disponível, recolhida", async () => {
    mockFetch({ resultados: [] });
    const { container } = montar();
    await rodar(container, "MATCH (m:Metadata) RETURN m", "View Results (Table)");

    await screen.findByText("The query returned no results.");
    expect(screen.queryByText("A filter for this browser was added to your query")).not.toBeInTheDocument();
    expect(pedidos[0].query).toBe("MATCH (m:Metadata) RETURN m");

    fireEvent.click(screen.getByText("Query sent to the database"));
    await waitFor(() => expect(screen.getByLabelText("Query sent to the database").querySelector("pre")).not.toBeNull());
    expect(screen.getByLabelText("Query sent to the database").querySelector("pre").textContent).toBe(
      "MATCH (m:Metadata) RETURN m",
    );
  });

  it("no grafo também: o aviso vale para a vista de grafo", async () => {
    mockFetch({ grafo: grafoDe(2) });
    const { container } = montar();
    await rodar(container, "MATCH (t:Tree)-[r]->(s) RETURN t, r, s", "View Graph");
    expect(await screen.findByText("A filter for this browser was added to your query")).toBeInTheDocument();
    expect(pedidos[0].query).toContain(`t.uid = '${UID}'`);
  });

  it("com Neo4j indisponível (503) não finge que uma consulta rodou: sem bloco de consulta enviada", async () => {
    mockFetch({ status503: true });
    const { container } = montar();
    await rodar(container, "MATCH (t:Tree) RETURN t", "View Results (Table)");
    expect(await screen.findByText("Neo4j unavailable")).toBeInTheDocument();
    expect(screen.queryByLabelText("Query sent to the database")).not.toBeInTheDocument();
  });
});

describe("GraphVisualization — limite de nós, PNG, texto local (Gr-07, Gr-09, Gr-10, P1-5)", () => {
  beforeEach(() => {
    redes.length = 0;
    localStorage.setItem(USER_ID_STORAGE_KEY, UID);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
    // `restoreAllMocks` apagaria a implementação do mock de `Network` (ver o
    // comentário de graphIncremental.test.jsx): só os espiões são restaurados.
    espioes.splice(0).forEach((e) => e.mockRestore());
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("acima do limite desenha só os primeiros nós, avisa, e deixa o usuário desenhar tudo", async () => {
    vi.stubEnv("VITE_GRAPH_MAX_NODES", "3");
    mockFetch({ grafo: grafoDe(5) });
    const { Network } = await import("vis-network");
    const { container } = montar();
    await rodar(container, "MATCH (n:Tree) RETURN n", "View Graph");

    expect(await screen.findByText("Only the first 3 of 5 nodes are drawn")).toBeInTheDocument();
    expect(screen.getByText(/3 of 5 Nodes/)).toBeInTheDocument();
    await waitFor(() => expect(Network).toHaveBeenCalled());
    const nodes = Network.mock.calls.at(-1)[1].nodes;
    expect(nodes.getIds()).toEqual(["n0", "n1", "n2"]);

    fireEvent.click(screen.getByRole("button", { name: /Draw all 5 nodes/ }));
    await waitFor(() => expect(screen.queryByText(/Only the first/)).not.toBeInTheDocument());
    expect(screen.getByText(/5 Nodes/)).toBeInTheDocument();
    await waitFor(() => expect(nodes.getIds()).toHaveLength(5));
  });

  it("abaixo do limite não há aviso", async () => {
    vi.stubEnv("VITE_GRAPH_MAX_NODES", "3");
    mockFetch({ grafo: grafoDe(3) });
    const { container } = montar();
    await rodar(container, "MATCH (n:Tree) RETURN n", "View Graph");
    await screen.findByText(/3 Nodes/);
    expect(screen.queryByText(/Only the first/)).not.toBeInTheDocument();
  });

  it("o botão PNG baixa o canvas do grafo com um nome que diz o que há nele", async () => {
    mockFetch({ grafo: grafoDe(2) });
    const baixados = [];
    URL.createObjectURL = vi.fn((blob) => {
      baixados.push({ blob });
      return "blob:grafo";
    });
    URL.revokeObjectURL = vi.fn();
    espiar(HTMLAnchorElement.prototype, "click").mockImplementation(function clicar() {
      baixados[baixados.length - 1].nome = this.download;
    });
    const { container } = montar();
    await rodar(container, "MATCH (n:Tree) RETURN n", "View Graph");
    await waitFor(() => expect(redes.length).toBe(1));

    fireEvent.click(await screen.findByRole("button", { name: /PNG/ }));
    await waitFor(() => expect(baixados).toHaveLength(1));
    expect(baixados[0].nome).toBe("neo4j_graph_2nodes_1edges.png");
    expect(baixados[0].blob.type).toBe("image/png");
  });

  it("o texto não manda criar uma instância no Aura; o aviso aponta o contêiner local", async () => {
    const aviso = espiar(notification, "warning").mockImplementation(() => {});
    mockFetch({ conectado: false });
    montar();
    await waitFor(() => expect(aviso).toHaveBeenCalled());

    const { message, description } = aviso.mock.calls[0][0];
    const vistoNaTela = render(<div>{description}</div>).container.textContent;
    expect(message).toBe("Graph database not connected");
    expect(vistoNaTela).toContain("docker compose ps");
    expect(`${message} ${vistoNaTela} ${document.body.textContent}`).not.toMatch(/Aura/i);
  });

  it("o formulário de conexão (que troca o banco de todos) só aparece com o portal desconectado", async () => {
    mockFetch({ conectado: true });
    const { unmount } = montar();
    await screen.findByText("Connected");
    expect(screen.queryByRole("button", { name: "Connection settings" })).not.toBeInTheDocument();
    unmount();

    espiar(notification, "warning").mockImplementation(() => {});
    mockFetch({ conectado: false });
    montar();
    expect(await screen.findByRole("button", { name: "Connection settings" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Connection settings" }));
    expect(await screen.findByPlaceholderText("bolt://localhost:7687")).toBeInTheDocument();
    expect(document.body.innerHTML).not.toContain("databases.neo4j.io");
  });
});
