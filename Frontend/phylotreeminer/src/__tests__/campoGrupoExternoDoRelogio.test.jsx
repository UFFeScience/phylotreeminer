import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Form, Checkbox, Button } from "antd";
import CampoGrupoExternoDoRelogio from "../components/configures/CampoGrupoExternoDoRelogio";
import { montarPayloadDoPipeline } from "../components/configures/montarPayloadDoPipeline";

// O configurador busca pastas de dados e alinhadores ao montar; aqui só
// interessa a tela, então a camada HTTP devolve vazio.
vi.mock("../services/http", () => ({
  httpGet: vi.fn(() => Promise.resolve([])),
  httpPost: vi.fn(() => Promise.resolve({})),
}));

// jsdom não implementa matchMedia; componentes do antd usam isto para breakpoints.
window.matchMedia =
  window.matchMedia ||
  (() => ({
    matches: false,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
  }));

const ROTULO = "Outgroup accessions for the molecular clock";

// Mesmo par toggle + campo do configurador, num formulário mínimo, para ler os
// valores que o antd entrega ao submeter.
function Harness({ onFinish }) {
  return (
    <Form onFinish={onFinish}>
      <Form.Item
        name={["trees", "run_molecular_clock"]}
        valuePropName="checked"
        initialValue={false}
      >
        <Checkbox>Estimate divergence dates (LSD2)</Checkbox>
      </Form.Item>
      <CampoGrupoExternoDoRelogio />
      <Button htmlType="submit">Enviar</Button>
    </Form>
  );
}

afterEach(() => {
  cleanup();
});

describe("CampoGrupoExternoDoRelogio — E12.12", () => {
  it("só aparece com o toggle do relógio molecular ligado", async () => {
    render(<Harness onFinish={() => {}} />);
    expect(screen.queryByLabelText(ROTULO)).toBeNull();

    fireEvent.click(screen.getByRole("checkbox"));
    expect(await screen.findByLabelText(ROTULO)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("checkbox"));
    await waitFor(() => expect(screen.queryByLabelText(ROTULO)).toBeNull());
  });

  it("o valor digitado chega em tree_config.molecular_clock_outgroup", async () => {
    const onFinish = vi.fn();
    render(<Harness onFinish={onFinish} />);

    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.change(await screen.findByLabelText(ROTULO), {
      target: { value: "KF268948.1\nKF270886.1, KF270887.1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));

    await waitFor(() => expect(onFinish).toHaveBeenCalledTimes(1));
    const { trees } = onFinish.mock.calls[0][0];
    const payload = montarPayloadDoPipeline({ config: { trees } });
    expect(payload.tree_config.run_molecular_clock).toBe(true);
    expect(payload.tree_config.molecular_clock_outgroup).toEqual([
      "KF268948.1",
      "KF270886.1",
      "KF270887.1",
    ]);
  });

  it("vazio com o toggle ligado avisa mas não bloqueia o envio", async () => {
    const onFinish = vi.fn();
    render(<Harness onFinish={onFinish} />);

    fireEvent.click(screen.getByRole("checkbox"));
    await screen.findByLabelText(ROTULO);
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));

    await waitFor(() => expect(onFinish).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/No outgroup declared/)).toBeInTheDocument();
    const { trees } = onFinish.mock.calls[0][0];
    const payload = montarPayloadDoPipeline({ config: { trees } });
    expect(payload.tree_config.run_molecular_clock).toBe(true);
    expect(payload.tree_config).not.toHaveProperty("molecular_clock_outgroup");
  });

  it("no configurador real, o campo segue o checkbox do relógio", async () => {
    const { default: PipelineConfigurator } = await import(
      "../components/configures/pipelineConfigurator"
    );
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <PipelineConfigurator />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    // findByRole com o nome do Checkbox não o acha dentro do Form.Item (que
    // tem rótulo próprio); clicar no texto do Checkbox o alterna do mesmo jeito.
    const toggle = await screen.findByText("Estimate divergence dates (LSD2)");
    expect(screen.queryByLabelText(ROTULO)).toBeNull();
    fireEvent.click(toggle);
    expect(await screen.findByLabelText(ROTULO)).toBeInTheDocument();
  });
});
