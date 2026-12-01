import { Form, Input } from "antd";

/**
 * Campo do grupo externo da datação (E12.12), revelado só quando o toggle
 * `["trees", "run_molecular_clock"]` do mesmo formulário está marcado.
 *
 * Guarda o texto cru em `["trees", "molecular_clock_outgroup"]`; a conversão
 * para lista de acessos é de `montarPayloadDoPipeline` (via
 * `lerGrupoExterno`), que envia `tree_config.molecular_clock_outgroup`.
 *
 * Opcional mesmo com o toggle ligado: o aviso de campo vazio é
 * `warningOnly` e não bloqueia o avanço — o grupo externo ainda pode ser
 * declarado depois, no disparo manual do painel Deep Analysis
 * (`DivergenceDates.jsx`), e o backend recusa com motivo claro se faltar.
 */
const CampoGrupoExternoDoRelogio = () => {
  const form = Form.useFormInstance();
  const relogioLigado = Form.useWatch(["trees", "run_molecular_clock"], form);

  if (relogioLigado !== true) return null;

  return (
    <Form.Item
      name={["trees", "molecular_clock_outgroup"]}
      label="Outgroup accessions for the molecular clock"
      tooltip={
        <p>
          Accessions of the outgroup: sequences that root the tree and are
          then excluded from the time tree. The dating needs a
          declared outgroup; it is never inferred. Without one, LSD2 searches
          for the root itself and the tMRCA can come out absurd, so the dating
          step ends with the reason instead of a date. <br />
          <br />
          One accession per line or comma-separated. You can leave this empty
          and declare the outgroup later in the Deep Analysis panel, when
          running the molecular clock manually.
        </p>
      }
      rules={[
        {
          validator: (_, valor) =>
            String(valor || "").trim()
              ? Promise.resolve()
              : Promise.reject(
                  new Error(
                    "No outgroup declared: the dating step will not run until one is declared here or later in Deep Analysis.",
                  ),
                ),
          warningOnly: true,
        },
      ]}
    >
      <Input.TextArea
        aria-label="Outgroup accessions for the molecular clock"
        placeholder={"KF268948.1\nKF270886.1"}
        autoSize={{ minRows: 2, maxRows: 6 }}
      />
    </Form.Item>
  );
};

export default CampoGrupoExternoDoRelogio;
