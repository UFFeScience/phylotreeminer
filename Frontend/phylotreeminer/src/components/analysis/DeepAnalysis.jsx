import React, { useCallback, useEffect, useRef, useState } from "react";
import { Space } from "antd";

import PainelDeRobustez from "./PainelDeRobustez";
import PhylogeneticInsights from "./Tree/PhylogeneticInsights";
import { ALTURA_DO_INDICE, SECOES_DA_ANALISE, irParaSecao } from "./secoesDaAnalise";

/**
 * Índice fixo do Deep Analysis (P1-1, R-01): o modal tem cerca de 6.400 px e
 * dez blocos; sem isto, achar a tabela do artigo é rolar. É um `<nav>` com
 * âncoras de verdade (`href="#id"`, focáveis por teclado); a seção que ainda
 * não carregou aparece desabilitada em vez de um link que não leva a lugar
 * nenhum.
 *
 * `sticky` vale dentro da caixa do pai: o pai tem de envolver TODO o conteúdo
 * (por isso o índice não fica dentro de um `Space`, cujos itens são caixas
 * menores).
 */
export const IndiceDaAnalise = ({ itens = SECOES_DA_ANALISE, observar }) => {
  const [presentes, setPresentes] = useState(() => new Set());

  const medir = useCallback(() => {
    setPresentes(new Set(itens.filter((i) => document.getElementById(i.id)).map((i) => i.id)));
  }, [itens]);

  useEffect(() => {
    medir();
    const raiz = observar?.current || document.body;
    const observador = new MutationObserver(medir);
    observador.observe(raiz, { childList: true, subtree: true });
    return () => observador.disconnect();
  }, [medir, observar]);

  return (
    <nav
      aria-label="Sections of the deep analysis"
      style={{
        position: "sticky",
        top: 0,
        zIndex: 5,
        background: "#ffffff",
        borderBottom: "1px solid #f0f0f0",
        padding: "10px 24px",
        minHeight: ALTURA_DO_INDICE,
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: "4px 16px",
      }}
    >
      <span style={{ fontWeight: 600, color: "#262626" }}>Jump to</span>
      {itens.map(({ id, rotulo }) => {
        const existe = presentes.has(id);
        return (
          <a
            key={id}
            href={`#${id}`}
            aria-disabled={!existe}
            tabIndex={existe ? 0 : -1}
            onClick={(e) => {
              e.preventDefault();
              if (existe) irParaSecao(id);
            }}
            style={{
              color: existe ? "#0958D9" : "#8c8c8c",
              cursor: existe ? "pointer" : "not-allowed",
              textDecoration: existe ? "underline" : "none",
            }}
          >
            {rotulo}
          </a>
        );
      })}
    </nav>
  );
};

/**
 * Deep Analysis: índice + padrões FPMax + bootstrap × suporte + datas
 * (`PainelDeRobustez`) + sequências, mapa e série temporal
 * (`PhylogeneticInsights`). Renderizado DENTRO da área que rola do modal.
 */
const DeepAnalysis = ({ projectName, owidMetadata, loading }) => {
  const raiz = useRef(null);
  return (
    <div ref={raiz}>
      <IndiceDaAnalise observar={raiz} />
      <Space direction="vertical" style={{ width: "100%", marginTop: 16 }}>
        <PainelDeRobustez projectName={projectName} />
        <PhylogeneticInsights
          projectName={projectName}
          owidMetadata={owidMetadata}
          loading={loading}
          error={null}
        />
      </Space>
    </div>
  );
};

export default DeepAnalysis;
