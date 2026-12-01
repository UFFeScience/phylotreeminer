/**
 * Exportação da árvore do visualizador (P1-3, A-06): SVG e PNG com nome
 * `<projeto>_<árvore>`, fonte declarada e o desenho inteiro na escala natural.
 *
 * As funções puras (nome, montagem do SVG, dimensões do PNG) não dependem do
 * D3 e são testadas em `src/__tests__/exportarArvore.test.js`; só
 * `svgParaPng` e `baixarBlob` precisam do navegador.
 */

const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * Pilha de fontes escrita no arquivo exportado. Antes o SVG saía sem
 * `font-family` e, fora do portal, o texto virava serifa. A pilha termina em
 * `sans-serif`: é o que garante o mesmo desenho num leitor de SVG que não tem
 * a Inter. A Inter em si é carregada pelo `index.html` (Google Fonts) e não
 * viaja dentro do arquivo; embuti-la depende de a fonte ser local (P1-8, que
 * espera a decisão de governança).
 */
export const FONTE_DA_EXPORTACAO = '"Inter", "Helvetica Neue", Arial, sans-serif';

const EXTENSOES_DE_ARVORE = /\.(nexus|nex|nwk|newick|tree|tre|treefile)$/i;

const limpar = (texto) =>
  String(texto ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/\.{2,}/g, ".")
    .replace(/^[_.]+|[_.]+$/g, "");

/**
 * `<projeto>_<árvore>.<extensao>`, sem a extensão do arquivo de árvore e só
 * com caracteres seguros para nome de arquivo. Sem projeto, só a árvore; sem
 * nenhum dos dois, `phylogenetic_tree`.
 */
export function nomeDoArquivoDaArvore(projeto, arvore, extensao) {
  const partes = [limpar(projeto), limpar(String(arvore ?? "").replace(EXTENSOES_DE_ARVORE, ""))].filter(Boolean);
  return `${partes.length ? partes.join("_") : "phylogenetic_tree"}.${extensao}`;
}

/**
 * Serializa uma cópia do `<svg>` ao vivo como arquivo autônomo.
 *
 * O `<svg>` da tela não tem `viewBox`/`width`/`height` próprios, só o
 * `style="width:100%;height:100%"`: um leitor externo cai no tamanho
 * intrínseco (~300×150) e corta o resto. Aqui a cópia ganha o `viewBox` da
 * extensão real do desenho (`bbox`, medido sem o transform de zoom), perde o
 * pan/zoom da tela, ganha fundo branco e a pilha de fontes. A vista ao vivo
 * não muda.
 *
 * @param {SVGSVGElement} svgElement o `<svg>` da tela
 * @param {{x:number,y:number,width:number,height:number}|null} bbox `getBBox()` do `<g>` principal
 * @param {{padding?:number, fonte?:string}} [opcoes]
 * @returns {{texto:string, largura:number|null, altura:number|null}}
 */
export function montarSvgExportavel(svgElement, bbox, { padding = 20, fonte = FONTE_DA_EXPORTACAO } = {}) {
  const clone = svgElement.cloneNode(true);
  let largura = null;
  let altura = null;

  if (bbox && bbox.width > 0 && bbox.height > 0) {
    const x = bbox.x - padding;
    const y = bbox.y - padding;
    largura = bbox.width + padding * 2;
    altura = bbox.height + padding * 2;
    clone.setAttribute("viewBox", `${x} ${y} ${largura} ${altura}`);
    clone.setAttribute("width", largura);
    clone.setAttribute("height", altura);
    clone.removeAttribute("style");
    // O zoom/pan da tela fica no `transform` do `<g>` — removido na cópia para
    // exportar a árvore inteira na escala natural, não a janela atual.
    clone.querySelector("g")?.removeAttribute("transform");
  }

  clone.setAttribute("font-family", fonte);

  const fundo = document.createElementNS(SVG_NS, "rect");
  fundo.setAttribute("x", "-100%");
  fundo.setAttribute("y", "-100%");
  fundo.setAttribute("width", "300%");
  fundo.setAttribute("height", "300%");
  fundo.setAttribute("fill", "white");
  clone.insertBefore(fundo, clone.firstChild);

  return { texto: new XMLSerializer().serializeToString(clone), largura, altura };
}

/**
 * Tamanho do PNG: `escala` vezes o do SVG (2 = nítido em impressão), limitado
 * a `ladoMaximo` px no lado maior — acima disso o `<canvas>` do navegador
 * falha em silêncio e sai uma imagem em branco.
 */
export function dimensoesDoPng(largura, altura, escala = 2, ladoMaximo = 8192) {
  const k = Math.min(escala, ladoMaximo / Math.max(largura, altura));
  return { escala: k, largura: Math.max(1, Math.round(largura * k)), altura: Math.max(1, Math.round(altura * k)) };
}

/** Rasteriza o SVG exportável num PNG de fundo branco (só no navegador). */
export async function svgParaPng(texto, largura, altura, escala = 2) {
  const { largura: w, altura: h } = dimensoesDoPng(largura, altura, escala);
  const url = URL.createObjectURL(new Blob([texto], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const imagem = new Image();
    await new Promise((resolver, rejeitar) => {
      imagem.onload = resolver;
      imagem.onerror = () => rejeitar(new Error("The browser could not rasterize the tree."));
      imagem.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const contexto = canvas.getContext("2d");
    contexto.fillStyle = "#ffffff";
    contexto.fillRect(0, 0, w, h);
    contexto.drawImage(imagem, 0, 0, w, h);
    return await new Promise((resolver, rejeitar) =>
      canvas.toBlob((b) => (b ? resolver(b) : rejeitar(new Error("The image is too large for this browser."))), "image/png"),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Entrega um Blob como download. */
export function baixarBlob(blob, nome) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = nome;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
