/**
 * Seções do Deep Analysis e a rolagem até elas (P1-1). Em módulo próprio,
 * sem componente, para os blocos de `PainelDeRobustez` e de
 * `PhylogeneticInsights` importarem o âncora sem puxar o painel inteiro.
 */

/**
 * Seções do Deep Analysis, na ordem em que aparecem. O `id` é o âncora
 * (`PainelDeRobustez` e `PhylogeneticInsights` o põem no seu bloco).
 */
export const SECOES_DA_ANALISE = [
  { id: "deep-visao-geral", rotulo: "Overview" },
  { id: "deep-padroes", rotulo: "FPMax patterns" },
  { id: "deep-bootstrap", rotulo: "Bootstrap × support" },
  { id: "deep-datas", rotulo: "Divergence dates" },
  { id: "deep-sequencias", rotulo: "Sequences" },
  { id: "deep-mapa", rotulo: "Map" },
  { id: "deep-tempo", rotulo: "Time series" },
];

export const ALTURA_DO_INDICE = 48;

/** Leva a seção ao topo da área que rola; sem animação se o usuário pediu menos movimento. */
export function irParaSecao(id) {
  const alvo = document.getElementById(id);
  if (!alvo) return false;
  const reduzir = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  alvo.scrollIntoView?.({ behavior: reduzir ? "auto" : "smooth", block: "start" });
  return true;
}

/** Margem para o índice fixo não cobrir o título da seção ao saltar. */
export const ESTILO_DE_ANCORA = { scrollMarginTop: ALTURA_DO_INDICE + 8 };
