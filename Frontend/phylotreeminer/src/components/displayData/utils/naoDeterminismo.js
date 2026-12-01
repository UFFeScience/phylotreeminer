/**
 * Não determinismo e paralelismo efetivo lidos dos COMANDOS registrados em
 * `manifest.tools_invoked`. Espelha `etapas_nao_deterministicas`,
 * `reproducibility_efetivo` e `_estrategia_mafft` de
 * `BioComp_UFF/workflow/utils/manifest.py`: manifestos gravados antes dessas
 * chaves existirem não as têm, e a tela deriva o mesmo resultado do comando.
 */

export const FONTE_MAFFT_THREADS = "https://mafft.cbrc.jp/alignment/software/multithreading.html";

export const FRASE_MAFFT =
  "The iterative refinement of MAFFT with more than one thread can return a different alignment in each run.";

/** Valor que segue a primeira das `opcoes` no comando; a última posição não conta (como no pipeline). */
function valorOpcao(comando, ...opcoes) {
  for (let i = 0; i < comando.length - 1; i += 1) {
    if (opcoes.includes(comando[i])) return comando[i + 1];
  }
  return null;
}

function inteiro(texto) {
  if (texto === null || texto === undefined || !/^[+-]?\d+$/.test(String(texto).trim())) return null;
  return Number.parseInt(texto, 10);
}

const comandoDe = (execucao) => (Array.isArray(execucao?.command) ? execucao.command : []);
const execucoesDe = (toolsInvoked, ferramenta) => toolsInvoked?.[ferramenta]?.runs || [];

/**
 * @param {object|null|undefined} toolsInvoked
 * @returns {Array<object>} um item por execução do MAFFT afetada; `[]` se nenhuma.
 */
export function etapasNaoDeterministicas(toolsInvoked) {
  const itens = [];
  for (const execucao of execucoesDe(toolsInvoked, "mafft")) {
    const comando = comandoDe(execucao);
    const iteracoes = inteiro(valorOpcao(comando, "--maxiterate"));
    const threads = inteiro(valorOpcao(comando, "--thread"));
    if (!iteracoes || iteracoes <= 0) continue;
    if (threads === null || threads === 1) continue;
    if (inteiro(valorOpcao(comando, "--threadit")) === 0) continue;
    const item = {
      etapa: "alinhamento",
      ferramenta: "mafft",
      comando,
      fonte: FONTE_MAFFT_THREADS,
      como_tornar_deterministico: "--threadit 0 (not applied in this run)",
    };
    if (execucao.saida) item.saidas_afetadas = [execucao.saida];
    itens.push(item);
  }
  return itens;
}

/**
 * Usa `manifest.nondeterminism` quando a chave existe; senão deriva dos comandos.
 * @returns {{itens: Array<object>, derivado: boolean}}
 */
export function resolverNaoDeterminismo(manifest) {
  if (Array.isArray(manifest?.nondeterminism)) {
    return { itens: manifest.nondeterminism, derivado: false };
  }
  return { itens: etapasNaoDeterministicas(manifest?.tools_invoked), derivado: true };
}

/** Valor único entre as execuções; ausente, ilegível ou divergente vira `null`, nunca 0. */
function unico(toolsInvoked, ferramenta, opcoes, filtro = () => true) {
  const valores = new Set(
    execucoesDe(toolsInvoked, ferramenta)
      .filter((e) => filtro(comandoDe(e)))
      .map((e) => inteiro(valorOpcao(comandoDe(e), ...opcoes))),
  );
  return valores.size === 1 ? [...valores][0] : null;
}

export const CHAVES_EFETIVO = [
  "iqtree_threads",
  "raxml_threads",
  "raxml_workers",
  "mafft_threads",
  "mafft_threadit",
  "random_seed",
];

export function efetivoDosComandos(toolsInvoked) {
  const buscaDeArvore = (comando) => valorOpcao(comando, "-m") !== "MF";
  let semente = unico(toolsInvoked, "iqtree", ["-seed"], buscaDeArvore);
  if (semente === null) semente = unico(toolsInvoked, "raxml-ng", ["--seed"]);
  return {
    iqtree_threads: unico(toolsInvoked, "iqtree", ["-nt", "-T"], buscaDeArvore),
    raxml_threads: unico(toolsInvoked, "raxml-ng", ["--threads"]),
    raxml_workers: unico(toolsInvoked, "raxml-ng", ["--workers"]),
    mafft_threads: unico(toolsInvoked, "mafft", ["--thread"]),
    mafft_threadit: unico(toolsInvoked, "mafft", ["--threadit"]),
    random_seed: semente,
  };
}

/**
 * @returns {{configurado: object, efetivo: object, derivado: boolean}}
 */
export function resolverReproducibilidade(manifest) {
  const { efetivo: gravado, ...configurado } = manifest?.reproducibility || {};
  if (gravado && typeof gravado === "object") {
    return { configurado, efetivo: gravado, derivado: false };
  }
  return { configurado, efetivo: efetivoDosComandos(manifest?.tools_invoked), derivado: true };
}

/** Estratégia de um comando MAFFT: sem executável, sem arquivo de entrada, sem `--thread`/`--threadit`. */
export function estrategiaMafft(comando) {
  const argumentos = [];
  let pular = false;
  for (const token of comando.slice(1, -1)) {
    if (pular) pular = false;
    else if (token === "--thread" || token === "--threadit") pular = true;
    else argumentos.push(token);
  }
  return argumentos.join(" ");
}

/** Uma estratégia por execução do MAFFT: `runs[i].estrategia`, ou a derivada do comando. */
export function estrategiasDoMafft(runs) {
  return (runs || []).map((r) => (typeof r?.estrategia === "string" ? r.estrategia : estrategiaMafft(comandoDe(r))));
}
