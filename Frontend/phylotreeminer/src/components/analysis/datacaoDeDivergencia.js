/**
 * Datas de divergência (E12.9): o que vem de `GET /api/tree/{projeto}/divergence-dates`
 * e como vira linha de tabela no painel Deep Analysis.
 *
 * O cálculo é todo do backend (LSD2 via `iqtree --date`, E12), gravado pelo
 * `MolecularClockController` em `relogio_molecular.json` e repassado sem
 * transformação por `Backend/src/services/datacao_molecular.py`. Aqui só se lê:
 *
 * - `executado` diz só que a etapa RODOU; quem diz se há data é
 *   `estado === "executado"`. `"tentado_e_falhou"` traz `motivo` e datas `null`.
 * - Datas (`tmrca`, `intervalo_do_tmrca`, `data_estimada`, `intervalo`) são
 *   ANO DECIMAL. O texto de calendário é o do próprio LSD2 (`tmrca_lsd2`,
 *   `data_estimada_lsd2`) — nunca convertemos ano decimal em dia/mês no cliente,
 *   seria uma segunda fórmula de data.
 * - `clade_id` é a mesma bipartição canônica de `/branch-support` e
 *   `/methodological-support` (ver `cruzamentoDeRobustez.js`).
 *
 * Funções puras, testadas em `src/__tests__/datacaoDeDivergencia.test.js`.
 */

/**
 * Aviso que acompanha todo valor de datação (r7 §5: "estimativa pontual
 * condicional", nunca posterior bayesiana, nunca transmissão ou causalidade).
 */
export const AVISO_ESTIMATIVA_PONTUAL =
  "Point estimate from LSD2 (least squares, strict clock), conditional on the ML topology, its branch lengths, the tip collection dates and the declared outgroup. It is not a Bayesian posterior (no BEAST2), and a divergence date says nothing about transmission, direction or epidemiological causality.";

/** r7 §1: `--date-ci` é reamostragem do LSD2 sob relógio estrito, não intervalo de credibilidade. */
export const AVISO_INTERVALO =
  "Interval from LSD2 resampling (--date-ci), conditional on the same tree, dates and strict clock. It measures substitution-count uncertainty, not clock-model uncertainty, and is not a credible interval.";

/** r7 §6: ramo colapsado não tem data. */
export const AVISO_RAMOS_COLAPSADOS =
  "Internal branches that LSD2 collapsed (less than half an expected substitution). A collapsed branch has no date, so its clade is absent from the table below — absence is not a date.";

/** `semantica_da_data` do controlador, para o caso em que o lado datado não é o canônico. */
export const AVISO_LADO_NAO_CANONICO =
  "The date is that of the MRCA of the rooted clade on the tips' side of this branch, which here is the larger side of the bipartition (not the canonical, smaller side listed in the other tables).";

/**
 * Converte a chave de `datas_por_clado` no id usado pelas outras vistas.
 *
 * @param {string} chave chave do objeto JSON.
 * @returns {number|string} número quando a chave é inteira; senão, a própria chave.
 */
export function idDoClado(chave) {
  return /^-?\d+$/.test(String(chave)) ? Number(chave) : chave;
}

/**
 * Ano decimal para ORDENAR as linhas. Número passa direto; texto aceita
 * `YYYY`, `YYYY-MM`, `YYYY-MM-DD` e decimal. Qualquer outra forma devolve
 * `null` (a linha vai para o fim).
 *
 * @param {string|number|null|undefined} data
 * @returns {number|null}
 */
export function anoParaOrdenar(data) {
  if (data == null) return null;
  if (typeof data === "number") return Number.isFinite(data) ? data : null;
  const texto = String(data).trim();
  const calendario = /^(-?\d+)(?:-(\d{1,2}))?(?:-(\d{1,2}))?$/.exec(texto);
  if (calendario) {
    const ano = Number(calendario[1]);
    const mes = calendario[2] ? Number(calendario[2]) : 1;
    const dia = calendario[3] ? Number(calendario[3]) : 1;
    return ano + (mes - 1) / 12 + (dia - 1) / 365;
  }
  if (/^-?\d+(?:\.\d+)?$/.test(texto)) return Number(texto);
  return null;
}

/**
 * Há datação utilizável? `executado: true` sozinho NÃO basta: o controlador
 * grava o arquivo também quando falha (`estado: "tentado_e_falhou"`).
 *
 * @param {object|null} dados resposta de `/divergence-dates`.
 */
export function datacaoComResultado(dados) {
  return dados?.executado === true && dados?.estado === "executado";
}

/**
 * Por que não há datas — o texto literal da API, ou `null` se ela não disse.
 *
 * @param {object|null} dados resposta de `/divergence-dates`.
 * @returns {{tipo: "nao_executado"|"falhou", motivo: string|null}|null}
 *   `null` quando há resultado.
 */
export function situacaoSemResultado(dados) {
  if (datacaoComResultado(dados)) return null;
  const motivo = typeof dados?.motivo === "string" && dados.motivo ? dados.motivo : null;
  return { tipo: dados?.executado === true ? "falhou" : "nao_executado", motivo };
}

/**
 * Linhas da tabela de datas por clado, da mais antiga para a mais recente.
 *
 * @param {object|null} dados resposta de `/divergence-dates`.
 * @returns {Array<object>}
 */
export function montarLinhasDeDatas(dados) {
  if (!datacaoComResultado(dados)) return [];
  const porClado = dados.datas_por_clado || {};
  const linhas = Object.entries(porClado).map(([chave, valor]) => {
    const anoDecimal =
      typeof valor?.data_estimada === "number" && Number.isFinite(valor.data_estimada)
        ? valor.data_estimada
        : null;
    return {
      key: String(chave),
      cladeId: typeof valor?.clade_id === "number" ? valor.clade_id : idDoClado(chave),
      anoDecimal,
      dataLsd2: typeof valor?.data_estimada_lsd2 === "string" ? valor.data_estimada_lsd2 : null,
      intervalo: Array.isArray(valor?.intervalo) ? valor.intervalo : null,
      nTaxa: valor?.n_taxa ?? null,
      nTaxaDoCladoDatado: valor?.n_taxa_do_clado_datado ?? null,
      // Ausente = não informado; só `false` explícito marca o outro lado.
      ladoCanonico: valor?.clado_datado_e_o_lado_canonico !== false,
      ordem: anoDecimal ?? anoParaOrdenar(valor?.data_estimada_lsd2),
    };
  });
  return linhas.sort(compararPorData);
}

/** Comparador de linhas por data; datas ausentes vão para o fim. */
export function compararPorData(a, b) {
  if (a.ordem == null && b.ordem == null) return 0;
  if (a.ordem == null) return 1;
  if (b.ordem == null) return -1;
  return a.ordem - b.ordem;
}

/**
 * Taxa de substituição para exibição. `null` continua `null` (regra 5: "não
 * aplicável" nunca é um número).
 *
 * @param {number|null|undefined} taxa
 * @returns {string|null}
 */
export function formatarTaxa(taxa) {
  if (typeof taxa !== "number" || !Number.isFinite(taxa)) return null;
  return taxa.toExponential(2);
}

/**
 * Ano decimal para exibição (duas casas: ~4 dias, abaixo da resolução do
 * método). `null` continua `null`.
 *
 * @param {number|null|undefined} ano
 * @returns {string|null}
 */
export function formatarAnoDecimal(ano) {
  if (typeof ano !== "number" || !Number.isFinite(ano)) return null;
  return ano.toFixed(2);
}

/**
 * Intervalo `[lo, hi]` como texto, ou `null` se algum extremo faltar.
 *
 * @param {Array|null|undefined} intervalo
 * @param {(v: any) => string|null} formatar
 * @returns {string|null}
 */
export function formatarIntervalo(intervalo, formatar = formatarAnoDecimal) {
  if (!Array.isArray(intervalo) || intervalo.length !== 2) return null;
  const [lo, hi] = intervalo.map(formatar);
  if (lo == null || hi == null) return null;
  return `${lo} – ${hi}`;
}

/**
 * Lista de acessos do grupo externo digitada pelo usuário: um por linha ou
 * separados por vírgula/espaço. Sem duplicatas, na ordem digitada. A
 * validação do formato é do backend (422 com o motivo).
 *
 * @param {string} texto
 * @returns {string[]}
 */
export function lerGrupoExterno(texto) {
  const vistos = new Set();
  const acessos = [];
  for (const parte of String(texto || "").split(/[\s,;]+/)) {
    const acesso = parte.trim();
    if (acesso && !vistos.has(acesso)) {
      vistos.add(acesso);
      acessos.push(acesso);
    }
  }
  return acessos;
}

/**
 * Texto de erro da API. O 422 de validação do FastAPI traz `detail` como
 * LISTA de objetos (`[{loc, msg}]`), e `ApiError.message` viraria
 * "[object Object]"; aqui a lista vira frases.
 *
 * @param {Error & {detail?: any}} erro
 * @returns {string}
 */
export function mensagemDeErroDaApi(erro) {
  const detalhe = erro?.detail;
  if (Array.isArray(detalhe)) {
    const frases = detalhe
      .map((d) => {
        if (typeof d === "string") return d;
        const onde = Array.isArray(d?.loc) ? d.loc.filter((p) => p !== "body").join(".") : "";
        return d?.msg ? (onde ? `${onde}: ${d.msg}` : d.msg) : null;
      })
      .filter(Boolean);
    if (frases.length) return frases.join("; ");
  }
  if (typeof detalhe === "string" && detalhe) return detalhe;
  return erro?.message || "Unknown error";
}
