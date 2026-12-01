import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, cleanup, screen, waitFor } from "@testing-library/react";

vi.mock("../components/analysis/DeepAnalysis", () => ({
  default: ({ projectName }) => <div data-testid="deep">deep de {projectName}</div>,
}));

import ProjectExplorer from "../components/displayData/projectExplorer";

window.matchMedia =
  window.matchMedia ||
  (() => ({
    matches: false,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
  }));

const PROJETO = "Variola_X";

describe("ProjectExplorer — comandos dos cartões do detalhe do projeto (P1-1, P-03, P-04)", () => {
  beforeEach(() => {
    globalThis.fetch = vi.fn((url) =>
      Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve(
            url.includes("/browse")
              ? [{ name: "tree_a.nexus", path: `${PROJETO}/out/Trees/tree_a.nexus`, type: "file" }]
              : {},
          ),
      }),
    );
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const chamadasDeBrowse = () =>
    globalThis.fetch.mock.calls.map(([u]) => String(u)).filter((u) => u.includes("/browse"));

  it("sem comando não abre nada", async () => {
    render(<ProjectExplorer initialProjectName={PROJETO} comando={null} />);
    await waitFor(() => expect(chamadasDeBrowse().length).toBeGreaterThan(0));
    expect(screen.queryByTestId("deep")).not.toBeInTheDocument();
  });

  it("'compare' vai direto a out/Trees e liga o modo de comparação", async () => {
    render(<ProjectExplorer initialProjectName={PROJETO} comando={{ tipo: "compare", n: 1 }} />);
    await waitFor(() =>
      expect(chamadasDeBrowse().some((u) => u.includes(encodeURIComponent(`${PROJETO}/out/Trees`)))).toBe(true),
    );
    expect(await screen.findByText("Active Comparison Mode")).toBeInTheDocument();
    expect(await screen.findByText("tree_a.nexus")).toBeInTheDocument();
  });

  it("'trees' vai a out/Trees SEM ligar a comparação", async () => {
    render(<ProjectExplorer initialProjectName={PROJETO} comando={{ tipo: "trees", n: 1 }} />);
    await waitFor(() =>
      expect(chamadasDeBrowse().some((u) => u.includes(encodeURIComponent(`${PROJETO}/out/Trees`)))).toBe(true),
    );
    expect(screen.queryByText("Active Comparison Mode")).not.toBeInTheDocument();
  });

  it("'deep' abre o Deep Analysis do projeto, de qualquer pasta", async () => {
    render(<ProjectExplorer initialProjectName={PROJETO} comando={{ tipo: "deep", n: 1 }} />);
    expect(await screen.findByTestId("deep")).toHaveTextContent(`deep de ${PROJETO}`);
  });

  it("o botão do explorador diz sempre 'Deep Analysis' (nunca 'Hide Analysis') e não muda de estado ao renderizar", async () => {
    const erros = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<ProjectExplorer initialProjectName={PROJETO} comando={{ tipo: "trees", n: 1 }} />);
    expect(await screen.findByRole("button", { name: /Deep Analysis/ })).toBeInTheDocument();
    await screen.findByText("tree_a.nexus");
    expect(screen.queryByText("Hide Analysis")).not.toBeInTheDocument();
    // P-04: `setShowAnalysis` dentro de `renderItem` fazia o React avisar
    // "Cannot update a component while rendering a different component".
    const avisos = erros.mock.calls.map((c) => String(c[0]));
    expect(avisos.some((m) => m.includes("Cannot update a component"))).toBe(false);
  });
});
