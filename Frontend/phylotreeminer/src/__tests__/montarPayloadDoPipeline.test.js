import { describe, it, expect } from "vitest";
import { montarPayloadDoPipeline } from "../components/configures/montarPayloadDoPipeline";

const BASE = {
  config: {
    general: { project_name: "Zika_21seq" },
    trees: {
      mode: "advanced",
      ignore_mode: ["mrbayes"],
      num_threads: 4,
      output_format: "nexus",
    },
    subtrees: { method: "distance", save_metadata: true, subtree_miner: true },
    subtree_mining: { mode: "OFST", save_fpmax: true, support_fpmax: "auto" },
  },
  dataset: { name: "zika.fasta" },
};

function comArvores(extra) {
  return { ...BASE, config: { ...BASE.config, trees: { ...BASE.config.trees, ...extra } } };
}

describe("montarPayloadDoPipeline — payload de POST /projects/{p}/run", () => {
  it("caracteriza o tree_config que já era enviado (extração sem mudança)", () => {
    const payload = montarPayloadDoPipeline(BASE);
    expect(payload.project_name).toBe("Zika_21seq");
    expect(payload.tree_config).toEqual({
      mode: "advanced",
      ignore_mode: ["mrbayes"],
      construct_tree_method: "nj",
      align_method: "mafft",
      num_threads: 4,
      input_path: "./data/zika.fasta",
      output_path: "./projects/#/out/Trees",
      output_format: "nexus",
      run_molecular_clock: false,
    });
    expect(payload.subtree_config.subtree_miner_configs).toEqual({
      mode: "OFST",
      save_fpmax: true,
      output_path: "./projects/#/out",
      support_fpmax: "auto",
    });
  });

  it("E12.12: o toggle chega em tree_config.run_molecular_clock", () => {
    expect(
      montarPayloadDoPipeline(comArvores({ run_molecular_clock: true })).tree_config
        .run_molecular_clock,
    ).toBe(true);
    expect(
      montarPayloadDoPipeline(comArvores({ run_molecular_clock: false })).tree_config
        .run_molecular_clock,
    ).toBe(false);
  });

  it("ausente ou não booleano vira false explícito, nunca undefined", () => {
    expect(montarPayloadDoPipeline(null).tree_config.run_molecular_clock).toBe(false);
    expect(
      montarPayloadDoPipeline(comArvores({ run_molecular_clock: "yes" })).tree_config
        .run_molecular_clock,
    ).toBe(false);
  });

  it("E12.12: grupo externo vai para tree_config.molecular_clock_outgroup como lista", () => {
    const texto = "KF268948.1\nKF270886.1, KF270887.1\n\nKF268948.1 ";
    expect(
      montarPayloadDoPipeline(
        comArvores({ run_molecular_clock: true, molecular_clock_outgroup: texto }),
      ).tree_config.molecular_clock_outgroup,
    ).toEqual(["KF268948.1", "KF270886.1", "KF270887.1"]);
    // A lista já lida em handleNext passa sem mudança.
    expect(
      montarPayloadDoPipeline(
        comArvores({
          run_molecular_clock: true,
          molecular_clock_outgroup: ["KF268948.1", "KF270886.1"],
        }),
      ).tree_config.molecular_clock_outgroup,
    ).toEqual(["KF268948.1", "KF270886.1"]);
  });

  it("modo manual: construct_tree_method lê trees.construct_method (achado incidental corrigido)", () => {
    // `handleNext` grava o campo do formulário `algorithm_reconstruct` como
    // `trees.construct_method` no config; ler `trees.algorithm_reconstruct`
    // aqui sempre dava `undefined` no modo manual, mesmo com o método
    // escolhido na tela.
    const payload = montarPayloadDoPipeline(
      comArvores({ mode: "manual", construct_method: "iqtree", alignment_method: "mafft" }),
    );
    expect(payload.tree_config.construct_tree_method).toBe("iqtree");
    expect(payload.tree_config.align_method).toBe("mafft");
  });

  it("grupo externo não vai com o relógio desligado nem quando vazio", () => {
    const desligado = montarPayloadDoPipeline(
      comArvores({ run_molecular_clock: false, molecular_clock_outgroup: "KF268948.1" }),
    ).tree_config;
    expect(desligado).not.toHaveProperty("molecular_clock_outgroup");

    for (const vazio of [undefined, "", "  \n , ", []]) {
      const tc = montarPayloadDoPipeline(
        comArvores({ run_molecular_clock: true, molecular_clock_outgroup: vazio }),
      ).tree_config;
      expect(tc.run_molecular_clock).toBe(true);
      expect(tc).not.toHaveProperty("molecular_clock_outgroup");
    }
  });
});
