import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import fs from "node:fs";

window.matchMedia =
  window.matchMedia ||
  (() => ({
    matches: false,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
  }));

// O conteúdo da análise tem testes próprios; aqui só importa que ele aparece na página.
vi.mock("../components/analysis/DeepAnalysis", () => ({
  default: ({ projectName }) => <div data-testid="deep">análise de {projectName}</div>,
}));
vi.mock("../components/analysis/PhylogeneticTreeViewer", () => ({ default: () => null }));
vi.mock("../components/analysis/MSAViewer", () => ({ default: () => null }));
vi.mock("../components/analysis/InsightsPanelAntd", () => ({ default: () => null }));
vi.mock("../components/analysis/GraphVisualization", () => ({ default: () => null }));
vi.mock("../components/CQLExecutor", () => ({ default: () => null }));
vi.mock("../services/dataServices", () => ({
  fetchNcbiInfo: vi.fn(),
  fetchProjectsWithStatus: vi.fn(async () => [
    { name: "VARV52", status: "completed" },
    { name: "emAndamento", status: "running" },
  ]),
}));

import AnalysisPage from "../pages/AnalysisPage";

const montar = (url) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[url]}>
        <AnalysisPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );

afterEach(cleanup);

describe("/analysis", () => {
  it("com ?project=X renderiza a análise na página, sem modal", async () => {
    const { container } = montar("/analysis?project=VARV52");
    expect(await screen.findByTestId("deep")).toHaveTextContent("análise de VARV52");
    expect(document.querySelector(".ant-modal")).toBeNull();
    expect(container.textContent).not.toContain("Click or drag a file");
  });

  it("sem parâmetro lista só os projetos concluídos, como ligações, e mantém o arrastar arquivo", async () => {
    montar("/analysis");
    const link = await screen.findByRole("link", { name: "VARV52" });
    expect(link.getAttribute("href")).toBe("/analysis?project=VARV52");
    expect(screen.queryByRole("link", { name: "emAndamento" })).toBeNull();
    expect(screen.getByText(/Click or drag a file/)).toBeInTheDocument();
  });
});

describe("rotas", () => {
  it("a rota de demonstração Dashboards e a página de números inventados não existem mais", () => {
    const main = fs.readFileSync("src/main.jsx", "utf8");
    expect(main).not.toMatch(/Dashboards|TestPage/);
    expect(fs.existsSync("src/pages/testPage.jsx")).toBe(false);
  });
});
