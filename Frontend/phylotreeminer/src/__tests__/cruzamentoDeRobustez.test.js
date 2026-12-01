import { describe, it, expect } from "vitest";
import {
  montarLinhasBootstrap,
  classificarCruzamento,
  indexarCladosComBootstrap,
  resumirPadrao,
  indexarPadroesPorClado,
} from "../components/analysis/cruzamentoDeRobustez";

const UFBOOT = { id: "ufboot", rotulo: "UFBoot", limiar_alto: 95.0 };
const FBP = { id: "fbp", rotulo: "FBP", limiar_alto: null };

const BOOTSTRAP = {
  arvores: [
    {
      pipeline: "mafft_iqtree",
      alinhador: "mafft",
      metodo: "iqtree",
      metrica: UFBOOT,
      suporte_presente: true,
      ramos: [
        { clade_id: 111, n_taxa: 5, taxa: ["a", "b", "c", "d", "e"], valor: 100, escala: [0, 100] },
        { clade_id: 222, n_taxa: 3, taxa: ["a", "b", "c"], valor: 99, escala: [0, 100] },
        { clade_id: 333, n_taxa: 2, taxa: ["f", "g"], valor: 40, escala: [0, 100] },
      ],
    },
    {
      pipeline: "mafft_raxml",
      alinhador: "mafft",
      metodo: "raxml",
      metrica: FBP,
      suporte_presente: true,
      ramos: [{ clade_id: 111, n_taxa: 5, taxa: [], valor: 100, escala: [0, 100] }],
    },
    {
      pipeline: "muscle_iqtree",
      alinhador: "muscle",
      metodo: "iqtree",
      metrica: UFBOOT,
      suporte_presente: true,
      // alinhador sem suporte metodológico carregado: não vira linha
      ramos: [{ clade_id: 999, n_taxa: 2, taxa: [], valor: 100, escala: [0, 100] }],
    },
    {
      pipeline: "mafft_nj_distance",
      alinhador: "mafft",
      metodo: "nj_distance",
      metrica: null,
      suporte_presente: false,
      ramos: [],
    },
  ],
};

const MAFFT = {
  M: 4,
  clados: [
    { clade_id: 111, pipelines: ["p1", "p2"], suporte: 0.5 },
    { clade_id: 222, pipelines: ["p1", "p2", "p3", "p4"], suporte: 1.0 },
    { clade_id: 333, pipelines: ["p1", "p2", "p3", "p4"], suporte: 1.0 },
  ],
};

describe("montarLinhasBootstrap", () => {
  it("cruza pelo clade_id dentro do universo do alinhador e ignora braço sem suporte", () => {
    const linhas = montarLinhasBootstrap(BOOTSTRAP, { mafft: MAFFT });
    expect(linhas.map((l) => l.key)).toEqual([
      "mafft_iqtree_111",
      "mafft_raxml_111",
      "mafft_iqtree_222",
      "mafft_iqtree_333",
    ]);
    const l111 = linhas.find((l) => l.key === "mafft_iqtree_111");
    expect(l111.cladeId).toBe(111);
    expect(l111.nPipelinesQueRecuperam).toBe(2);
    expect(l111.M).toBe(4);
    expect(l111.taxa).toHaveLength(5);
  });

  it("sem bootstrap devolve lista vazia", () => {
    expect(montarLinhasBootstrap(null, {})).toEqual([]);
  });

  it("clado ausente do universo metodológico sai como null, nunca 0", () => {
    const linhas = montarLinhasBootstrap(BOOTSTRAP, {
      mafft: { M: 4, clados: [] },
    });
    expect(linhas.every((l) => l.suporteMetodologico === null)).toBe(true);
  });
});

describe("classificarCruzamento", () => {
  const base = { limiarAlto: 95, bootstrap: 100, suporteMetodologico: 0.5 };
  it("bootstrap alto sem unanimidade é discordante (achado i de M3)", () => {
    expect(classificarCruzamento(base)).toBe("discordante");
  });
  it("bootstrap alto e unânime é concordante", () => {
    expect(classificarCruzamento({ ...base, suporteMetodologico: 1.0 })).toBe("concordante");
  });
  it("unânime com bootstrap abaixo do limiar é o caso inverso", () => {
    expect(
      classificarCruzamento({ ...base, bootstrap: 40, suporteMetodologico: 1.0 }),
    ).toBe("unanime_bootstrap_baixo");
    expect(classificarCruzamento({ ...base, bootstrap: 40 })).toBe("abaixo_do_limiar");
  });
  it("métrica sem limiar decidido (FBP, SH-like) nunca é classificada como alta", () => {
    expect(classificarCruzamento({ ...base, limiarAlto: null })).toBe("sem_limiar");
  });
  it("sem suporte metodológico medido não é classificada", () => {
    expect(classificarCruzamento({ ...base, suporteMetodologico: null })).toBe("nao_medido");
  });
});

describe("resumirPadrao e índices", () => {
  const linhas = montarLinhasBootstrap(BOOTSTRAP, { mafft: MAFFT });
  const indice = indexarCladosComBootstrap(linhas);

  it("um clado com duas linhas conta uma vez e é discordante se alguma for", () => {
    expect(indice.get(111)).toEqual({ discordante: true, concordante: false, nLinhas: 2 });
    expect(indice.get(222).concordante).toBe(true);
    expect(indice.get(333)).toEqual({ discordante: false, concordante: false, nLinhas: 1 });
  });

  it("conta clados pareados, discordantes e robustos nos dois eixos", () => {
    // 444 é um item FPMax sem bipartição correspondente (clado escrito pelo
    // lado maior, ou de árvore sem bootstrap): conta no total, não no par.
    const r = resumirPadrao([111, 222, 333, 444, 111], indice);
    expect(r.nClados).toBe(4);
    expect(r.nPareados).toBe(3);
    expect(r.idsPareados).toEqual([111, 222, 333]);
    expect(r.nDiscordantes).toBe(1);
    expect(r.nConcordantes).toBe(1);
  });

  it("padrão sem nenhum clado pareado", () => {
    const r = resumirPadrao([7, 8], indice);
    expect(r).toMatchObject({ nClados: 2, nPareados: 0, nDiscordantes: 0 });
  });

  it("indexa em quantos padrões sensíveis e robustos cada clado aparece", () => {
    const idx = indexarPadroesPorClado({
      sensiveis: [{ pattern: [111, 222] }],
      robustos: [{ pattern: [111] }, { pattern: [111, 333] }],
    });
    expect(idx.get(111)).toEqual({ sensiveis: 1, robustos: 2 });
    expect(idx.get(333)).toEqual({ sensiveis: 0, robustos: 1 });
    expect(idx.has(999)).toBe(false);
  });

  it("tolera listas ainda não carregadas (estado inicial {} do componente)", () => {
    expect(indexarPadroesPorClado({ sensiveis: {}, robustos: undefined }).size).toBe(0);
  });
});
