import { describe, it, expect } from "vitest";
import { linhasDeModeloESuporte } from "../components/displayData/utils/resumoDeFerramentas";
import ferramentas from "./fixtures/tools_invoked_varv52.json";

// Recorte real: `jq '.tools_invoked'` de Variola_VARV52_reexec_20261029b.
describe("linhasDeModeloESuporte (manifesto real da VARV-52)", () => {
  it("IQ-TREE: modelo efetivo e UFBoot da inferência, a datação à parte, sem a seleção de modelo", () => {
    expect(linhasDeModeloESuporte("iqtree", ferramentas.iqtree)).toEqual([
      "GTR+F+G4 · UFBoot 1000 (2 runs)",
      "Dating (--date): GTR+G (6 runs)",
    ]);
  });

  it("RAxML-NG: modelo usado (e o pedido) e FBP com número de réplicas", () => {
    expect(linhasDeModeloESuporte("raxml-ng", ferramentas["raxml-ng"])).toEqual([
      "GTR+FO+G4m (requested: GTR+G) · FBP, 1000 replicates (2 runs)",
    ]);
  });

  it("FastTree: GTR+CAT com o número de categorias", () => {
    expect(linhasDeModeloESuporte("fasttree", ferramentas.fasttree)).toEqual([
      "GTR+CAT (20 categories) (2 runs)",
    ]);
  });

  it("modelos diferentes entre execuções aparecem um por linha", () => {
    const runs = [
      { command: ["iqtree3", "-m", "GTR+G", "-bb", "1000"] },
      { command: ["iqtree3", "-m", "HKY+G", "-bb", "1000"] },
    ];
    expect(linhasDeModeloESuporte("iqtree", { runs })).toEqual([
      "Run 1: GTR+G · UFBoot 1000",
      "Run 2: HKY+G · UFBoot 1000",
    ]);
  });

  it("sem execuções ou ferramenta desconhecida: null (o chamador mostra o manifesto como veio)", () => {
    expect(linhasDeModeloESuporte("iqtree", { runs: [] })).toBeNull();
    expect(linhasDeModeloESuporte("mafft", ferramentas.iqtree)).toBeNull();
    expect(linhasDeModeloESuporte("iqtree", undefined)).toBeNull();
  });

  it("execução sem comando nem modelo não inventa valor", () => {
    expect(linhasDeModeloESuporte("raxml-ng", { runs: [{}] })).toBeNull();
  });
});
