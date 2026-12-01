/**
 * Terminologia do FPMax na tela (P1-6, R-05).
 *
 * TEXTO DEFINITIVO, do parecer do D29
 * (`docs/manuscritos/frente-2026-10/bmc/06-parecer-d29.md` §5), em vigor
 * depois de D29-a (pipeline, DEC-159) e D29-b (`pattern_analysis_service.py`
 * pula a chave `None`): o item do FPMax é a bipartição canônica, a mesma
 * identidade das tabelas de suporte metodológico e de bootstrap.
 *
 * ATENÇÃO: um projeto minerado ANTES do D29-a continua com clados enraizados
 * como escritos em cada arquivo de árvore, e este texto não vale para ele até
 * a remineração (`python -m workflow.remine`).
 *
 * TEXTO PROVISÓRIO (valia enquanto o D29 estava aberto), para voltar se
 * preciso:
 *   PADRAO_DEFINICAO = "Pattern = set of clades found together in the same trees"
 *   CLADO_UNIDADE    = "Clade (as written in the tree file)"
 *   CLADO_TOOLTIP    = "Clades are taken as written in each tree file. The same
 *     branch written from opposite sides counts as two clades, and the clade
 *     with all sequences is included. The Methodological support table uses
 *     canonical bipartitions."
 * e os rótulos "bipartitions" de `TreePatternAnalysis.jsx` voltam a "clades".
 * Nos dois regimes, "Total Patterns (clades or subtrees)" estaria errado: um
 * padrão é um conjunto, não um clado.
 */

export const PADRAO_DEFINICAO = "Pattern = set of bipartitions shared by the same trees";

export const CLADO_UNIDADE = "Bipartition (shown by its smaller side)";

export const CLADO_TOOLTIP =
  "Each item is a canonical bipartition: a split of the taxa into two groups, identified by its smaller side. The same split written from either side is one item, and a split that cuts off a single taxon (or none) is not an item. The Methodological support table uses the same identity.";

/**
 * Rótulos dos dois lados do limiar θ. Sem adjetivo ("robust", "sensitive"):
 * θ é escolha do usuário, e a tela diz só quantas árvores o padrão exige.
 */
export const rotuloPadroesAteTheta = (theta) =>
  `Patterns shared by at most θ = ${(theta * 100).toFixed(0)}% of the trees`;

export const rotuloPadroesDesdeTheta = (theta) =>
  `Patterns shared by at least θ = ${(theta * 100).toFixed(0)}% of the trees`;

export const THETA_AVISO =
  "θ is a choice, not a natural threshold: with M trees, a pattern at θ needs ⌈θ·M⌉ of them.";
