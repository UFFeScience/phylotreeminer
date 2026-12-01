import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, cleanup, fireEvent, waitFor, screen } from "@testing-library/react";
import * as d3 from "d3";
import PhylogeneticTreeViewer from "../components/analysis/PhylogeneticTreeViewer";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("PhylogeneticTreeViewer — limpeza do zoom D3 (M4.21)", () => {
  it("remove o listener de zoom do <svg> ao desmontar", () => {
    const onSpy = vi.spyOn(d3.selection.prototype, "on");

    const { unmount } = render(
      <PhylogeneticTreeViewer data="(A:0.1,B:0.1,C:0.1);" projectName={null} />,
    );

    unmount();

    // O cleanup do efeito de render precisa desanexar o listener de zoom do
    // <svg> — sem isto ele sobrevive entre renders (M4.21).
    const chamouLimpezaDoZoom = onSpy.mock.calls.some(
      (args) => args[0] === ".zoom" && args[1] === null,
    );
    expect(chamouLimpezaDoZoom).toBe(true);
  });

  it("desanexa o listener antigo antes de recriar o zoom numa mudança de layout", () => {
    const onSpy = vi.spyOn(d3.selection.prototype, "on");

    const { rerender } = render(
      <PhylogeneticTreeViewer data="(A:0.1,B:0.1,C:0.1);" projectName={null} />,
    );
    onSpy.mockClear();

    // Muda uma dependência do efeito de render (colorBy não é prop; usa-se
    // uma nova prop `data` equivalente para forçar o efeito a rodar de novo).
    rerender(
      <PhylogeneticTreeViewer data="(A:0.1,B:0.1,D:0.1);" projectName={null} />,
    );

    const chamouLimpezaDoZoom = onSpy.mock.calls.some(
      (args) => args[0] === ".zoom" && args[1] === null,
    );
    expect(chamouLimpezaDoZoom).toBe(true);
  });

  it("o clique num nó não devolve o pan/zoom do usuário ao enquadramento inicial (A-03, P0-4)", async () => {
    const { container } = render(
      <PhylogeneticTreeViewer
        data="((A:0.1,B:0.1):0.1,(C:0.1,D:0.1):0.1);"
        projectName={null}
      />,
    );
    const svg = container.querySelector("svg:not([data-icon])");
    await waitFor(() => expect(svg.querySelectorAll(".node").length).toBeGreaterThan(0));

    // O usuário dá zoom com a roda do mouse: o <g> ganha um transform novo.
    fireEvent.wheel(svg, { deltaY: -500, clientX: 100, clientY: 100 });
    const aposZoom = svg.querySelector("g").getAttribute("transform");
    expect(aposZoom).toMatch(/scale\(/);

    // Clicar num terminal seleciona o nó e refaz o desenho inteiro.
    const folha = Array.from(svg.querySelectorAll(".node")).find(
      (n) => n.textContent === "A",
    );
    fireEvent.click(folha);
    await waitFor(() => expect(container.textContent).toContain("Node: A"));

    // Antes da correção o <g> voltava a `translate(50, 50)`.
    expect(svg.querySelector("g").getAttribute("transform")).toBe(aposZoom);
  });

  it("nós internos menores que as folhas, rótulo com halo e suporte inteiro (A-01, P0-4)", async () => {
    const { container } = render(
      <PhylogeneticTreeViewer
        data="((A:0.1,B:0.1)100.00:0.1,(C:0.1,D:0.1)87.5:0.1)95.00;"
        projectName={null}
      />,
    );
    const svg = container.querySelector("svg:not([data-icon])");
    await waitFor(() => expect(svg.querySelectorAll(".node").length).toBeGreaterThan(0));

    const raio = (no) => Number(no.querySelector("circle").getAttribute("r"));
    const nos = Array.from(svg.querySelectorAll(".node"));
    const folha = nos.find((n) => n.textContent === "A");
    const interno = nos.find((n) => n.textContent === "100");
    expect(raio(interno)).toBeLessThan(raio(folha));
    expect(raio(interno)).toBeLessThanOrEqual(4);

    const textos = nos.map((n) => n.textContent);
    expect(textos).toContain("100");
    expect(textos).toContain("87.5"); // sem arredondar: ver rotuloDeSuporte
    expect(textos).toContain("95");
    expect(textos).not.toContain("100.00");

    const rotulo = folha.querySelector("text");
    expect(rotulo.getAttribute("paint-order")).toBe("stroke");
    expect(rotulo.getAttribute("stroke")).toBe("#ffffff");
    expect(rotulo.getAttribute("stroke-width")).toBe("3");
  });
});


// P1-3 (A-03, A-05, A-06, F-5): dois efeitos, controles visíveis, exportação.
const NEWICK = "((A:0.1,B:0.1)100.00:0.1,(C:0.1,D:0.1)87.5:0.1)95.00;";

const noDe = (svg, texto) =>
  Array.from(svg.querySelectorAll(".node")).find((n) => n.textContent === texto);

describe("PhylogeneticTreeViewer — estrutura × estilo em dois efeitos (F-5, P1-3)", () => {
  const descritores = {};
  beforeEach(() => {
    // jsdom não mede nada: dá um tamanho ao <svg> e ao contêiner, para o Fit existir.
    for (const prop of ["clientWidth", "clientHeight"]) {
      descritores[prop] = Object.getOwnPropertyDescriptor(Element.prototype, prop);
      Object.defineProperty(Element.prototype, prop, {
        configurable: true,
        get() {
          return prop === "clientWidth" ? 900 : 600;
        },
      });
    }
  });
  afterEach(() => {
    for (const prop of ["clientWidth", "clientHeight"]) {
      if (descritores[prop]) Object.defineProperty(Element.prototype, prop, descritores[prop]);
      else delete Element.prototype[prop];
    }
  });

  const abrir = async (props = {}) => {
    const r = render(<PhylogeneticTreeViewer data={NEWICK} projectName={null} {...props} />);
    const svg = r.container.querySelector("svg:not([data-icon])");
    await waitFor(() => expect(svg.querySelectorAll(".node").length).toBeGreaterThan(0));
    return { ...r, svg };
  };

  it("clicar num nó NÃO refaz o layout: os mesmos elementos continuam no <svg>, só o estilo muda", async () => {
    const { container, svg } = await abrir();
    const antes = Array.from(svg.querySelectorAll(".node"));
    const folha = noDe(svg, "A");
    const circulo = folha.querySelector("circle");
    expect(circulo.getAttribute("fill")).toBe("#52c41a");

    fireEvent.click(folha);
    await waitFor(() => expect(container.textContent).toContain("Node: A"));

    // Antes (um efeito só), `svg.selectAll("*").remove()` a cada clique: nenhum
    // dos nós antigos continuava no documento.
    const depois = Array.from(svg.querySelectorAll(".node"));
    expect(depois).toHaveLength(antes.length);
    depois.forEach((n, i) => expect(n).toBe(antes[i]));
    expect(folha.isConnected).toBe(true);
    expect(circulo.isConnected).toBe(true);

    // ...e o estilo da seleção foi aplicado nesses mesmos elementos.
    expect(circulo.getAttribute("fill")).toBe("#ff4d4f");
    expect(Number(circulo.getAttribute("r"))).toBe(6);

    // Clicar de novo desfaz a seleção, ainda sem refazer o desenho.
    fireEvent.click(folha);
    await waitFor(() => expect(circulo.getAttribute("fill")).toBe("#52c41a"));
    expect(folha.isConnected).toBe(true);
  });

  it("passar o mouse realça o caminho até a raiz só mudando atributos, e o mouseout desfaz", async () => {
    const { svg } = await abrir();
    const folha = noDe(svg, "A");
    const circulo = folha.querySelector("circle");

    fireEvent.mouseOver(folha);
    expect(circulo.getAttribute("fill")).toBe("#1890ff");
    expect(Number(circulo.getAttribute("r"))).toBe(5);
    expect(folha.isConnected).toBe(true);
    // O ramo que chega à folha engrossa; os outros não.
    const larguras = Array.from(svg.querySelectorAll(".link")).map((l) => l.style.strokeWidth);
    expect(larguras).toContain("2.5");
    expect(larguras).toContain("1.5");

    fireEvent.mouseOut(folha);
    expect(circulo.getAttribute("fill")).toBe("#52c41a");
    expect(Array.from(svg.querySelectorAll(".link")).every((l) => l.style.strokeWidth === "1.5")).toBe(true);
  });

  it("clicar num nó interno recolhe os rótulos dos filhos sem refazer o desenho", async () => {
    const { container, svg } = await abrir();
    const interno = noDe(svg, "100");
    const rotuloDeA = noDe(svg, "A").querySelector("text");
    expect(rotuloDeA.style.display).toBe("block");

    fireEvent.click(interno);
    await waitFor(() => expect(rotuloDeA.style.display).toBe("none"));
    expect(container.textContent).toContain("Node: 100.00");
    expect(rotuloDeA.isConnected).toBe(true);
  });

  it("o botão Fit devolve o enquadramento depois de um zoom", async () => {
    const { svg } = await abrir();
    const g = () => svg.querySelector("g");
    const inicial = g().getAttribute("transform");
    expect(inicial).toMatch(/translate\(/);

    fireEvent.wheel(svg, { deltaY: -500, clientX: 100, clientY: 100 });
    const aposZoom = g().getAttribute("transform");
    expect(aposZoom).not.toBe(inicial);

    fireEvent.click(screen.getByRole("button", { name: /Fit/ }));
    expect(g().getAttribute("transform")).toBe(inicial);
  });

  it("Fit, SVG e PNG ficam visíveis sem abrir o Settings; os botões que não existiam saíram", async () => {
    await abrir();
    for (const nome of [/Fit/, /^SVG$|download SVG|SVG/, /PNG/]) {
      expect(screen.getByRole("button", { name: nome })).toBeInTheDocument();
    }
    // Settings continua fechado: o cartão "Options" não está na tela.
    expect(screen.queryByText("Layout Type:")).not.toBeInTheDocument();

    const textos = Array.from(document.querySelectorAll("button")).map((b) => b.textContent);
    for (const morto of ["Timeline Event", "Geo Map", "Download JPG"]) {
      expect(textos.some((t) => t.includes(morto)), morto).toBe(false);
    }
    expect(document.querySelectorAll("button[disabled]")).toHaveLength(0);
  });

  it("o botão SVG baixa <projeto>_<árvore>.svg com viewBox, fonte e fundo", async () => {
    const original = Object.getOwnPropertyDescriptor(SVGElement.prototype, "getBBox");
    SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 500, height: 300 });
    const baixados = [];
    URL.createObjectURL = vi.fn((blob) => {
      baixados.push({ blob });
      return "blob:arvore";
    });
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function clicar() {
      baixados[baixados.length - 1].nome = this.download;
    });

    try {
      await abrir({ projectName: "Variola_X", treeName: "tree_mafft_iqtree.nexus" });
      fireEvent.click(screen.getByRole("button", { name: /SVG/ }));
      await waitFor(() => expect(baixados).toHaveLength(1));

      expect(baixados[0].nome).toBe("Variola_X_tree_mafft_iqtree.svg");
      expect(baixados[0].blob.type).toBe("image/svg+xml");
      const texto = await new Promise((ok) => {
        const leitor = new FileReader();
        leitor.onload = () => ok(leitor.result);
        leitor.readAsText(baixados[0].blob);
      });
      expect(texto).toContain('viewBox="-20 -20 540 340"');
      expect(texto).toContain("font-family=");
      expect(texto).toContain('fill="white"');
      expect(texto).toContain(">A</text>");
    } finally {
      if (original) Object.defineProperty(SVGElement.prototype, "getBBox", original);
      else delete SVGElement.prototype.getBBox;
    }
  });
});

describe("PhylogeneticTreeViewer — o destaque do mouse é escopado à própria árvore (A-09, P1-2)", () => {
  it("passar o mouse numa árvore não mexe no nó selecionado da outra (o selectAll global mexia)", async () => {
    const { container } = render(
      <div>
        <div data-arvore="1" style={{ height: 300 }}>
          <PhylogeneticTreeViewer data={NEWICK} projectName={null} />
        </div>
        <div data-arvore="2" style={{ height: 300 }}>
          <PhylogeneticTreeViewer data="((E:0.1,F:0.1):0.1,(G:0.1,H:0.1):0.1);" projectName={null} />
        </div>
      </div>,
    );
    const [svg1, svg2] = Array.from(container.querySelectorAll("svg:not([data-icon])"));
    await waitFor(() => expect(svg2.querySelectorAll(".node").length).toBeGreaterThan(0));

    // Seleciona E na segunda árvore (vermelho, raio 6). Relê o nó a cada passo:
    // o código antigo refazia o desenho e trocava os elementos.
    const circuloDeE = () => noDe(svg2, "E").querySelector("circle");
    fireEvent.click(noDe(svg2, "E"));
    await waitFor(() => expect(circuloDeE().getAttribute("fill")).toBe("#ff4d4f"));

    // Mouse sobre A na PRIMEIRA: antes, `d3.selectAll(".node circle")` re-estilizava as
    // duas árvores com o `selectedNode` da primeira (nenhum) e apagava o vermelho de E.
    fireEvent.mouseOver(noDe(svg1, "A"));
    expect(circuloDeE().getAttribute("fill")).toBe("#ff4d4f");
    expect(Number(circuloDeE().getAttribute("r"))).toBe(6);
    // E o destaque ficou na primeira.
    expect(noDe(svg1, "A").querySelector("circle").getAttribute("fill")).toBe("#1890ff");
    // A segunda árvore não ganhou ramo grosso.
    expect(Array.from(svg2.querySelectorAll(".link")).every((l) => l.style.strokeWidth !== "2.5")).toBe(true);
  });

  it("normalizeByDefault liga o Normalize já na abertura (Normalize aparece 'primary')", async () => {
    const { container } = render(<PhylogeneticTreeViewer data={NEWICK} projectName={null} normalizeByDefault />);
    const svg = container.querySelector("svg:not([data-icon])");
    await waitFor(() => expect(svg.querySelectorAll(".node").length).toBeGreaterThan(0));
    expect(screen.getByText("Normalized")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Normalize/ }).className).toContain("ant-btn-primary");
  });
});
