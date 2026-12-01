import React from "react";
import { Collapse } from "antd";

/**
 * "Technical details" recolhido: o lugar das referências internas (DEC, E12,
 * D4/D5) que o texto principal de uma tela não deve ter (P1-7).
 */
const DetalhesTecnicos = ({ children }) => (
  <Collapse
    ghost
    size="small"
    items={[
      {
        key: "tecnicos",
        label: "Technical details",
        children: <span style={{ fontSize: 13 }}>{children}</span>,
      },
    ]}
  />
);

export default DetalhesTecnicos;
