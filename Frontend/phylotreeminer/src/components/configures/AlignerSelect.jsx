import React, { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert, Select, Space, Tag, Tooltip, Typography } from "antd";
import { InfoCircleOutlined, WarningOutlined } from "@ant-design/icons";
import { httpGet } from "../../services/http";

const { Text } = Typography;
const { Option } = Select;

/**
 * Escolha do alinhador múltiplo, com aviso de viabilidade.
 *
 * A política é **avisar, não bloquear**. Cada alinhador aparece com o estado
 * que tem para *este* conjunto, e o inviável mostra o motivo — mas continua
 * selecionável.
 *
 * A razão de não bloquear: bloquear remove agência de quem sabe o que está
 * fazendo, e os limites declarados são conservadores, alguns nem medidos ainda.
 * A razão de não substituir em silêncio, que seria a outra saída fácil: é
 * exatamente o defeito D1 — o pipeline trocava Clustal Omega por MAFFT
 * mantendo o nome de arquivo, e metade dos "pipelines" dos experimentos de
 * Variola viraram cópias byte a byte sem que ninguém percebesse. Informar antes
 * é o meio-termo que preserva as duas coisas.
 */
const AlignerSelect = ({ value, onChange, datasetPath, multiple = false }) => {
  const { data: alinhadoresData, error: erroAlinhadores } = useQuery({
    queryKey: ["aligners"],
    queryFn: () => httpGet("/api/aligners"),
    staleTime: 5 * 60 * 1000,
  });
  const alinhadores = alinhadoresData?.aligners || [];
  const erro = erroAlinhadores?.message || null;

  const { data: viabilidade } = useQuery({
    queryKey: ["aligners-viability", datasetPath],
    queryFn: () =>
      httpGet(`/api/aligners/viability?path=${encodeURIComponent(datasetPath)}`),
    enabled: Boolean(datasetPath),
  });

  const porChave = useMemo(() => {
    const mapa = {};
    (viabilidade?.aligners || []).forEach((v) => {
      mapa[v.aligner] = v;
    });
    return mapa;
  }, [viabilidade]);

  // No modo múltiplo, o aviso detalhado mostra o primeiro braço inviável.
  const chaveEscolhida = multiple
    ? (value || []).find((k) => porChave[k] && !porChave[k].viable) || (value || [])[0]
    : value;
  const escolhido = porChave[chaveEscolhida];
  const inviavelEscolhido = escolhido && !escolhido.viable;

  if (erro) {
    return (
      <Alert
        type="warning"
        showIcon
        message="Could not list the aligners"
        description={`${erro}. The choice stays available, without the feasibility check.`}
      />
    );
  }

  return (
    <Space direction="vertical" style={{ width: "100%" }} size={6}>
      <Select
        value={value}
        onChange={onChange}
        mode={multiple ? "multiple" : undefined}
        style={{ width: "100%" }}
        optionLabelProp="label"
      >
        {alinhadores.map((a) => {
          const v = porChave[a.key];
          const inviavel = v && !v.viable;
          const ausente = !a.installed;
          return (
            <Option key={a.key} value={a.key} label={a.label}>
              <Space>
                <span style={{ opacity: inviavel || ausente ? 0.55 : 1 }}>{a.label}</span>
                {a.version && (
                  <Text type="secondary" style={{ fontSize: 11 }}>
                    {a.version}
                  </Text>
                )}
                {ausente && <Tag color="default">not installed</Tag>}
                {!ausente && inviavel && <Tag color="warning">above the limit</Tag>}
              </Space>
            </Option>
          );
        })}
      </Select>

      {viabilidade && (
        <Text type="secondary" style={{ fontSize: 12 }}>
          <InfoCircleOutlined />{" "}
          {viabilidade.dataset.n_sequences} sequences, longest with{" "}
          {viabilidade.dataset.max_sequence_bp.toLocaleString("en-US")} pb
          {viabilidade.machine?.memory_bytes && (
            <>
              {" · this machine: "}
              {(viabilidade.machine.memory_bytes / 1e9).toFixed(0)} GB
              {viabilidade.machine.cpu_count
                ? `, ${viabilidade.machine.cpu_count} cores`
                : ""}
            </>
          )}
        </Text>
      )}

      {inviavelEscolhido && (
        <Alert
          type="warning"
          showIcon
          icon={<WarningOutlined />}
          message={`${
            alinhadores.find((a) => a.key === chaveEscolhida)?.label || chaveEscolhida
          } may not finish on this dataset`}
          description={
            <>
              <div>{escolhido.reasons.join(" · ")}</div>
              {escolhido.estimated_bytes && (
                <div style={{ marginTop: 6 }}>
                  Estimated requirement:{" "}
                  <strong>
                    ~{(escolhido.estimated_bytes / 1e9).toFixed(1)} GB
                  </strong>
                  {escolhido.available_bytes && (
                    <>
                      {" · available here: "}
                      {(escolhido.available_bytes / 1e9).toFixed(0)} GB
                    </>
                  )}
                  {!escolhido.estimate_is_fitted && (
                    <Text type="secondary" style={{ fontSize: 11 }}>
                      {" "}
                      (order of magnitude; the curve has not been fitted yet)
                    </Text>
                  )}
                </div>
              )}
              <div style={{ marginTop: 6 }}>
                This limit belongs to <strong>this machine</strong>, not to the tool — on a
                machine with more memory the same dataset may finish.
              </div>
              <div style={{ marginTop: 6 }}>
                The choice stays yours — the run does <strong>not</strong> switch aligners
                on its own. If it fails, the reason is recorded in the manifest.
              </div>
            </>
          }
        />
      )}

      {escolhido && !escolhido.installed && (
        <Alert
          type="error"
          showIcon
          message="Tool missing on this machine"
          description="Run `bash scripts/check_dependencies.sh --install` before running the experiment."
        />
      )}
    </Space>
  );
};

export default AlignerSelect;
