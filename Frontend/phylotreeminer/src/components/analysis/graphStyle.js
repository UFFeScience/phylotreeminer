/**
 * Estilo dos nós do grafo (P0-3, Gr-06): função pura, sem vis-network.
 *
 * Antes todos os nós tinham a mesma cor e a mesma forma, e a tela não dizia o
 * que cada um era. Agora a cor E a forma dependem do rótulo do nó no Neo4j
 * (Tree, Subtree, Metadata, Feature, Qualifier); a forma é o segundo canal,
 * para quem não distingue as cores. Qualquer outro rótulo (ex.: `User`) cai em
 * "Other". Todas as cores de preenchimento têm contraste >= 3:1 contra branco
 * (`graphStyle.test.js`).
 */

export const ROTULO_OUTROS = 'Other';

/** Ordem de exibição da legenda: do topo da hierarquia para as folhas. */
export const ROTULOS_DO_GRAFO = ['Tree', 'Subtree', 'Metadata', 'Feature', 'Qualifier'];

const ESTILOS = {
  Tree: { fundo: '#1D6FA3', forma: 'hexagon', tamanho: 26 },
  Subtree: { fundo: '#2E7D32', forma: 'dot', tamanho: 20 },
  Metadata: { fundo: '#B85C00', forma: 'square', tamanho: 18 },
  Feature: { fundo: '#7B3FA0', forma: 'triangle', tamanho: 18 },
  Qualifier: { fundo: '#B3261E', forma: 'diamond', tamanho: 18 },
  [ROTULO_OUTROS]: { fundo: '#5F6B7A', forma: 'dot', tamanho: 16 },
};

/** Cor de preenchimento de cada rótulo (inclui "Other"), para teste e legenda. */
export const PALETA_DO_GRAFO = Object.fromEntries(
  Object.entries(ESTILOS).map(([rotulo, { fundo }]) => [rotulo, fundo]),
);

/** Rótulo conhecido, ou "Other" para qualquer outro valor. */
export function rotuloDoGrafo(rotulo) {
  return Object.prototype.hasOwnProperty.call(ESTILOS, rotulo) && rotulo !== ROTULO_OUTROS
    ? rotulo
    : ROTULO_OUTROS;
}

/** Opções de um nó do vis-network (`shape`, `size`, `color`) para o rótulo dado. */
export function estiloDoNo(rotulo) {
  const { fundo, forma, tamanho } = ESTILOS[rotuloDoGrafo(rotulo)];
  return {
    shape: forma,
    size: tamanho,
    color: {
      background: fundo,
      border: '#1F2937',
      highlight: { background: fundo, border: '#000000' },
      hover: { background: fundo, border: '#000000' },
    },
  };
}

/**
 * Itens da legenda para os nós presentes: rótulo, forma, cor e contagem, na
 * ordem de `ROTULOS_DO_GRAFO` e com "Other" por último. Rótulos ausentes do
 * grafo não aparecem.
 */
export function legendaDoGrafo(nos) {
  const contagem = new Map();
  for (const no of nos || []) {
    const rotulo = rotuloDoGrafo(no?.label);
    contagem.set(rotulo, (contagem.get(rotulo) || 0) + 1);
  }
  return [...ROTULOS_DO_GRAFO, ROTULO_OUTROS]
    .filter((rotulo) => contagem.has(rotulo))
    .map((rotulo) => ({
      rotulo,
      forma: ESTILOS[rotulo].forma,
      cor: ESTILOS[rotulo].fundo,
      contagem: contagem.get(rotulo),
    }));
}

/**
 * Tooltip do vis-network como elemento DOM. O vis-network 10 trata `title`
 * string como TEXTO (as marcas `<b>`/`<br>` apareciam literais) e só renderiza
 * marcação a partir de um `HTMLElement`; montar por `textContent` também
 * evita injetar o conteúdo do grafo como HTML.
 *
 * @param {Array<[string|null, string]>} linhas - `[rotulo, valor]`; sem rótulo, a linha sai em negrito
 * @returns {HTMLElement|string} elemento (ou o texto simples, sem DOM disponível)
 */
export function tooltipDeLinhas(linhas) {
  if (typeof document === 'undefined') {
    return linhas.map(([rotulo, valor]) => (rotulo ? `${rotulo}: ${valor}` : valor)).join('\n');
  }
  const caixa = document.createElement('div');
  for (const [rotulo, valor] of linhas) {
    const linha = document.createElement('div');
    if (rotulo) {
      const forte = document.createElement('b');
      forte.textContent = `${rotulo}: `;
      linha.append(forte, document.createTextNode(String(valor)));
    } else {
      const forte = document.createElement('b');
      forte.textContent = String(valor);
      linha.append(forte);
    }
    caixa.append(linha);
  }
  return caixa;
}
