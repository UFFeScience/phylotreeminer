/**
 * Cruzamento entre as duas vistas de robustez do painel Deep Analysis.
 *
 * O painel mostra duas coisas que respondem à mesma pergunta (M3: bootstrap
 * alto não implica robustez metodológica), em granularidades diferentes:
 *
 * - `TreePatternAnalysis` — padrões FPMax: CONJUNTOS de clados que coocorrem
 *   nas mesmas árvores. O suporte do padrão é a fração de árvores (todos os
 *   alinhadores) que contêm todos os clados dele.
 * - `MethodologicalSupport` — uma linha por (pipeline, ramo com bootstrap),
 *   com o suporte metodológico daquela bipartição no universo do alinhador
 *   que produziu a árvore (`03-metricas §4.1`).
 *
 * Por isso não há junção linha-a-linha: um padrão tem k clados, e cada clado
 * tem até um bootstrap por pipeline de ML, cada um numa métrica diferente
 * (UFBoot/FBP/SH-like/posterior, DEC-064) que não pode ser fundida numa só.
 * O elo possível é o clado — e ele só é exato quando o item do FPMax é
 * idêntico à bipartição canônica. O item do FPMax é o clado como escrito no
 * arquivo (`encode_clade_to_int` sobre os terminais abaixo do nó, enraizado na
 * raiz arbitrária do arquivo), enquanto `clade_id` do bootstrap é o lado menor
 * da bipartição canônica (`03-metricas §2.2`, D3). Os dois usam a mesma função
 * `canonical_item_id`, então ids iguais significam o mesmo conjunto de
 * táxons — a junção é correta —, mas um clado escrito pelo lado maior não
 * encontra par. Nada aqui tenta "consertar" isso no cliente: complementar o
 * conjunto e renormalizar rótulos (D13) seria uma segunda fórmula de
 * identidade fora da zona sagrada.
 *
 * Funções puras, testadas em `src/__tests__/cruzamentoDeRobustez.test.js`.
 */

/**
 * Linhas da tabela de bootstrap × suporte metodológico.
 *
 * Junta cada ramo com bootstrap ao suporte metodológico do MESMO clado, dentro
 * do universo do alinhador que produziu aquele ramo — comparar contra um
 * universo de alinhador diferente misturaria conjuntos de dados.
 *
 * @param {object|null} bootstrap resposta de `/branch-support`.
 * @param {Object<string, object>} suportePorAlinhador respostas de
 *   `/methodological-support?alinhador=...`, indexadas pelo alinhador.
 * @returns {Array<object>} linhas ordenadas por bootstrap decrescente.
 */
export function montarLinhasBootstrap(bootstrap, suportePorAlinhador) {
  if (!bootstrap) return [];
  const resultado = [];

  for (const arvore of bootstrap.arvores || []) {
    if (!arvore.suporte_presente) continue;
    const universo = suportePorAlinhador?.[arvore.alinhador];
    if (!universo) continue;

    const porClade = new Map(universo.clados.map((c) => [c.clade_id, c]));

    for (const ramo of arvore.ramos) {
      const clado = porClade.get(ramo.clade_id);
      resultado.push({
        key: `${arvore.pipeline}_${ramo.clade_id}`,
        cladeId: ramo.clade_id,
        taxa: ramo.taxa || [],
        pipeline: arvore.pipeline,
        metodo: arvore.metodo,
        metricaId: arvore.metrica.id,
        metricaLabel: arvore.metrica.rotulo,
        limiarAlto: arvore.metrica.limiar_alto,
        nTaxa: ramo.n_taxa,
        bootstrap: ramo.valor,
        escala: ramo.escala,
        suporteMetodologico: clado ? clado.suporte : null,
        M: universo.M,
        nPipelinesQueRecuperam: clado ? clado.pipelines.length : null,
      });
    }
  }

  return resultado.sort((a, b) => (b.bootstrap ?? -1) - (a.bootstrap ?? -1));
}

/**
 * Texto dos badges de leitura cruzada (UI em inglês, DEC-084). Um lugar só,
 * para a tabela e a legenda de `PainelDeRobustez` dizerem a mesma coisa com as
 * mesmas palavras.
 */
export const BADGES_CRUZAMENTO = {
  discordante: {
    rotulo: "discordant",
    cor: "warning",
    explicacao:
      "High bootstrap, but not every pipeline of this aligner recovers this bipartition — high sampling support does not imply methodological robustness (the article's finding).",
  },
  concordante: {
    rotulo: "robust on both",
    cor: "success",
    explicacao:
      "High bootstrap and recovered by every pipeline of this aligner — robust to resampling and to the choice of inference method.",
  },
  unanime_bootstrap_baixo: {
    rotulo: "unanimous, low bootstrap",
    cor: "processing",
    explicacao:
      "Every pipeline of this aligner recovers this bipartition, but its bootstrap is below the high-support threshold of its metric — methodological agreement does not imply sampling support either.",
  },
};

export const EXPLICACAO_SEM_LIMIAR =
  "No high-support threshold has been adopted for this metric in the project (only UFBoot ≥ 95 has one), so this branch is never flagged — borrowing the UFBoot threshold would compare different metrics.";

/**
 * Leitura cruzada de uma linha: onde ela cai no plano bootstrap × suporte
 * metodológico.
 *
 * Só existe "bootstrap alto" quando a métrica tem limiar decidido no projeto
 * (hoje, só UFBoot ≥ 95). FBP, SH-like e posterior têm `limiar_alto: null` e
 * devolvem `"sem_limiar"` — emprestar o 95 do UFBoot seria o erro que DEC-064
 * proíbe.
 *
 * @returns {"nao_medido"|"sem_limiar"|"discordante"|"concordante"|"unanime_bootstrap_baixo"|"abaixo_do_limiar"}
 */
export function classificarCruzamento(linha) {
  if (linha.suporteMetodologico == null) return "nao_medido";
  if (linha.limiarAlto == null) return "sem_limiar";
  const unanime = linha.suporteMetodologico >= 1.0;
  if (linha.bootstrap >= linha.limiarAlto) {
    return unanime ? "concordante" : "discordante";
  }
  return unanime ? "unanime_bootstrap_baixo" : "abaixo_do_limiar";
}

/**
 * Índice clado → leituras de bootstrap daquele clado.
 *
 * Um clado pode ter várias linhas (uma por árvore de ML com bootstrap). É
 * `discordante` se QUALQUER delas for — basta um pipeline com bootstrap alto
 * para a afirmação (i) do artigo valer para aquele clado.
 *
 * @param {Array<object>} linhas saída de `montarLinhasBootstrap`.
 * @returns {Map<number, {discordante: boolean, concordante: boolean, nLinhas: number}>}
 */
export function indexarCladosComBootstrap(linhas) {
  const indice = new Map();
  for (const linha of linhas || []) {
    const leitura = classificarCruzamento(linha);
    const atual = indice.get(linha.cladeId) || {
      discordante: false,
      concordante: false,
      nLinhas: 0,
    };
    atual.nLinhas += 1;
    if (leitura === "discordante") atual.discordante = true;
    if (leitura === "concordante") atual.concordante = true;
    indice.set(linha.cladeId, atual);
  }
  return indice;
}

/**
 * Quantos clados de um padrão FPMax têm par na tabela de bootstrap, e como
 * eles se leem lá.
 *
 * @param {Array<number>} idsDoPadrao `pattern` de um padrão FPMax.
 * @param {Map<number, object>} indiceClados saída de `indexarCladosComBootstrap`.
 */
export function resumirPadrao(idsDoPadrao, indiceClados) {
  const ids = Array.from(new Set(idsDoPadrao || []));
  const idsPareados = [];
  let nDiscordantes = 0;
  let nConcordantes = 0;

  for (const id of ids) {
    const leitura = indiceClados?.get(id);
    if (!leitura) continue;
    idsPareados.push(id);
    if (leitura.discordante) nDiscordantes += 1;
    // "Robusto nos dois eixos" exige que NENHUMA leitura seja discordante:
    // um clado com UFBoot alto e unânime num braço e discordante em outro
    // não é robusto nos dois.
    else if (leitura.concordante) nConcordantes += 1;
  }

  return {
    nClados: ids.length,
    idsPareados,
    nPareados: idsPareados.length,
    nDiscordantes,
    nConcordantes,
  };
}

/**
 * Índice clado → em quantos padrões sensíveis/robustos ele aparece.
 *
 * @param {{sensiveis?: Array<object>, robustos?: Array<object>}} padroes
 * @returns {Map<number, {sensiveis: number, robustos: number}>}
 */
export function indexarPadroesPorClado(padroes) {
  const indice = new Map();
  const somar = (lista, campo) => {
    if (!Array.isArray(lista)) return;
    for (const padrao of lista) {
      for (const id of new Set(padrao.pattern || [])) {
        const atual = indice.get(id) || { sensiveis: 0, robustos: 0 };
        atual[campo] += 1;
        indice.set(id, atual);
      }
    }
  };
  somar(padroes?.sensiveis, "sensiveis");
  somar(padroes?.robustos, "robustos");
  return indice;
}
