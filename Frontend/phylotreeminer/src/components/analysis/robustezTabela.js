/**
 * Funções puras das tabelas do Deep Analysis (P1-1, R-03): o filtro do KPI
 * "discordant", a ordem padrão que o prioriza e o CSV das tabelas
 * bootstrap × suporte metodológico e de datas de divergência.
 *
 * Nada aqui decide em que leitura uma linha cai: `classificarCruzamento`
 * (cruzamentoDeRobustez.js, zona científica) continua sendo a única fonte, e
 * este módulo só a CHAMA. O CSV reproduz o dado como a API o entregou, sem
 * arredondar nem converter métricas entre si; onde o dado não existe a célula
 * fica VAZIA, nunca 0 ("não aplicável" nunca é um número, regra 5).
 */
import { BADGES_CRUZAMENTO, classificarCruzamento } from "./cruzamentoDeRobustez";

/** Leitura em texto de cada saída de `classificarCruzamento`, para o CSV. */
const LEITURA_EM_TEXTO = {
  nao_medido: "methodological support not measured",
  sem_limiar: "no high-support threshold for this metric",
  abaixo_do_limiar: "bootstrap below threshold, not unanimous",
  discordante: BADGES_CRUZAMENTO.discordante.rotulo,
  concordante: BADGES_CRUZAMENTO.concordante.rotulo,
  unanime_bootstrap_baixo: BADGES_CRUZAMENTO.unanime_bootstrap_baixo.rotulo,
};

export const CABECALHO_CSV_BOOTSTRAP = [
  "project",
  "pipeline",
  "inference_method",
  "clade_id",
  "n_taxa",
  "support_metric",
  "support_value",
  "high_support_threshold",
  "methodological_support",
  "pipelines_recovering",
  "pipelines_total",
  "reading",
  "taxa",
];

export const CABECALHO_CSV_DATAS = [
  "project",
  "clade_id",
  "divergence_date",
  "decimal_year",
  "interval_low",
  "interval_high",
  "n_taxa",
  "dated_clade_n_taxa",
  "dated_clade_is_canonical_side",
  "taxa",
];

/**
 * Uma célula no padrão RFC 4180 (aspas duplicadas, campo entre aspas quando
 * tem vírgula, aspas ou quebra de linha). Texto que começa com `=`, `+`, `@`
 * ou tab é prefixado com `'`: o Excel o executaria como fórmula. `-` não
 * entra na regra porque números negativos são números, não texto.
 */
export function celulaCsv(valor) {
  if (valor === null || valor === undefined) return "";
  let texto = String(valor);
  if (typeof valor === "string" && /^[=+@\t\r]/.test(texto)) texto = `'${texto}`;
  return /[",\r\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}

/** Cabeçalho + linhas, separadas por CRLF (RFC 4180), com quebra final. */
export function montarCsv(cabecalho, linhas) {
  return (
    [cabecalho, ...linhas].map((l) => l.map(celulaCsv).join(",")).join("\r\n") + "\r\n"
  );
}

const numeroOuVazio = (n) => (typeof n === "number" && Number.isFinite(n) ? n : "");

/**
 * CSV da tabela bootstrap × suporte metodológico.
 *
 * @param {Array<object>} linhas saída de `montarLinhasBootstrap`.
 * @param {string} projeto nome do projeto (primeira coluna, para o arquivo se
 *   bastar sozinho quando for anexado a um artigo).
 */
export function csvDeBootstrapXSuporte(linhas, projeto = "") {
  return montarCsv(
    CABECALHO_CSV_BOOTSTRAP,
    (linhas || []).map((l) => [
      projeto,
      l.pipeline,
      l.metodo,
      l.cladeId,
      numeroOuVazio(l.nTaxa),
      l.metricaId,
      numeroOuVazio(l.bootstrap),
      numeroOuVazio(l.limiarAlto),
      numeroOuVazio(l.suporteMetodologico),
      numeroOuVazio(l.nPipelinesQueRecuperam),
      l.suporteMetodologico == null ? "" : numeroOuVazio(l.M),
      LEITURA_EM_TEXTO[classificarCruzamento(l)],
      (l.taxa || []).join(";"),
    ]),
  );
}

/**
 * CSV da tabela de datas de divergência.
 *
 * @param {Array<object>} linhas saída de `montarLinhasDeDatas`.
 * @param {Map<number, string[]>} [taxaPorClado] nomes dos táxons por `clade_id`
 *   (a resposta de datação só traz a contagem; os nomes vêm da outra tabela).
 */
export function csvDeDatas(linhas, projeto = "", taxaPorClado = new Map()) {
  return montarCsv(
    CABECALHO_CSV_DATAS,
    (linhas || []).map((l) => [
      projeto,
      l.cladeId,
      l.dataLsd2 ?? "",
      numeroOuVazio(l.anoDecimal),
      numeroOuVazio(l.intervalo?.[0]),
      numeroOuVazio(l.intervalo?.[1]),
      numeroOuVazio(l.nTaxa),
      numeroOuVazio(l.nTaxaDoCladoDatado),
      l.ladoCanonico ? "yes" : "no",
      (taxaPorClado?.get?.(l.cladeId) || []).join(";"),
    ]),
  );
}

/** Só as linhas que `classificarCruzamento` lê como "discordante". */
export function apenasDiscordantes(linhas) {
  return (linhas || []).filter((l) => classificarCruzamento(l) === "discordante");
}

/**
 * Ordem padrão da tabela: discordantes primeiro, e dentro de cada grupo a
 * ordem que veio (bootstrap decrescente, de `montarLinhasBootstrap`). Estável.
 */
export function priorizarDiscordantes(linhas) {
  const discordantes = [];
  const demais = [];
  for (const l of linhas || []) {
    (classificarCruzamento(l) === "discordante" ? discordantes : demais).push(l);
  }
  return [...discordantes, ...demais];
}

/** Nome de arquivo seguro: `<projeto>_<tabela>.csv`. */
export function nomeDoCsv(projeto, tabela) {
  const limpo = (s) => String(s || "").replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^_+|_+$/g, "");
  return [limpo(projeto), limpo(tabela)].filter(Boolean).join("_") + ".csv";
}

/** Entrega o texto como download (só no navegador). */
export function baixarCsv(nome, texto) {
  // BOM: o Excel só reconhece UTF-8 com ele.
  const blob = new Blob(["﻿", texto], { type: "text/csv;charset=utf-8" });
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
