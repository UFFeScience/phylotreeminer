import { describe, it, expect } from "vitest";
import {
  FONTE_DA_EXPORTACAO,
  dimensoesDoPng,
  montarSvgExportavel,
  nomeDoArquivoDaArvore,
} from "../components/analysis/Tree/exportarArvore";

describe("nomeDoArquivoDaArvore — <projeto>_<árvore> (A-06, P1-3)", () => {
  it("junta projeto e árvore, sem a extensão do arquivo de árvore", () => {
    expect(
      nomeDoArquivoDaArvore("Variola_VARV52_reexec_20261016", "tree_dataset_final_mafft_iqtree.nexus", "svg"),
    ).toBe("Variola_VARV52_reexec_20261016_tree_dataset_final_mafft_iqtree.svg");
    expect(nomeDoArquivoDaArvore("Zika_21", "arvore.nwk", "png")).toBe("Zika_21_arvore.png");
  });

  it("só tem caracteres seguros para nome de arquivo", () => {
    const nome = nomeDoArquivoDaArvore("Projeto com espaço/ação", "../árvore (1).tree", "svg");
    expect(nome).toMatch(/^[A-Za-z0-9._-]+\.svg$/);
    expect(nome).not.toContain("/");
    expect(nome).not.toContain("..");
  });

  it("sem projeto usa só a árvore; sem nenhum dos dois, um nome genérico (nunca 'undefined')", () => {
    expect(nomeDoArquivoDaArvore(null, "a.nexus", "svg")).toBe("a.svg");
    expect(nomeDoArquivoDaArvore(null, null, "svg")).toBe("phylogenetic_tree.svg");
    expect(nomeDoArquivoDaArvore(undefined, undefined, "png")).not.toContain("undefined");
  });
});

describe("montarSvgExportavel — viewBox, fonte e fundo (A-06, P1-3)", () => {
  const NS = "http://www.w3.org/2000/svg";
  const criarSvg = () => {
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("style", "height:100%;width:100%;cursor:pointer");
    const g = document.createElementNS(NS, "g");
    g.setAttribute("transform", "translate(-200,-60) scale(2)");
    const t = document.createElementNS(NS, "text");
    t.textContent = "NC_001611.1";
    g.appendChild(t);
    svg.appendChild(g);
    return svg;
  };

  it("grava viewBox/width/height da extensão real do desenho, com margem", () => {
    const { texto, largura, altura } = montarSvgExportavel(criarSvg(), { x: 10, y: 20, width: 500, height: 300 });
    expect(largura).toBe(540);
    expect(altura).toBe(340);
    expect(texto).toContain('viewBox="-10 0 540 340"');
    expect(texto).toContain('width="540"');
    expect(texto).toContain('height="340"');
  });

  it("declara a família da fonte no arquivo (sem isso o texto sai em serifa fora do portal)", () => {
    const { texto } = montarSvgExportavel(criarSvg(), { x: 0, y: 0, width: 10, height: 10 });
    expect(texto).toContain(`font-family="${FONTE_DA_EXPORTACAO.replace(/"/g, "&quot;")}"`);
    expect(FONTE_DA_EXPORTACAO).toMatch(/sans-serif$/);
    // Fonte escolhida pelo chamador.
    const { texto: outro } = montarSvgExportavel(criarSvg(), { x: 0, y: 0, width: 10, height: 10 }, { fonte: "Arial" });
    expect(outro).toContain('font-family="Arial"');
  });

  it("remove o pan/zoom da tela e o estilo de 100% da cópia, e põe fundo branco", () => {
    const original = criarSvg();
    const { texto } = montarSvgExportavel(original, { x: 0, y: 0, width: 10, height: 10 });
    const documento = new DOMParser().parseFromString(texto, "image/svg+xml");
    const raiz = documento.documentElement;
    expect(raiz.hasAttribute("style")).toBe(false);
    expect(raiz.querySelector("g").hasAttribute("transform")).toBe(false);
    expect(raiz.firstElementChild.tagName).toBe("rect");
    expect(raiz.firstElementChild.getAttribute("fill")).toBe("white");
    // O XMLSerializer declara o namespace sozinho: um xmlns escrito à mão duplicaria o atributo.
    expect(raiz.namespaceURI).toBe(NS);
    // O <svg> ao vivo não é tocado.
    expect(original.getAttribute("style")).toContain("100%");
    expect(original.querySelector("g").getAttribute("transform")).toContain("scale(2)");
  });

  it("sem tamanho medido não inventa viewBox", () => {
    const { texto, largura, altura } = montarSvgExportavel(criarSvg(), null);
    expect(largura).toBeNull();
    expect(altura).toBeNull();
    expect(texto).not.toContain("viewBox");
  });
});

describe("dimensoesDoPng", () => {
  it("dobra a resolução quando cabe", () => {
    expect(dimensoesDoPng(1000, 800)).toEqual({ escala: 2, largura: 2000, altura: 1600 });
  });
  it("limita o lado maior (o canvas do navegador falha em silêncio acima disso)", () => {
    const d = dimensoesDoPng(6000, 3000);
    expect(d.largura).toBeLessThanOrEqual(8192);
    expect(d.altura).toBeLessThanOrEqual(8192);
    expect(Math.max(d.largura, d.altura)).toBe(8192);
  });
  it("mantém a proporção e nunca devolve 0", () => {
    const d = dimensoesDoPng(1, 20000);
    expect(d.altura).toBe(8192);
    expect(d.largura).toBeGreaterThanOrEqual(1);
  });
});
