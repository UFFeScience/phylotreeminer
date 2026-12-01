import { useCallback, useEffect, useRef, useState } from "react";
import * as d3 from "d3";
import {
  FOLHAS_ARVORE_GRANDE,
  RAIO_FOLHA,
  RAIO_NO_CAMINHO,
  RAIO_NO_INTERNO,
  RAIO_NO_SELECIONADO,
  alturaDoLayout,
  calcularAjusteDeVisao,
  larguraEstimadaDoRotulo,
  limitesDoLayout,
  rotuloDeSuporte,
} from "./treeLayout";

/**
 * Altura do `<svg>` que o usuário de fato enxerga: a do elemento, limitada pelo
 * fim do ancestral que rola e pela janela. No modal de análise o contêiner é
 * rolável e o aviso "Interactive Features" empurra o `<svg>` para baixo, então
 * `clientHeight` (675 px) passa do que cabe na tela e o Fit deixaria a base da
 * árvore escondida.
 */
function alturaVisivelDoSvg(svgEl) {
  const topo = svgEl.getBoundingClientRect().top;
  let limite = window.innerHeight;
  for (let el = svgEl.parentElement; el; el = el.parentElement) {
    const { overflowY } = window.getComputedStyle(el);
    if (overflowY === "auto" || overflowY === "scroll" || overflowY === "hidden") {
      limite = Math.min(limite, el.getBoundingClientRect().bottom);
      break;
    }
  }
  return Math.max(0, Math.min(svgEl.clientHeight, limite - topo - 8));
}

/** Faixa (px) no topo do <svg> ocupada pela barra de botões flutuante. */
const FAIXA_DA_BARRA_DE_BOTOES = 48;

/** Cor de um valor de metadado: determinística (só depende do valor). */
const coresPorValor = new Map();
function corDoValor(value) {
  if (!value) return "#ccc";
  if (coresPorValor.has(value)) return coresPorValor.get(value);

  const totalColors = 20;
  const hueStep = 360 / totalColors;

  let hash = 0;
  const str = String(value);
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }
  const hueIndex = Math.abs(hash) % totalColors;

  const hue = hueIndex * hueStep;
  const sat = 60 + (hash % 20); // 60–80% saturação
  const light = 45 + (hash % 15); // 45–60% lightness
  const color = `hsl(${hue}, ${sat}%, ${light}%)`;

  coresPorValor.set(value, color);
  return color;
}

/**
 * Hook que possui os efeitos imperativos de desenho D3 de
 * `PhylogeneticTreeViewer` (F-10/Arq-C, M5).
 *
 * **Dois efeitos (F-5, A-03, P1-3):**
 *
 * 1. **Estrutura** (dados filtrados, tipo de layout, normalização): monta o
 *    `<svg>` inteiro — hierarquia, layout, ramos, nós, rótulos, zoom. É o
 *    único que refaz o layout.
 * 2. **Estilo/seleção** (cor, seleção, nós recolhidos, metadado): só atualiza
 *    atributos dos elementos que já existem. Clicar num nó, passar o mouse
 *    sobre ele ou trocar a cor NÃO refaz o layout nem mexe no pan/zoom.
 *
 * O pan/zoom do usuário sobrevive a um novo desenho da estrutura (filtros,
 * por exemplo) enquanto o layout e a normalização não mudam (A-03); só uma
 * dessas duas mudanças, ou o botão *Fit*, refaz o enquadramento.
 *
 * Os handlers do D3 vivem tanto quanto a estrutura, então leem o estado mais
 * recente por `estadoRef` em vez de fechar sobre o render em que nasceram. O
 * mouse sobre um nó é estado imperativo (`hoverRef`), não de React: não
 * re-renderiza o componente a cada movimento. Todas as seleções são
 * escopadas ao `<g>` desta árvore (antes, `d3.selectAll(".link")` era global
 * e, com duas árvores na mesma página, o mouse numa destacava ramos na outra;
 * A-09).
 *
 * Preserva o que a M4.21 corrigiu: o cleanup do efeito de estrutura desanexa
 * o listener de zoom (`svg.on(".zoom", null)`) antes de cada novo desenho e ao
 * desmontar (ver `src/__tests__/zoomCleanup.test.jsx`).
 *
 * @param {object} params
 * @param {import('react').RefObject<SVGSVGElement>} params.svgRef
 * @param {import('react').RefObject<HTMLElement>} params.containerRef - elemento cujo `clientWidth/clientHeight` dimensiona o layout (o container inteiro, não só o `<svg>` — o painel de detalhes lateral também disputa essa largura).
 * @param {object|null} params.filteredTreeData
 * @param {'linear'|'radial'} params.layoutType
 * @param {string|null} params.colorBy
 * @param {Set<string>} params.collapsedNodes
 * @param {string|null} params.selectedNode
 * @param {Map<string,object>} params.localIndex
 * @param {(nodeName: string) => object|null} params.getLocalMetadata
 * @param {boolean} params.normalizarDistancias
 * @param {(node: import('d3-hierarchy').HierarchyNode) => void} params.onNodeClick
 * @param {(temComprimentoRamo: boolean) => void} params.onBranchLengthInfoChange
 * @returns {{isRendering: boolean, ajustarAVista: () => boolean}}
 */
export function useTreeCanvasRenderer({
  svgRef,
  containerRef,
  filteredTreeData,
  layoutType,
  colorBy,
  collapsedNodes,
  selectedNode,
  localIndex,
  getLocalMetadata,
  normalizarDistancias,
  onNodeClick,
  onBranchLengthInfoChange,
}) {
  const [isRendering, setIsRendering] = useState(false);
  // Último pan/zoom do usuário e o layout para o qual ele vale (A-03).
  const zoomAtualRef = useRef({ transform: null, layoutType: null, normalizar: null });
  // O estado mais recente, para os handlers do D3 (que nascem no efeito de
  // estrutura e vivem até o próximo desenho).
  const estadoRef = useRef({});
  estadoRef.current = {
    colorBy,
    collapsedNodes,
    selectedNode,
    localIndex,
    getLocalMetadata,
    onNodeClick,
    onBranchLengthInfoChange,
  };
  const hoverRef = useRef(null);
  const desenhoRef = useRef(null);

  useEffect(() => {
    if (!filteredTreeData || !svgRef.current) {
      setIsRendering(false);
      return undefined;
    }
    desenhoRef.current = construirEstrutura();

    // Capturado aqui (não lido de `svgRef.current` dentro do cleanup): o
    // ref pode já apontar para outro nó quando o cleanup rodar.
    const svgAtual = svgRef.current;
    return () => {
      // `svg.selectAll("*").remove()` no próximo desenho limpa os filhos, mas
      // o listener de zoom fica anexado ao próprio <svg>, que sobrevive entre
      // desenhos — sem isto, cada execução deste efeito empilha mais um
      // listener no mesmo elemento (M4.21).
      if (svgAtual) {
        d3.select(svgAtual).on(".zoom", null);
      }
      desenhoRef.current?.desconectar?.();
      desenhoRef.current = null;
      hoverRef.current = null;
      setIsRendering(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredTreeData, layoutType, normalizarDistancias]);

  useEffect(() => {
    desenhoRef.current?.aplicarEstilo();
  }, [colorBy, collapsedNodes, selectedNode, localIndex]);

  /** Enquadra a árvore inteira na vista (botão *Fit*). */
  const ajustarAVista = useCallback(() => desenhoRef.current?.ajustar() ?? false, []);

  function construirEstrutura() {
    setIsRendering(true);
    const svg = d3.select(svgRef.current);
    svg.selectAll("*").remove();

    if (!filteredTreeData.children || filteredTreeData.children.length === 0) {
      setIsRendering(false);
      return null;
    }

    const { clientWidth, clientHeight } = containerRef.current;
    const margin = { top: 50, right: 300, bottom: 50, left: 50 };
    const width = clientWidth - margin.left - margin.right;
    const alturaDisponivel = clientHeight - margin.top - margin.bottom;
    const radius = Math.min(width, alturaDisponivel) / 2;

    const root = d3.hierarchy(filteredTreeData);
    const nFolhas = root.leaves().length;
    // A altura do layout cresce com o número de folhas (>= 16 px cada), de
    // forma contínua. Antes era `nodeCount > 100 ? 6x : 1x`: um degrau que
    // deixava 51 táxons (100 nós) em 11,8 px por folha, com rótulos
    // sobrepostos, e que também aparecia no SVG exportado (A-01, A-02). O
    // layout radial não usa a altura: seu raio já saía só do contêiner.
    const height = alturaDoLayout(alturaDisponivel, nFolhas);
    // O limiar só troca detalhe por desempenho; não decide o tamanho.
    const isLargeTree = nFolhas > FOLHAS_ARVORE_GRANDE;
    const strokeWidth = isLargeTree ? 1 : 1.5;
    const raioDaFolha = isLargeTree ? RAIO_FOLHA - 1 : RAIO_FOLHA;
    const raioDoNoInterno = isLargeTree ? RAIO_NO_INTERNO - 1 : RAIO_NO_INTERNO;

    const g = svg.append("g");

    let layout;
    if (layoutType === "radial") {
      g.attr(
        "transform",
        `translate(${width / 2 + margin.left}, ${alturaDisponivel / 2 + margin.top})`
      );
      layout = d3.cluster().size([2 * Math.PI, radius]);
    } else {
      g.attr("transform", `translate(${margin.left}, ${margin.top})`);
      layout = d3.tree().size([height, width]);
    }

    // `layout(root)` decide a ordem lateral dos nós (`d.x`); o eixo principal
    // (`d.y`) que ele calcula é por profundidade — um cladograma. Substituído
    // logo abaixo pela distância acumulada de ramo, quando ela existe.
    layout(root);

    root.each((d) => {
      d.lenAcumulado =
        (d.parent ? d.parent.lenAcumulado : 0) + (d.data.length || 0);
    });
    const maxLen = d3.max(root.descendants(), (d) => d.lenAcumulado) || 0;
    const comCompimento = maxLen > 0;
    const escala = layoutType === "radial" ? radius : width;
    // O usuário pode normalizar mesmo quando o arquivo tem comprimento real —
    // um ramo muito mais longo que os outros comprime o resto da árvore numa
    // faixa ilegível. Normalizar troca para espaçamento por profundidade,
    // igual ao cladograma, sem fingir que o arquivo não tem a distância.
    const usarComprimentoReal = comCompimento && !normalizarDistancias;

    if (usarComprimentoReal) {
      // Filograma: a posição no eixo principal é a distância evolutiva real
      // desde a raiz, não a contagem de arestas.
      root.each((d) => {
        d.y = (d.lenAcumulado / maxLen) * escala;
      });
    } else if (layoutType === "radial") {
      // Newick sem comprimento de ramo declarado: não há o que respeitar.
      // Mantém cladograma por profundidade, só reescalado para o raio.
      const maxDepth = d3.max(root.descendants(), (d) => d.depth) || 1;
      root.each((d) => {
        d.y = (d.depth / maxDepth) * escala;
      });
    }
    estadoRef.current.onBranchLengthInfoChange(comCompimento);

    // Ramos em ângulo reto, não curva suave — como Bio.Phylo.draw(): o
    // comprimento do ramo é uma distância, uma bezier entre pai e filho
    // sugere uma transição gradual que não existe na biologia.
    let linkGenerator;

    if (layoutType === "radial") {
      linkGenerator = (d) => {
        const { source, target } = d;
        const [sx, sy] = d3.pointRadial(source.x, source.y);
        const [ax, ay] = d3.pointRadial(target.x, source.y);
        const [tx, ty] = d3.pointRadial(target.x, target.y);
        const largeArc = Math.abs(target.x - source.x) > Math.PI ? 1 : 0;
        const sweep = target.x > source.x ? 1 : 0;
        // arco de raio constante (mesma distância do pai) até o ângulo do
        // filho, depois uma reta radial até ele — sem curva, só ângulo reto.
        return `M${sx},${sy}A${source.y},${source.y} 0 ${largeArc} ${sweep} ${ax},${ay}L${tx},${ty}`;
      };
    } else {
      linkGenerator = (d) => {
        const { source, target } = d;
        return `M${source.y},${source.x}V${target.x}H${target.y}`;
      };
    }

    const links = g
      .selectAll(".link")
      .data(root.links())
      .enter()
      .append("path")
      .attr("class", "link")
      .attr("d", linkGenerator)
      .attr("fill", "none")
      .attr("stroke-width", strokeWidth);
    links.append("title").text((d) => `Branch length: ${d.target.data.length ?? "—"}`);

    const node = g
      .selectAll(".node")
      .data(root.descendants())
      .enter()
      .append("g")
      .attr("class", "node")
      .attr("transform", (d) => {
        if (layoutType === "radial") {
          return `rotate(${(d.x * 180) / Math.PI - 90}) translate(${d.y},0)`;
        } else {
          return `translate(${d.y},${d.x})`;
        }
      })
      .style("cursor", "pointer")
      .on("click", (event, d) => {
        event.stopPropagation();
        estadoRef.current.onNodeClick(d);
      })
      .on("mouseover", (event, d) => {
        hoverRef.current = d;
        aplicarEstiloDosNos();
      })
      .on("mouseout", () => {
        hoverRef.current = null;
        aplicarEstiloDosNos();
      });

    const circulos = node.append("circle");

    const rotulos = node
      .append("text")
      // Suporte (nó interno) logo ACIMA do ramo que chega ao nó, não por cima
      // dele: o texto no meio da linha ficava riscado pelo ramo (A-01).
      .attr("dy", (d) => (layoutType !== "radial" && d.children ? "-0.45em" : "0.31em"))
      .attr("x", (d) => {
        if (layoutType === "radial") {
          return d.x < Math.PI === !d.children ? 8 : -8;
        } else {
          return d.children ? -6 : 8;
        }
      })
      .style("text-anchor", (d) => {
        if (layoutType === "radial") {
          return d.x < Math.PI === !d.children ? "start" : "end";
        } else {
          return d.children ? "end" : "start";
        }
      })
      .attr("transform", (d) => {
        if (layoutType === "radial") {
          return d.x >= Math.PI ? "rotate(180)" : null;
        }
        return null;
      })
      .style("font-size", (d) => (layoutType !== "radial" && d.children ? "11px" : "12px"))
      // Halo branco: o rótulo continua legível onde cruza um ramo, no ecrã e no
      // SVG exportado. Atributos de apresentação (não `style`), que
      // sobrevivem à exportação e a editores de SVG.
      .attr("paint-order", "stroke")
      .attr("stroke", "#ffffff")
      .attr("stroke-width", 3)
      .attr("stroke-linejoin", "round")
      // Só o texto exibido muda ("100.00" -> "100"); o nome do nó segue intacto.
      .text((d) => (d.children ? rotuloDeSuporte(d.data.name) : d.data.name));

    const caminhoDoMouse = () => {
      const alvo = hoverRef.current;
      if (!alvo) return null;
      const caminho = new Set();
      for (let atual = alvo; atual; atual = atual.parent) caminho.add(atual);
      return caminho;
    };

    function aplicarEstiloDosNos() {
      const {
        colorBy: cor,
        collapsedNodes: recolhidos,
        selectedNode: selecionado,
        localIndex: indice,
        getLocalMetadata: metadado,
      } = estadoRef.current;
      const caminho = caminhoDoMouse();
      const comCor = Boolean(cor) && indice.size > 0;
      const corDaFolha = (d) => {
        if (!comCor || d.children) return null;
        const info = metadado(d.data.name);
        return info && info[cor] ? corDoValor(info[cor]) : null;
      };
      const emDestaque = (d) => Boolean(caminho && caminho.has(d));
      const ehSelecionado = (d) => selecionado === d.data.name;
      const ehInternoAberto = (d) => d.children && !recolhidos.has(d.data.name);

      links
        .style("stroke", (d) => {
          if (comCor) {
            const alvo = d.target.data.name;
            if (alvo) {
              const info = metadado(alvo);
              if (info && info[cor]) return corDoValor(info[cor]);
            }
          }
          return "#555";
        })
        .style("stroke-width", (d) => (caminho && caminho.has(d.target) ? 2.5 : strokeWidth));

      circulos
        .attr("r", (d) => {
          if (ehSelecionado(d)) return RAIO_NO_SELECIONADO;
          // Árvore grande: só raiz, seleção e caminho do mouse ganham detalhe.
          if (isLargeTree && !(d.depth <= 1 || emDestaque(d))) return raioDoNoInterno;
          if (emDestaque(d)) return RAIO_NO_CAMINHO;
          // Nós internos menores que as folhas: antes eram círculos de raio 8,
          // maiores que o texto, e cobriam o rótulo de suporte (A-01).
          if (ehInternoAberto(d)) return raioDoNoInterno;
          return raioDaFolha;
        })
        .attr("fill", (d) => {
          if (ehSelecionado(d)) return "#ff4d4f";
          if (emDestaque(d)) return "#1890ff";
          if (ehInternoAberto(d)) return "#1890ff";
          return corDaFolha(d) || "#52c41a";
        })
        .attr("stroke", (d) => (ehSelecionado(d) || emDestaque(d) ? "#ff4d4f" : "#fff"))
        .attr("stroke-width", (d) => (ehSelecionado(d) || emDestaque(d) ? 2 : 1));
    }

    function desenharLegenda() {
      g.selectAll(".legend").remove();
      const { colorBy: cor, localIndex: indice } = estadoRef.current;
      if (!cor || indice.size === 0) return;

      const valores = new Set();
      indice.forEach((info) => {
        if (info[cor]) valores.add(info[cor]);
      });
      const legendValues = Array.from(valores).slice(0, 100);

      const legend = g
        .append("g")
        .attr("class", "legend")
        .attr("transform", `translate(${width + 20}, 20)`);

      legend
        .append("text")
        .attr("class", "legend-title")
        .attr("y", -10)
        .text(`Color by: ${cor}`)
        .style("font-weight", "bold")
        .style("font-size", "12px");

      legend
        .selectAll(".legend-item")
        .data(legendValues)
        .enter()
        .append("g")
        .attr("class", "legend-item")
        .attr("transform", (d, i) => `translate(0, ${i * 20})`)
        .each(function (d) {
          d3.select(this).append("rect").attr("width", 15).attr("height", 15).attr("fill", corDoValor(d));
          d3.select(this)
            .append("text")
            .attr("x", 20)
            .attr("y", 12)
            .text(String(d).length > 30 ? String(d).substring(0, 30) + "..." : d)
            .style("font-size", "10px");
        });
    }

    function aplicarEstilo() {
      const { collapsedNodes: recolhidos } = estadoRef.current;
      aplicarEstiloDosNos();
      rotulos.style("display", (d) => {
        if (d.parent && recolhidos.has(d.parent.data.name)) return "none";
        if (d.children && d.data.name && d.data.name.startsWith("Inner")) return "none";
        return "block";
      });
      desenharLegenda();
    }

    const aplicarZoom = (transformacao) => {
      // Direto no estado do d3-zoom (`__zoom`, o mesmo que `d3.zoomTransform`
      // lê) e no `<g>`, em vez de `zoomBehavior.transform`: se uma roda do
      // mouse acabou de rodar, o d3 ainda mantém o gesto ANTIGO ativo (150 ms)
      // e entregaria o evento ao `<g>` já descartado.
      svg.property("__zoom", transformacao);
      g.attr("transform", transformacao.toString());
      zoomAtualRef.current.transform = transformacao;
    };

    const zoomBehavior = d3
      .zoom()
      .scaleExtent([0.1, 10])
      // Extensão explícita (o tamanho do <svg>): o padrão do d3 lê
      // `svg.width.baseVal`, que nem todo ambiente de SVG implementa.
      .extent([
        [0, 0],
        [svgRef.current.clientWidth, svgRef.current.clientHeight],
      ])
      .on("zoom", (event) => {
        g.attr("transform", event.transform);
        zoomAtualRef.current.transform = event.transform;
        // Gesto do usuário (roda/arraste): o reenquadramento automático por
        // mudança de tamanho passa a respeitar o pan/zoom dele.
        if (event.sourceEvent) zoomAtualRef.current.usuario = true;
      });

    svg.call(zoomBehavior);

    /** Transformação que põe a árvore inteira (raiz incluída) na vista. */
    const enquadramento = () => {
      const { colorBy: cor, localIndex: indice } = estadoRef.current;
      const larguraDosRotulos = {
        rotuloFolha: larguraEstimadaDoRotulo(
          d3.max(root.leaves(), (d) => String(d.data.name ?? "").length) || 0,
        ),
        rotuloInterno: larguraEstimadaDoRotulo(4),
        legenda: cor && indice.size > 0 ? 240 : 0,
      };
      // A barra de botões (Settings, Fit, ...) flutua sobre o canto superior
      // esquerdo do <svg>: a primeira folha ficava escondida atrás dela quando
      // a árvore enche a altura. O enquadramento reserva essa faixa no topo.
      const alturaTotal = alturaVisivelDoSvg(svgRef.current);
      const reserva = alturaTotal > 300 ? FAIXA_DA_BARRA_DE_BOTOES : 0;
      const ajuste = calcularAjusteDeVisao(
        limitesDoLayout(root.descendants(), layoutType, larguraDosRotulos, radius),
        svgRef.current.clientWidth,
        alturaTotal - reserva,
      );
      if (ajuste) ajuste.y += reserva;
      return ajuste ? d3.zoomIdentity.translate(ajuste.x, ajuste.y).scale(ajuste.k) : null;
    };

    // Enquadramento: no primeiro desenho, e quando o layout muda, a árvore
    // inteira cabe na vista (A-04). Nos desenhos seguintes — um filtro, por
    // exemplo — reaplica o pan/zoom do usuário (A-03). Sem tamanho de <svg>
    // (ex.: oculto) não enquadra.
    const guardado = zoomAtualRef.current;
    const mesmoLayout =
      guardado.transform &&
      guardado.layoutType === layoutType &&
      guardado.normalizar === normalizarDistancias;
    const inicial = mesmoLayout ? guardado.transform : enquadramento();
    zoomAtualRef.current = {
      transform: inicial,
      layoutType,
      normalizar: normalizarDistancias,
      usuario: mesmoLayout ? Boolean(guardado.usuario) : false,
    };
    if (inicial) aplicarZoom(inicial);

    // O <svg> pode ainda não ter o tamanho final quando o primeiro desenho
    // enquadra (aba/modal animando, painel lateral): a árvore saía minúscula
    // até o clique em "Fit". Enquanto o usuário não mexeu, refaz o mesmo
    // enquadramento do "Fit" a cada mudança de tamanho do <svg>.
    let observador = null;
    if (typeof ResizeObserver !== "undefined") {
      observador = new ResizeObserver(() => {
        if (zoomAtualRef.current.usuario) return;
        const t = enquadramento();
        if (t) aplicarZoom(t);
      });
      observador.observe(svgRef.current);
    }
    // Medido no navegador: com o modal/aba ainda animando, o <svg> já tem o
    // tamanho final, mas a parte VISÍVEL dele (topo e limite do ancestral que
    // rola) ainda muda — 160 px no primeiro quadro, 443 px depois, 831 px em
    // repouso. O ResizeObserver não dispara porque o elemento não muda de
    // tamanho; o enquadramento ficava no de 443 px (escala 0,50 contra 1,00 do
    // "Fit"). Reavalia a cada quadro, por até 3 s, enquanto o usuário não mexeu.
    let quadro = 0;
    let ultimaMedida = "";
    const inicioDoAssentamento = performance.now();
    const acompanhar = () => {
      const el = svgRef.current;
      if (!el || zoomAtualRef.current.usuario) return;
      const medida = `${el.clientWidth}x${Math.round(alturaVisivelDoSvg(el))}`;
      if (medida !== ultimaMedida) {
        ultimaMedida = medida;
        const t = enquadramento();
        if (t) aplicarZoom(t);
      }
      if (performance.now() - inicioDoAssentamento < 3000) {
        quadro = requestAnimationFrame(acompanhar);
      }
    };
    if (typeof requestAnimationFrame !== "undefined") {
      quadro = requestAnimationFrame(acompanhar);
    }

    aplicarEstilo();
    setIsRendering(false);

    return {
      aplicarEstilo,
      desconectar: () => {
        observador?.disconnect();
        if (quadro && typeof cancelAnimationFrame !== "undefined") cancelAnimationFrame(quadro);
      },
      ajustar: () => {
        const t = enquadramento();
        if (!t) return false;
        zoomAtualRef.current.usuario = false;
        aplicarZoom(t);
        return true;
      },
    };
  }

  return { isRendering, ajustarAVista };
}
