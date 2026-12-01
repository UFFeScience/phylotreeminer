/**
 * Limite de nós desenhados e nome do PNG do grafo (P1-5, Gr-09, Gr-10).
 *
 * Funções puras, sem vis-network. O limite NÃO é um veredito da ferramenta
 * (regra 8 do projeto: nenhum limite absoluto compilado): é um ponto a partir
 * do qual a tela AVISA e oferece desenhar tudo. Quanto o navegador aguenta
 * depende da máquina de quem usa; por isso o valor vem de
 * `VITE_GRAPH_MAX_NODES` e o usuário pode passar por cima dele.
 */

/** Ponto de aviso quando `VITE_GRAPH_MAX_NODES` não está definido. */
export const NOS_ANTES_DO_AVISO = 1500;

/** Lê `VITE_GRAPH_MAX_NODES` na hora da chamada; valor inválido volta ao padrão. */
export function limiteDeNos(env = import.meta.env) {
  const bruto = Number(env?.VITE_GRAPH_MAX_NODES);
  return Number.isInteger(bruto) && bruto > 0 ? bruto : NOS_ANTES_DO_AVISO;
}

/**
 * Corta o grafo nos primeiros `limite` nós, na ordem recebida, e só mantém as
 * arestas cujas duas pontas ficaram. Abaixo do limite (ou com `limite`
 * infinito) devolve o mesmo objeto.
 *
 * @returns {{grafo: {nodes: any[], edges: any[]}, truncado: boolean, totalDeNos: number, totalDeArestas: number}}
 */
export function limitarGrafo(grafo, limite) {
  const nodes = grafo?.nodes || [];
  const edges = grafo?.edges || [];
  const base = { totalDeNos: nodes.length, totalDeArestas: edges.length };
  if (!(limite > 0) || nodes.length <= limite) return { grafo, truncado: false, ...base };

  const mantidos = nodes.slice(0, limite);
  const ids = new Set(mantidos.map((n) => n.id));
  return {
    grafo: { ...grafo, nodes: mantidos, edges: edges.filter((e) => ids.has(e.from) && ids.has(e.to)) },
    truncado: true,
    ...base,
  };
}

/** `neo4j_graph_<N>nodes_<M>edges.png`: diz o que a figura contém, sem data nem uid. */
export function nomeDoPngDoGrafo(nNos, nArestas) {
  return `neo4j_graph_${nNos}nodes_${nArestas}edges.png`;
}

/**
 * Canvas do vis-network com fundo branco (o dele é transparente: num PNG, o
 * texto escuro some sobre o fundo escuro de um visualizador de imagens).
 * Sem 2D context (jsdom), devolve o próprio canvas.
 */
export function canvasComFundoBranco(canvas, criarCanvas = () => document.createElement("canvas")) {
  const copia = criarCanvas();
  copia.width = canvas.width;
  copia.height = canvas.height;
  const contexto = copia.getContext?.("2d");
  if (!contexto) return canvas;
  contexto.fillStyle = "#ffffff";
  contexto.fillRect(0, 0, copia.width, copia.height);
  contexto.drawImage(canvas, 0, 0);
  return copia;
}
