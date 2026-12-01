import { describe, it, expect, vi, afterEach } from "vitest";
import { render, fireEvent, waitFor, cleanup, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import PipelineConfigurator from "../components/configures/pipelineConfigurator";

// jsdom não implementa matchMedia; o <Row>/<Col> do antd usa para breakpoints.
window.matchMedia =
  window.matchMedia ||
  (() => ({
    matches: false,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
  }));

function mockFetch() {
  globalThis.fetch = vi.fn((url) => {
    if (url.includes("/dataFolders")) {
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve([{ name: "Dataset_A" }]),
      });
    }
    return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
  });
}

const montar = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <PipelineConfigurator />
      </MemoryRouter>
    </QueryClientProvider>,
  );

const campo = (container, rotulo) =>
  Array.from(container.querySelectorAll(".ant-form-item")).find((el) =>
    el.querySelector("label")?.textContent.includes(rotulo),
  );

const chipsDeIgnorar = (container) =>
  Array.from(
    campo(container, "Ignore Methods").querySelectorAll(".ant-select-selection-item-content"),
  ).map((el) => el.textContent);

function escolherNoSelect(item, textoDaOpcao) {
  fireEvent.mouseDown(item.querySelector(".ant-select-selector"));
  const opcao = Array.from(document.querySelectorAll(".ant-select-item-option")).find(
    (el) => el.textContent.trim() === textoDaOpcao,
  );
  expect(opcao, `opção "${textoDaOpcao}"`).toBeTruthy();
  fireEvent.click(opcao);
}

async function irParaARevisao(container, { ignorar = [] } = {}) {
  fireEvent.change(container.querySelector("#pipeline_config_project_name"), {
    target: { value: "Projeto de teste" },
  });
  for (const metodo of ignorar) {
    escolherNoSelect(campo(container, "Ignore Methods"), metodo);
  }
  fireEvent.click(screen.getByRole("button", { name: /Next/ }));
  await waitFor(() => expect(screen.getByText("Sequence Data Source")).toBeInTheDocument());

  escolherNoSelect(container.querySelector(".ant-card-body"), "Dataset_A");
  fireEvent.click(screen.getByRole("button", { name: /Next/ }));
  await waitFor(() => expect(screen.getByText("Review Final Settings")).toBeInTheDocument());
}

// A linha "ignore_mode" da revisão (o rótulo é a chave crua; C-04): o valor ao lado dela.
function valorDaRevisao(container, rotulo) {
  const celula = Array.from(container.querySelectorAll(".ant-descriptions-item-label")).find(
    (el) => el.textContent.trim() === rotulo,
  );
  expect(celula, `linha "${rotulo}" da revisão`).toBeTruthy();
  return celula.parentElement.querySelector(".ant-descriptions-item-content").textContent;
}

describe("PipelineConfigurator — o que a tela mostra é o que será enviado (C-01, C-02)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("Ignore Methods começa com MrBayes e parsimônia e a revisão mostra isso", async () => {
    mockFetch();
    const { container } = montar();

    // O padrão é o da análise de referência; vem do initialValue do Form.Item
    // (o que o payload lê), não de um defaultValue só visual (C-01).
    expect(chipsDeIgnorar(container)).toEqual(["MrBayes", "Parsimony"]);

    await irParaARevisao(container);

    const revisao = valorDaRevisao(container, "ignore_mode");
    expect(revisao).toContain("mrbayes");
    expect(revisao).toContain("parsimony");
  });

  it("os chips escolhidos no passo 1 são exatamente os de ignore_mode na revisão", async () => {
    mockFetch();
    const { container } = montar();

    escolherNoSelect(campo(container, "Ignore Methods"), "IQ-TREE");
    escolherNoSelect(campo(container, "Ignore Methods"), "RAxML");
    expect(chipsDeIgnorar(container)).toEqual(["MrBayes", "Parsimony", "IQ-TREE", "RAxML"]);

    await irParaARevisao(container, { ignorar: [] });

    const revisao = valorDaRevisao(container, "ignore_mode");
    expect(revisao).toContain("iqtree");
    expect(revisao).toContain("raxml");
    expect(revisao).toContain("parsimony");
    expect(revisao).toContain("mrbayes");
  });

  it("clicar em \"Save FPMAX Results\" não lança erro", async () => {
    mockFetch();
    const { container } = montar();
    const erros = [];
    const registrar = (e) => erros.push(e.message);
    window.addEventListener("error", registrar);
    // jsdom também reporta exceções de handlers pelo console.
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    const caixa = within(campo(container, "Frequent Subtree Mining")).getByRole("checkbox");
    fireEvent.click(caixa);
    fireEvent.click(caixa);

    window.removeEventListener("error", registrar);
    const relatouTypeError = consoleError.mock.calls.some((args) =>
      args.some((a) => String(a?.message ?? a).includes("apply")),
    );
    expect(erros).toEqual([]);
    expect(relatouTypeError).toBe(false);
  });
});
