import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup, screen } from "@testing-library/react";
import MSAViewer from "../components/analysis/MSAViewer";
import { descreverPrevia } from "../components/displayData/utils/previaTruncada";

// jsdom não implementa matchMedia (antd) nem o contexto 2D do <canvas>.
window.matchMedia =
  window.matchMedia ||
  (() => ({
    matches: false,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
HTMLCanvasElement.prototype.getContext = vi.fn(() => null);

const FASTA = [">seq1 primeira", "ACGTACGT--", ">seq2 segunda", "ACGTTCGTAA", ">seq3 terceira", "ACGTACGAAA"].join("\n");

afterEach(cleanup);

describe("MSAViewer — prévia truncada (Ms-01, P0-5)", () => {
  it("com truncated:true avisa, marca a contagem e o QC como parciais", () => {
    render(
      <MSAViewer data={FASTA} truncation={{ totalBytes: 11120642, previewBytes: 8388549 }} />,
    );

    expect(screen.getByText("Partial alignment: preview only")).toBeInTheDocument();
    // Os números da prévia entram no texto, sem inventar o total de sequências.
    expect(screen.getByText(/the first 8\.39 MB of 11\.12 MB \(75%\)/)).toBeInTheDocument();
    expect(screen.getByText(/Sequences: 3 \(partial: preview only\)/)).toBeInTheDocument();
    expect(screen.getByText("Quality Report (QC Summary)")).toBeInTheDocument();
    expect(screen.getByText("partial: preview only")).toBeInTheDocument();
  });

  it("sem truncamento não mostra aviso nem rótulo de parcial", () => {
    render(<MSAViewer data={FASTA} />);

    expect(screen.queryByText("Partial alignment: preview only")).not.toBeInTheDocument();
    expect(screen.getByText("Sequences: 3")).toBeInTheDocument();
    expect(screen.queryByText("partial: preview only")).not.toBeInTheDocument();
  });

  it("não deixa o crédito invisível (texto branco) na tela", () => {
    const { container } = render(<MSAViewer data={FASTA} />);

    expect(container.textContent).not.toContain("Aissa");
    const brancos = Array.from(container.querySelectorAll("span")).filter(
      (el) => el.style.color === "white",
    );
    expect(brancos).toEqual([]);
  });

  it("está em inglês: 'Nucleotide', não 'Nucleotídeo'", () => {
    render(<MSAViewer data={FASTA} />);

    expect(screen.getByRole("button", { name: /Nucleotide/ })).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("Nucleotídeo");
  });
});

describe("descreverPrevia", () => {
  it("transforma os bytes do backend em texto", () => {
    expect(descreverPrevia({ totalBytes: 11120642, previewBytes: 8388549 })).toBe(
      "the first 8.39 MB of 11.12 MB (75%)",
    );
  });

  it("sem números devolve uma frase genérica, sem NaN", () => {
    expect(descreverPrevia(null)).toBe("only the beginning of the file");
    expect(descreverPrevia({ totalBytes: "x" })).toBe("only the beginning of the file");
    expect(descreverPrevia({ totalBytes: 0, previewBytes: 0 })).toBe("only the beginning of the file");
  });
});
