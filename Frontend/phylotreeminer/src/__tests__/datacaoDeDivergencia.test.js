import { describe, it, expect } from "vitest";
import {
  anoParaOrdenar,
  datacaoComResultado,
  formatarAnoDecimal,
  formatarIntervalo,
  formatarTaxa,
  idDoClado,
  lerGrupoExterno,
  mensagemDeErroDaApi,
  montarLinhasDeDatas,
  situacaoSemResultado,
} from "../components/analysis/datacaoDeDivergencia";

// Formato real de `datas_por_clado` (relogio_molecular.json do ZIKV-480).
const SUCESSO = {
  executado: true,
  estado: "executado",
  tmrca: 1944.9262295081967,
  tmrca_lsd2: "1944-12-05",
  datas_por_clado: {
    2227958342091473: {
      clade_id: 2227958342091473,
      n_taxa: 2,
      data_estimada: 2007.7589,
      data_estimada_lsd2: "2007-10-05",
      intervalo: [2004.5109, 2010.2027],
      n_taxa_do_clado_datado: 2,
      clado_datado_e_o_lado_canonico: true,
    },
    969776583632805: {
      clade_id: 969776583632805,
      n_taxa: 2,
      data_estimada: 2012.3525,
      data_estimada_lsd2: "2012-05-09",
      intervalo: [2012.1175, 2012.3525],
      n_taxa_do_clado_datado: 2,
      clado_datado_e_o_lado_canonico: true,
    },
    111: {
      clade_id: 111,
      n_taxa: 30,
      data_estimada: 1990.5,
      data_estimada_lsd2: "1990-07-02",
      intervalo: null,
      n_taxa_do_clado_datado: 448,
      clado_datado_e_o_lado_canonico: false,
    },
  },
};

describe("datacaoDeDivergencia (E12.9) — leitura de /divergence-dates", () => {
  it("chave de datas_por_clado vira o mesmo id numérico das outras vistas", () => {
    expect(idDoClado("111")).toBe(111);
    expect(idDoClado("969776583632805")).toBe(969776583632805);
    // Chave que não é inteiro fica como veio — não se inventa um id.
    expect(idDoClado("abc")).toBe("abc");
  });

  it("ano para ordenar: número direto, texto de calendário aproximado", () => {
    expect(anoParaOrdenar(1944.93)).toBe(1944.93);
    expect(anoParaOrdenar("1944-07")).toBeCloseTo(1944.5, 5);
    expect(anoParaOrdenar("1944-12-05")).toBeGreaterThan(anoParaOrdenar("1944-12"));
    expect(anoParaOrdenar(null)).toBeNull();
    expect(anoParaOrdenar("sem data")).toBeNull();
  });

  it("executado: true não basta — quem diz se há data é estado", () => {
    expect(datacaoComResultado(SUCESSO)).toBe(true);
    const falhou = {
      executado: true,
      estado: "tentado_e_falhou",
      motivo: "nenhuma árvore foi datada — sem sinal temporal no grupo interno",
      tmrca: null,
    };
    expect(datacaoComResultado(falhou)).toBe(false);
    expect(situacaoSemResultado(falhou)).toEqual({
      tipo: "falhou",
      motivo: "nenhuma árvore foi datada — sem sinal temporal no grupo interno",
    });
    expect(montarLinhasDeDatas(falhou)).toEqual([]);

    expect(situacaoSemResultado({ executado: false, motivo: "não rodou" })).toEqual({
      tipo: "nao_executado",
      motivo: "não rodou",
    });
    expect(situacaoSemResultado({})).toEqual({ tipo: "nao_executado", motivo: null });
    expect(situacaoSemResultado(SUCESSO)).toBeNull();
  });

  it("linhas da mais antiga para a mais recente, com o texto do LSD2 e o ano decimal", () => {
    const linhas = montarLinhasDeDatas(SUCESSO);
    expect(linhas.map((l) => l.cladeId)).toEqual([111, 2227958342091473, 969776583632805]);
    expect(linhas[1]).toMatchObject({
      anoDecimal: 2007.7589,
      dataLsd2: "2007-10-05",
      intervalo: [2004.5109, 2010.2027],
      nTaxa: 2,
      ladoCanonico: true,
    });
    // Lado datado maior que o canônico: marcado, não escondido.
    expect(linhas[0]).toMatchObject({ ladoCanonico: false, nTaxaDoCladoDatado: 448, intervalo: null });
  });

  it("data ausente é null, nunca 0, e vai para o fim", () => {
    const linhas = montarLinhasDeDatas({
      executado: true,
      estado: "executado",
      datas_por_clado: {
        5: { clade_id: 5, n_taxa: 2, data_estimada: null },
        6: { clade_id: 6, n_taxa: 2, data_estimada: 2000.1 },
      },
    });
    expect(linhas.map((l) => l.cladeId)).toEqual([6, 5]);
    expect(linhas[1].anoDecimal).toBeNull();
  });

  it("taxa, ano decimal e intervalos: ausente continua ausente", () => {
    expect(formatarTaxa(0.000523609)).toBe("5.24e-4");
    expect(formatarTaxa(null)).toBeNull();
    expect(formatarAnoDecimal(1944.9262295081967)).toBe("1944.93");
    expect(formatarAnoDecimal(null)).toBeNull();
    expect(formatarIntervalo([1933.2849315068493, 1951.2602739726028])).toBe("1933.28 – 1951.26");
    expect(formatarIntervalo([0.000432435, 0.000627768], formatarTaxa)).toBe("4.32e-4 – 6.28e-4");
    expect(formatarIntervalo([1940, null])).toBeNull();
    expect(formatarIntervalo(null)).toBeNull();
  });

  it("grupo externo: um por linha ou por vírgula, sem duplicata nem vazio", () => {
    expect(lerGrupoExterno("KF268948.1\nKF270886.1, KF270887.1\n\nKF268948.1 ")).toEqual([
      "KF268948.1",
      "KF270886.1",
      "KF270887.1",
    ]);
    expect(lerGrupoExterno("   ")).toEqual([]);
    expect(lerGrupoExterno(undefined)).toEqual([]);
  });

  it("erro da API: detail em lista (422 do FastAPI) vira frase, não [object Object]", () => {
    expect(
      mensagemDeErroDaApi({
        message: "[object Object]",
        detail: [{ loc: ["body", "outgroup", 0], msg: "String should match pattern" }],
      }),
    ).toBe("outgroup.0: String should match pattern");
    expect(
      mensagemDeErroDaApi({
        message: "Grupo externo não declarado",
        detail: "Grupo externo não declarado",
      }),
    ).toBe("Grupo externo não declarado");
    expect(mensagemDeErroDaApi({ message: "HTTP 500", detail: null })).toBe("HTTP 500");
  });
});
