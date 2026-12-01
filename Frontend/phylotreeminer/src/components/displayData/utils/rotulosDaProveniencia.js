/**
 * Rótulos legíveis das chaves do `manifest.json` (P1-7, E-02). Antes a tela
 * só trocava `_` por espaço: "Cpu count logical", "Memory gb", "Release".
 * As chaves que o pipeline escreve hoje têm rótulo próprio; qualquer outra
 * cai na regra antiga, com as siglas em maiúsculas.
 */
const ROTULOS = {
  cpu_count_logical: "Logical CPUs",
  machine: "Machine architecture",
  memory_gb: "Memory (GB)",
  processor: "Processor",
  python: "Python version",
  release: "Operating system release",
  system: "Operating system",
  random_seed: "Random seed",
  iqtree_threads: "IQ-TREE threads",
  raxml_threads: "RAxML-NG threads",
  fasttree_threads: "FastTree threads",
  mrbayes_threads: "MrBayes threads",
  mafft_threads: "MAFFT threads",
};

const SIGLAS = { cpu: "CPU", gb: "GB", id: "ID", sha256: "SHA-256", dna: "DNA", rna: "RNA", ml: "ML", nj: "NJ" };

export function rotuloDaChave(chave) {
  const texto = String(chave ?? "");
  if (ROTULOS[texto]) return ROTULOS[texto];
  const palavras = texto.split("_").filter(Boolean);
  if (palavras.length === 0) return texto;
  return palavras
    .map((p, i) => SIGLAS[p.toLowerCase()] || (i === 0 ? p.charAt(0).toUpperCase() + p.slice(1) : p))
    .join(" ");
}

/** `etapa` do manifesto vem em português; valor desconhecido aparece como veio. */
const ROTULOS_DE_ETAPA = {
  alinhamento: "alignment",
};

export function rotuloDaEtapa(etapa) {
  const texto = String(etapa ?? "");
  return ROTULOS_DE_ETAPA[texto] ?? texto;
}

/** Nomes de ferramenta do manifesto que não são programas externos. */
const ROTULOS_DE_FERRAMENTA = {
  deduplicacao: "sequence deduplication (internal step)",
};

export function rotuloDaFerramenta(nome) {
  const texto = String(nome ?? "");
  return ROTULOS_DE_FERRAMENTA[texto] ?? texto;
}
