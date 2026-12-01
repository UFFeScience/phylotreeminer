import { useEffect, useMemo, useRef, useState } from "react";
import { Network } from "vis-network";
import { DataSet } from "vis-data";
import {
  Card,
  Button,
  Tag,
  Input,
  Form,
  Modal,
  Spin,
  Row,
  Col,
  Typography,
  Empty,
  Divider,
  Space,
  Popover,
  notification,
  Alert,
  Collapse,
  Select,
} from "antd";
import {
  InfoCircleOutlined,
  PlayCircleOutlined,
  SettingOutlined,
  DatabaseOutlined,
  ZoomInOutlined,
  ZoomOutOutlined,
  ReadOutlined,
  FullscreenOutlined,
  DownloadOutlined,
} from "@ant-design/icons";
import QueryResultTable from "./QueryResultTable";
import JsonViewer from "./JsonViewer";
import PhylogeneticQueriesDocumentation from "../../pages/docs/PhylogeneticQueriesDocumentation";
import { estiloDoNo, legendaDoGrafo } from "./graphStyle";
import { injetarFiltroDeUid } from "./graphQuery";
import { canvasComFundoBranco, limiteDeNos, limitarGrafo, nomeDoPngDoGrafo } from "./graphLimite";
import { useNotification } from "../../contexts/NotificationContext";
import { useUser } from "../../contexts/UserContext";
import { API_URL as BACKEND_URL } from "../../config";
import { abreviarNome } from "../../utils/abreviarNome";
import { tooltipDeLinhas } from "./graphStyle";
import { httpGet, httpPost } from "../../services/http";

const { Text, Paragraph } = Typography;
const { TextArea } = Input;

// Formas da legenda: o mesmo desenho que o vis-network faz para cada rótulo.
const FORMAS_DA_LEGENDA = {
  dot: { borderRadius: "50%" },
  square: {},
  diamond: { clipPath: "polygon(50% 0, 100% 50%, 50% 100%, 0 50%)" },
  triangle: { clipPath: "polygon(50% 0, 100% 100%, 0 100%)" },
  hexagon: { clipPath: "polygon(25% 0, 75% 0, 100% 50%, 75% 100%, 25% 100%, 0 50%)" },
};

const GraphVisualization = () => {
  const networkRef = useRef(null);
  const networkInstance = useRef(null);
  // Os DataSets vivem entre mudanças de `graphData` (M4.22): a instância do
  // Network é criada uma única vez e passa a ser atualizada in-place.
  const nodesDataSetRef = useRef(null);
  const edgesDataSetRef = useRef(null);
  // <div> ao qual a instância viva do Network está presa (Gr-01): o cartão do
  // grafo desmonta ao trocar para tabela ou 503, e a rede ficava presa ao
  // <div> antigo, já fora do documento — a consulta seguinte não desenhava nada.
  const networkContainerRef = useRef(null);
  // A física só roda até a primeira estabilização (Gr-06); ao receber dado novo
  // ela é religada, e este indicador evita tratar o mesmo evento duas vezes.
  const fisicaLigadaRef = useRef(false);
  const [graphDataBruto, setGraphData] = useState({ nodes: [], edges: [] });
  // Limite de nós desenhados (Gr-10): acima dele a tela AVISA e oferece
  // desenhar tudo; quanto o navegador aguenta depende da máquina (regra 8).
  const [desenharTudo, setDesenharTudo] = useState(false);
  const limitado = useMemo(
    () => limitarGrafo(graphDataBruto, desenharTudo ? Infinity : limiteDeNos()),
    [graphDataBruto, desenharTudo],
  );
  const graphData = limitado.grafo;
  // A consulta que o navegador de fato mandou ao Neo4j, e se a reescreveu
  // (Gr-04): `injetarFiltroDeUid` acrescenta `uid = '<id do navegador>'`.
  const [consultaEnviada, setConsultaEnviada] = useState(null);
  // O handler de clique é anexado uma única vez (quando a instância é
  // criada); lê o `graphData` mais recente por aqui em vez de fechar sobre o
  // valor da renderização em que foi criado.
  const graphDataRef = useRef(graphData);
  graphDataRef.current = graphData;
  const [queryResults, setQueryResults] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState(false);
  const [customQuery, setCustomQuery] = useState("");
  const [predefinedQueries, setPredefinedQueries] = useState({});
  // As consultas prontas filtram por `Tree.project` (parâmetro `$project`).
  const [projetos, setProjetos] = useState([]);
  const [projeto, setProjeto] = useState("");
  const [selectedNode, setSelectedNode] = useState(null);
  const [viewMode, setViewMode] = useState("initial");
  // M4.23: banner de "Neo4j fora do ar" — distinto de "consulta sem resultado",
  // preenchido a partir do corpo 503 devolvido por /api/neo4j/{graph,query}.
  const [serviceUnavailable, setServiceUnavailable] = useState(null);
  const { userId } = useUser();
  const { addNotification } = useNotification();

  const [connectionDetails, setConnectionDetails] = useState({
    connected: false,
    uri: "Loading...",
    username: "Loading...",
  });
  const [isConfigModalVisible, setIsConfigModalVisible] = useState(false);
  const [form] = Form.useForm();

  const [isModalVisible, setIsModalVisible] = useState(false);

  const showModal = () => {
    setIsModalVisible(true);
  };

  const handleCancel = () => {
    setIsModalVisible(false);
  };

  const networkOptions = {
    nodes: {
      shape: "dot",
      size: 20,
      font: {
        size: 14,
        color: "#333333",
      },
      borderWidth: 2,
      shadow: false,
    },
    edges: {
      width: 2,
      color: { color: "#848484" },
      shadow: false,
      smooth: {
        type: "continuous",
      },
      arrows: {
        to: { enabled: true, scaleFactor: 1, type: "arrow" },
      },
      font: {
        size: 9,
        color: "#4B5563",
        // "top": o rótulo fica ao lado da aresta, não sobre ela nem sobre os
        // nós de pontas curtas.
        align: "top",
        strokeWidth: 3,
        strokeColor: "#ffffff",
      },
    },
    physics: {
      enabled: true,
      stabilization: { iterations: 100 },
      barnesHut: {
        gravitationalConstant: -3500,
        centralGravity: 0.3,
        springLength: 170,
        springConstant: 0.04,
        damping: 0.09,
      },
    },
    interaction: {
      hover: true,
      tooltipDelay: 200,
      hideEdgesOnDrag: false,
      hideNodesOnDrag: false,
    },
    layout: {
      improvedLayout: true,
    },
  };

  const API_URL = `${BACKEND_URL}/api/neo4j`;
  const legenda = legendaDoGrafo(graphData.nodes);

  const checkConnectionStatus = async () => {
    // Fora do escopo de F-8 de propósito: este endpoint decide o estado pelo
    // CORPO da resposta (`data.connected`), não pelo status HTTP — lê o JSON
    // mesmo quando `!response.ok`, porque é assim que mostra o aviso "Create
    // an Instance" no cenário em que o Neo4j está fora do ar (justamente o
    // caso que esta tela existe para cobrir). `httpGet` lança `ApiError` em
    // qualquer não-2xx e suprimiria esse aviso; migrar exigiria uma opção
    // nova em `services/http.js` (ex.: não lançar em erro), não só trocar a
    // chamada — deixado de fora deste lote.
    try {
      const response = await fetch(`${API_URL}/status`);
      const data = await response.json();

      setConnectionStatus(data.connected);
      setConnectionDetails(data);

      if (!data.connected) {
        addNotification({
          message: "Graph database not connected",
          type: "warning",
          description: (
            <span style={{ textAlign: "justify" }}>
              The Neo4j database of this portal is not reachable right now. If
              you run the portal with Docker, check that the Neo4j container is
              up and healthy (<code>docker compose ps</code>), then reload this
              page.
            </span>
          ),
        });
      }
    } catch (error) {
      console.error("Failed to check status:", error);
      setConnectionStatus(false);
      setConnectionDetails({
        connected: false,
        uri: "Unavailable",
        username: "Unavailable",
      });
    }
  };

  const carregarProjetos = async (entrada) => {
    if (!entrada) return;
    try {
      // D3: catálogo do que existe no banco, não filtrado por uid. Cada projeto
      // foi carregado com um uid próprio; filtrar pelo uid do navegador
      // esvaziava o seletor.
      const resp = await httpPost("/api/neo4j/query", { query: entrada.query });
      if (resp.success) setProjetos(resp.results || []);
    } catch (error) {
      console.error(error);
    }
  };

  useEffect(() => {
    const loadPredefinedQueries = async () => {
      try {
        const data = await httpGet("/api/neo4j/predefined-queries");
        if (data.success) {
          setPredefinedQueries(data.queries);
          await carregarProjetos(data.queries.projects_in_graph);
        }
      } catch (error) {
        console.error(error);
      }
    };

    checkConnectionStatus();
    loadPredefinedQueries();

    return () => {
      if (networkInstance.current) {
        networkInstance.current.destroy();
        networkInstance.current = null;
        networkContainerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const container = networkRef.current;
    const temNos = Boolean(graphData?.nodes?.length);

    // Destrói a rede quando não há o que desenhar, quando o cartão do grafo
    // saiu da tela (`container` nulo) ou quando ele foi remontado com outro
    // <div> (Gr-01). Sem isto a instância seguia presa ao <div> antigo.
    if (
      networkInstance.current &&
      (!temNos || !container || networkContainerRef.current !== container)
    ) {
      networkInstance.current.destroy();
      networkInstance.current = null;
      networkContainerRef.current = null;
      nodesDataSetRef.current = null;
      edgesDataSetRef.current = null;
    }
    if (!temNos) return;

    if (container) {
      const nodesArray = graphData.nodes.map((node) => {
          let label = node.label;
          const linhasDoTooltip = [[null, node.label]];

          if (node.properties && node.properties.name) {
            label = node.properties.name;
          }

          if (
            node.label === "Metadata" &&
            node.properties &&
            node.properties.value
          ) {
            try {
              const metadata = JSON.parse(node.properties.value);
              label = metadata.name || metadata.id || "Metadata";
              linhasDoTooltip.push(["ID", metadata.id || "N/A"]);
              linhasDoTooltip.push([
                "Organism",
                metadata.metadata?.annotations?.organism || "N/A",
              ]);
            } catch (e) {
              label = "Metadata";
              linhasDoTooltip.push(["Value", "[JSON too large]"]);
            }
          }

          if (node.properties) {
            Object.entries(node.properties)
              .filter(
                ([key, value]) =>
                  key !== "value" &&
                  typeof value === "string" &&
                  value.length < 50
              )
              .forEach(([key, value]) => linhasDoTooltip.push([key, value]));
          }

          // Nome completo no tooltip: o rótulo desenhado pode estar abreviado.
          if (label && label !== node.label && label.length > 28) {
            linhasDoTooltip.push(["Name", label]);
          }

          return {
            id: node.id,
            label: abreviarNome(label, 28),
            title: tooltipDeLinhas(linhasDoTooltip),
            properties: node.properties,
            originalLabel: node.label,
            ...estiloDoNo(node.label),
          };
        });

      const edgesArray = graphData.edges.map((edge) => ({
        id: edge.id,
        from: edge.from,
        to: edge.to,
        label: edge.label,
        title: tooltipDeLinhas([[null, `${edge.label} relationship`]]),
      }));

      if (!networkInstance.current) {
        // Primeira renderização: cria os DataSets e a instância do Network.
        const nodes = new DataSet(nodesArray);
        const edges = new DataSet(edgesArray);
        nodesDataSetRef.current = nodes;
        edgesDataSetRef.current = edges;

        networkInstance.current = new Network(
          container,
          { nodes, edges },
          networkOptions
        );
        networkContainerRef.current = container;
        fisicaLigadaRef.current = true;

        // Física desligada depois da primeira estabilização (Gr-06): com ela
        // sempre ligada o grafo não parava de se mexer e consumia CPU.
        networkInstance.current.on("stabilized", () => {
          if (!fisicaLigadaRef.current || !networkInstance.current) return;
          fisicaLigadaRef.current = false;
          networkInstance.current.setOptions({ physics: { enabled: false } });
          networkInstance.current.fit({ animation: false });
        });

        networkInstance.current.on("click", (params) => {
          if (params.nodes.length > 0) {
            const nodeId = params.nodes[0];
            const nodeData = graphDataRef.current.nodes.find(
              (n) => n.id === nodeId
            );
            if (nodeData) {
              setSelectedNode({
                ...nodeData,
                properties: nodeData.properties || {},
              });
            }
          } else {
            setSelectedNode(null);
          }
        });

        setTimeout(() => {
          if (networkInstance.current) {
            networkInstance.current.fit();
          }
        }, 100);
      } else {
        // Mudança de dado com a instância já viva: atualiza os DataSets em
        // vez de destruir e recriar o Network — preserva a física da
        // simulação e a posição que o usuário já tiver ajustado (M4.22).
        const nodes = nodesDataSetRef.current;
        const edges = edgesDataSetRef.current;

        const idsNovosNodes = new Set(nodesArray.map((n) => n.id));
        const idsRemovidosNodes = nodes
          .getIds()
          .filter((id) => !idsNovosNodes.has(id));
        if (idsRemovidosNodes.length > 0) nodes.remove(idsRemovidosNodes);
        nodes.update(nodesArray);

        const idsNovosEdges = new Set(edgesArray.map((e) => e.id));
        const idsRemovidosEdges = edges
          .getIds()
          .filter((id) => !idsNovosEdges.has(id));
        if (idsRemovidosEdges.length > 0) edges.remove(idsRemovidosEdges);
        edges.update(edgesArray);

        // Os nós novos precisam da física para se afastar; ela se desliga de
        // novo no próximo "stabilized".
        fisicaLigadaRef.current = true;
        networkInstance.current.setOptions({ physics: { enabled: true } });
      }
    }
    // `viewMode` e `serviceUnavailable` entram nas dependências porque são o que
    // monta e desmonta o cartão do grafo (e, com ele, o <div> da rede).
  }, [graphData, viewMode, serviceUnavailable]);

  const handleConnectionUpdate = async (values) => {
    setIsLoading(true);
    try {
      const data = await httpPost("/api/neo4j/connect", values);
      notification.success({ message: data.message });
      setIsConfigModalVisible(false);
      checkConnectionStatus();
    } catch (error) {
      notification.error({
        message: "Connection error",
        description: error.message,
      });
    } finally {
      setIsLoading(false);
    }
  };


  const executeQuery = async (query, isGraphQuery = false, parameters = null) => {
    if (!query.trim()) return;
    setIsLoading(true);
    setQueryResults(null);
    setSelectedNode(null);
    setServiceUnavailable(null);
    setDesenharTudo(false);

    // D3: consulta pronta por projeto já delimita por `Tree.project = $project`;
    // o filtro de uid por cima a esvaziava. A caixa livre mantém o filtro.
    const porProjeto = Boolean(parameters?.project);
    const { consulta: finalQuery, aplicado, motivo } = porProjeto
      ? { consulta: query, aplicado: false, motivo: "delimitada-por-projeto" }
      : injetarFiltroDeUid(query, userId);
    setConsultaEnviada({ texto: finalQuery, aplicado, motivo, uid: userId, parametros: parameters });
    // Não zera `graphData` aqui: fazia o efeito de render destruir a
    // instância de Network a cada nova consulta, antes mesmo da resposta
    // chegar — exatamente o padrão que o M4.22 elimina. Enquanto a consulta
    // está em voo o cartão do grafo continua montado, com a rotação de espera
    // por cima (Gr-01). O modo de exibição só muda quando a resposta chega
    // (Gr-05): um erro não pode deixar "0 Nodes, 0 Edges" como se fosse o
    // resultado da consulta.
    try {
      const endpoint = isGraphQuery ? "/api/neo4j/graph" : "/api/neo4j/query";
      // `httpPost` já injeta `X-User-ID` a partir do mesmo `localStorage` que
      // `userId` espelha (ver services/http.js) — não precisa repassar aqui.
      const data = await httpPost(
        endpoint,
        parameters ? { query: finalQuery, parameters } : { query: finalQuery },
      );
      if (data.success) {
        if (isGraphQuery) {
          setGraphData(data.data || { nodes: [], edges: [] });
        } else {
          setQueryResults(data.results);
        }
        setViewMode(isGraphQuery ? "graph" : "table");
      } else {
        throw new Error(data.detail || "The API response reported an error.");
      }
    } catch (error) {
      // `ApiError.isServiceUnavailable` é `status === 503` — o banner de
      // Neo4j indisponível (M4.23) que `erro503.test.jsx` cobre; qualquer
      // outro erro continua indo para o Modal genérico.
      if (error.isServiceUnavailable) {
        // Nenhuma consulta rodou: não há "consulta enviada" a mostrar.
        setConsultaEnviada(null);
        setServiceUnavailable({ message: error.message });
        return;
      }
      Modal.error({
        title: "Query error",
        content: error.message,
      });
    } finally {
      setIsLoading(false);
    }
  };

  const fitNetwork = () => networkInstance.current?.fit();
  // Gr-09: PNG do que está na tela (o canvas do vis-network), sobre fundo branco.
  const exportarPng = () => {
    const canvas = networkInstance.current?.canvas?.frame?.canvas;
    if (!canvas) {
      notification.warning({ message: "There is no graph to export yet." });
      return;
    }
    canvasComFundoBranco(canvas).toBlob((blob) => {
      if (!blob) {
        notification.error({ message: "The browser could not create the image." });
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = nomeDoPngDoGrafo(graphData.nodes.length, graphData.edges.length);
      link.style.display = "none";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 0);
    }, "image/png");
  };
  const zoomIn = () =>
    networkInstance.current?.moveTo({
      scale: networkInstance.current.getScale() * 1.2,
    });
  const zoomOut = () =>
    networkInstance.current?.moveTo({
      scale: networkInstance.current.getScale() * 0.8,
    });

  return (
    <>
      <Alert
        message="A quick way to explore the graph"
        description={
          <>
            This screen is a <b>simplified</b> way to query the{" "}
            <b>Neo4j</b> database of this portal. Queries run against that
            database only; see <b>Documentation</b> for the node and
            relationship types you can ask for.
          </>
        }
        type="info"
        showIcon
        closable
        style={{ marginBottom: 16, maxWidth: "725px" }}
      />

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={8}>
          <Card
            title="Graph Control Panel"
            style={{ marginBottom: 16 }}
            extra={
              <Space>
                <Button
                  type="primary"
                  icon={<ReadOutlined />}
                  onClick={showModal}
                >
                  Documentation
                </Button>
              </Space>
            }
          >
            <Paragraph>
              Status:{" "}
              <Tag
                icon={<DatabaseOutlined />}
                color={connectionStatus ? "success" : "error"}
              >
                {connectionStatus ? "Connected" : "Disconnected"}
              </Tag>
              <Popover
                content={
                  <div>
                    <p>
                      <strong>URI:</strong> {connectionDetails.uri}
                    </p>
                    <p>
                      <strong>User:</strong> {connectionDetails.username}
                    </p>
                  </div>
                }
                title="Connection Details"
              >
                <Button
                  shape="circle"
                  icon={<InfoCircleOutlined />}
                  size="small"
                  style={{ marginLeft: 8 }}
                />
              </Popover>
              {/* O formulário de conexão troca o banco de TODOS os usuários do
                  portal e não há perfil de administrador (DEC-004): só
                  aparece quando o portal está desconectado, que é quando
                  alguém precisa dele. */}
              {!connectionStatus && (
                <Button
                  shape="circle"
                  icon={<SettingOutlined />}
                  size="small"
                  style={{ marginLeft: 4 }}
                  aria-label="Connection settings"
                  onClick={() => setIsConfigModalVisible(true)}
                />
              )}
            </Paragraph>

            <Divider />
            <Paragraph strong>Custom Query</Paragraph>
            <TextArea
              rows={5}
              placeholder="MATCH (n) RETURN n LIMIT 25"
              value={customQuery}
              onChange={(e) => setCustomQuery(e.target.value)}
            />
            <Space style={{ marginTop: 16 }}>
              <Button
                type="primary"
                icon={isLoading ? <Spin /> : <PlayCircleOutlined />}
                onClick={() => executeQuery(customQuery, true)}
                disabled={isLoading || !customQuery.trim()}
              >
                View Graph
              </Button>
              <Button
                icon={isLoading ? <Spin /> : <PlayCircleOutlined />}
                onClick={() => executeQuery(customQuery, false)}
                disabled={isLoading || !customQuery.trim()}
              >
                View Results (Table)
              </Button>
            </Space>
          </Card>

          <Card title="Predefined Queries" style={{ heigh: "100%" }}>
            <div
              style={{
                minHeight: "300px",
                overflowY: "auto",
                paddingRight: "10px",
              }}
            >
              <Space direction="vertical" style={{ width: "100%", maxHeight: "400px" }}>
                <div>
                  <label htmlFor="projeto-consultas-prontas">
                    <Typography.Text strong>Project</Typography.Text>
                  </label>
                  <Select
                    id="projeto-consultas-prontas"
                    value={projeto || undefined}
                    onChange={(valor) => setProjeto(valor || "")}
                    placeholder="Select a project"
                    allowClear
                    showSearch
                    style={{ display: "block", width: "100%", marginTop: 4 }}
                    options={projetos.map((p) => ({
                      value: p.project,
                      label: `${p.project} (${p.trees} trees)`,
                    }))}
                  />
                  {!projeto && (
                    <Typography.Text type="secondary">Choose a project first</Typography.Text>
                  )}
                </div>
                {Object.entries(predefinedQueries)
                  .filter(([key]) => key !== "projects_in_graph")
                  .map(([key, query]) => {
                  const consultaPronta = query.query_projeto || query.query;
                  const parametros = query.query_projeto ? { project: projeto } : null;
                  const desabilitada = Boolean(query.query_projeto) && !projeto;
                  return (
                  <Card
                    key={key}
                    size="small"
                    hoverable={!desabilitada}
                    role="button"
                    aria-disabled={desabilitada}
                    onClick={() => {
                      if (desabilitada) return;
                      executeQuery(
                        consultaPronta,
                        query.type === "graph" ? true : false,
                        parametros
                      );
                      setCustomQuery(consultaPronta);
                    }}
                    style={{
                      cursor: desabilitada ? "not-allowed" : "pointer",
                      opacity: desabilitada ? 0.5 : 1,
                    }}
                  >
                    <Typography.Text strong>{query.name}</Typography.Text>
                    <Typography.Paragraph
                      type="secondary"
                      style={{ marginBottom: 0, marginTop: 4 }}
                    >
                      {query.description}
                    </Typography.Paragraph>
                  </Card>
                  );
                })}
              </Space>
            </div>
          </Card>
        </Col>

        <Col xs={24} lg={16}>
          {!isLoading && serviceUnavailable && (
            <Card style={{ height: "725px" }}>
              <div
                style={{
                  height: "100%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Alert
                  message="Neo4j unavailable"
                  description="The graph database could not be reached, so no query was run. This is not an empty result. Try again in a few moments."
                  type="warning"
                  showIcon
                  style={{ maxWidth: "500px" }}
                />
              </div>
            </Card>
          )}

          {consultaEnviada && !serviceUnavailable && viewMode !== "initial" && (
            <Card size="small" style={{ marginBottom: 16 }} aria-label="Query sent to the database">
              {consultaEnviada.aplicado && (
                <Alert
                  type="warning"
                  showIcon
                  message="A filter for this browser was added to your query"
                  description={
                    <>
                      The portal adds <code>uid = &apos;{consultaEnviada.uid}&apos;</code> to
                      queries on <b>Tree</b> and <b>Subtree</b> nodes, so only records
                      ingested from this browser match. Records loaded by another
                      browser or by a script do not appear, and an empty result may
                      only mean that. The query that was really sent is below.
                    </>
                  }
                  style={{ marginBottom: 12 }}
                />
              )}
              <Collapse
                ghost
                size="small"
                defaultActiveKey={consultaEnviada.aplicado || consultaEnviada.parametros ? ["consulta"] : []}
                items={[
                  {
                    key: "consulta",
                    label: "Query sent to the database",
                    children: (
                      <>
                        <pre
                          style={{
                            margin: 0,
                            whiteSpace: "pre-wrap",
                            wordBreak: "break-word",
                            fontSize: 13,
                          }}
                        >
                          {consultaEnviada.texto}
                        </pre>
                        {consultaEnviada.parametros && (
                          <p style={{ margin: "8px 0 0", fontSize: 13 }}>
                            Parameters: <code>{JSON.stringify(consultaEnviada.parametros)}</code>
                          </p>
                        )}
                      </>
                    ),
                  },
                ]}
              />
            </Card>
          )}

          {!isLoading && !serviceUnavailable && viewMode === "initial" && (
            <Card style={{ height: "725px" }}>
              <div
                style={{
                  height: "100%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Empty description="Run a query to view the graph or table" />
              </div>
            </Card>
          )}

          {isLoading && viewMode !== "graph" && (
            <Card style={{ height: "725px" }}>
              <div
                style={{
                  height: "100%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Spin size="large" />
              </div>
            </Card>
          )}

          {!serviceUnavailable && viewMode === "graph" && (
            <Card
              title="Graph Viewer"
              extra={
                <Space>
                  <Space>
                    <InfoCircleOutlined />
                    <Text type="warning" style={{ marginRight: 24 }}>
                      Select a node for more information
                    </Text>
                  </Space>
                  <Text>
                    {limitado.truncado
                      ? `${graphData.nodes.length} of ${limitado.totalDeNos} Nodes`
                      : `${(graphData.nodes || []).length} Nodes`}
                    ,{" "}
                    {limitado.truncado
                      ? `${graphData.edges.length} of ${limitado.totalDeArestas} Edges`
                      : `${(graphData.edges || []).length} Edges`}
                  </Text>
                  <Button
                    icon={<ZoomInOutlined />}
                    onClick={zoomIn}
                    disabled={!graphData.nodes || graphData.nodes.length === 0}
                  />
                  <Button
                    icon={<ZoomOutOutlined />}
                    onClick={zoomOut}
                    disabled={!graphData.nodes || graphData.nodes.length === 0}
                  />
                  <Button
                    icon={<FullscreenOutlined />}
                    onClick={fitNetwork}
                    disabled={!graphData.nodes || graphData.nodes.length === 0}
                    aria-label="Fit the graph in the view"
                  />
                  <Button
                    icon={<DownloadOutlined />}
                    onClick={exportarPng}
                    disabled={!graphData.nodes || graphData.nodes.length === 0}
                  >
                    PNG
                  </Button>
                </Space>
              }
              style={{ height: "auto" }}
            >
              {limitado.truncado && (
                <Alert
                  type="warning"
                  showIcon
                  style={{ marginBottom: 12 }}
                  message={`Only the first ${graphData.nodes.length} of ${limitado.totalDeNos} nodes are drawn`}
                  description="A graph this large can make the browser slow or unresponsive, depending on your machine. Edges to nodes that were left out are not drawn either. The counts above refer to what is on screen."
                  action={
                    <Button size="small" onClick={() => setDesenharTudo(true)}>
                      Draw all {limitado.totalDeNos} nodes
                    </Button>
                  }
                />
              )}
              {(graphData.nodes || []).length === 0 && (
                <Empty
                  description={
                    consultaEnviada?.aplicado
                      ? "The query returned no nodes. A filter for this browser was added to it (see above): records ingested elsewhere do not match."
                      : "The query returned no nodes."
                  }
                />
              )}
              {legenda.length > 0 && (
                <div
                  aria-label="Graph legend"
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: "4px 16px",
                    marginBottom: 8,
                  }}
                >
                  {legenda.map((item) => (
                    <Space key={item.rotulo} size={6}>
                      <span
                        aria-hidden="true"
                        style={{
                          display: "inline-block",
                          width: 14,
                          height: 14,
                          background: item.cor,
                          ...FORMAS_DA_LEGENDA[item.forma],
                        }}
                      />
                      <Text>
                        {item.rotulo} ({item.contagem})
                      </Text>
                    </Space>
                  ))}
                </div>
              )}
              <Spin spinning={isLoading}>
                <div style={{ height: "clamp(420px, 62vh, 640px)", width: "100%" }}>
                  <div
                    ref={networkRef}
                    style={{ height: "100%", width: "100%" }}
                  />
                </div>
              </Spin>
              {selectedNode && (
                <Card title="Selected Node" style={{ marginTop: 16 }}>
                  <Paragraph>
                    <strong>Type:</strong> <Tag>{selectedNode.label}</Tag>
                  </Paragraph>
                  <Paragraph>
                    <strong>ID:</strong> {selectedNode.id}
                  </Paragraph>
                  {selectedNode.properties && selectedNode.properties.name && (
                    <Paragraph>
                      <strong>Name:</strong> {selectedNode.properties.name}
                    </Paragraph>
                  )}
                  <Paragraph strong>Properties:</Paragraph>
                  <JsonViewer
                    data={selectedNode.properties || {}}
                    style={{ maxHeight: "300px", overflow: "auto" }}
                  />
                </Card>
              )}
            </Card>
          )}

          {!isLoading && !serviceUnavailable && viewMode === "table" && (
            <Card title="Query Results" style={{ height: "100%" }}>
              {queryResults && queryResults.length > 0 ? (
                <QueryResultTable results={queryResults} />
              ) : (
                <Empty
                  description={
                    consultaEnviada?.aplicado
                      ? "The query returned no results. A filter for this browser was added to it (see above): records ingested elsewhere do not match."
                      : "The query returned no results."
                  }
                />
              )}
            </Card>
          )}
        </Col>
      </Row>
      <Modal
        title="Cypher Queries Documentation"
        open={isModalVisible}
        onCancel={handleCancel}
        footer={null}
        width="90%"
        style={{ top: 20 }}
      >
        <PhylogeneticQueriesDocumentation />
      </Modal>

      <Modal
        title="Settings of Neo4j connection"
        open={isConfigModalVisible}
        onCancel={() => setIsConfigModalVisible(false)}
        footer={null}
        destroyOnClose
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={handleConnectionUpdate}
          initialValues={{
            uri: connectionDetails.uri,
            username: connectionDetails.username,
          }}
        >
          <Form.Item
            name="uri"
            label="URI of connection"
            rules={[{ required: true, message: "Please enter the URI" }]}
          >
            <Input placeholder="bolt://localhost:7687" />
          </Form.Item>
          <Form.Item
            name="username"
            label="User"
            rules={[{ required: true, message: "Please enter username" }]}
          >
            <Input placeholder="neo4j" />
          </Form.Item>
          <Form.Item
            name="password"
            label="Password"
            rules={[{ required: true, message: "Please enter password" }]}
          >
            <Input.Password placeholder="Password" />
          </Form.Item>
          <Form.Item>
            <Button type="primary" htmlType="submit" loading={isLoading} block>
              Connect
            </Button>
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
};

export default GraphVisualization;
