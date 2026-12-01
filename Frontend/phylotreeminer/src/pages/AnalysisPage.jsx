import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Layout, Row, Col, Card, Typography, Upload, Button, Tabs, List, Empty, Alert, Input } from "antd";
import {
  ExperimentOutlined,
  ShareAltOutlined,
  InboxOutlined,
} from "@ant-design/icons";

import PhylogeneticTreeViewer from "../components/analysis/PhylogeneticTreeViewer";
import MSAViewer from "../components/analysis/MSAViewer";
import InsightsPanelAntd from "../components/analysis/InsightsPanelAntd";
import GraphVisualization from "../components/analysis/GraphVisualization";

import DeepAnalysis from "../components/analysis/DeepAnalysis";
import { fetchNcbiInfo, fetchProjectsWithStatus } from "../services/dataServices";
import CQLExecutor from "../components/CQLExecutor";
import { abreviarNome } from "../utils/abreviarNome";
import { formatarDataHora } from "../utils/formatarData";

const { Content } = Layout;
const { Title } = Typography;
const { Dragger } = Upload;

/** Projetos concluídos como ligações para `/analysis?project=<nome>`. */
export const ListaDeResultados = () => {
  const { data: projetos = [], isError, isLoading } = useQuery({
    queryKey: ["projects"],
    queryFn: fetchProjectsWithStatus,
  });
  const [busca, setBusca] = useState("");
  // Do mais recente para o mais antigo (`last_modified` do `GET /projects`);
  // projeto sem data vai para o fim. A busca é por trecho do nome.
  const concluidos = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return projetos
      .filter((p) => p.status === "completed")
      .filter((p) => !termo || p.name.toLowerCase().includes(termo))
      .sort((a, b) => {
        const ta = Date.parse(a.last_modified) || 0;
        const tb = Date.parse(b.last_modified) || 0;
        return tb - ta || a.name.localeCompare(b.name);
      });
  }, [projetos, busca]);

  return (
    <Card title="Completed projects" style={{ marginBottom: 24 }}>
      {isError ? (
        <Alert type="warning" showIcon message="The project list is unavailable right now." />
      ) : (
        <>
        <Input.Search
          allowClear
          placeholder="Search by project name"
          aria-label="Search completed projects"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          style={{ marginBottom: 12, maxWidth: 420 }}
        />
        <List
          loading={isLoading}
          dataSource={concluidos}
          locale={{ emptyText: <Empty description="No completed projects yet." /> }}
          renderItem={(p) => (
            <List.Item>
              <Link
                to={`/analysis?project=${encodeURIComponent(p.name)}`}
                title={p.name}
              >
                {abreviarNome(p.name, 48)}
              </Link>
              <span style={{ color: "#8c8c8c", fontSize: 13 }}>{formatarDataHora(p.last_modified)}</span>
            </List.Item>
          )}
        />
        </>
      )}
    </Card>
  );
};

const AnalysisPage = () => {
  const [searchParams] = useSearchParams();
  const projeto = searchParams.get("project");
  const [selectedFile, setSelectedFile] = useState(null);
  const [selectedNode, setSelectedNode] = useState(null);
  const [insights, setInsights] = useState(null);
  const [isLoading, setIsLoading] = useState(false);

  const processFile = (file) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const content = e.target.result;
      const extension = file.name.split(".").pop().toLowerCase();
      let type;

      if (["nwk", "newick", "nexus", "tree", "tre"].includes(extension)) {
        type = "tree";
      } else if (["fasta", "fa", "fas", "aln", "clustal"].includes(extension)) {
        type = "alignment";
      } else if (["cql"].includes(extension)) {
        type = "cql";
      } else {
        alert("File type not supported for this view.");
        return;
      }

      setSelectedFile({
        name: file.name,
        content: content,
        type: type,
      });
    };
    reader.readAsText(file);
  };

  const draggerProps = {
    name: "file",
    multiple: false,
    accept: ".nexus,.nwk,.newick,.tree,.fasta,.fa,.fas,.aln,.clustal,.cql",
    beforeUpload: (file) => {
      processFile(file);
      return false;
    },
    onDrop: (e) => {
      if (e.dataTransfer.files.length > 0) {
        processFile(e.dataTransfer.files[0]);
      }
    },
  };

  const handleNodeClick = async (nodeData) => {
    setSelectedNode(nodeData);
    if (!nodeData.name || nodeData.name.toLowerCase().includes("inner")) {
      setInsights(null);
      return;
    }

    setIsLoading(true);
    try {
      const data = await fetchNcbiInfo(nodeData.name);
      setInsights(data);
    } catch (error) {
      console.error("Failed to fetch NCBI information:", error);
      setInsights(null);
    } finally {
      setIsLoading(false);
    }
  };

  const renderViewer = () => {
    if (!selectedFile) {
      return (
        <Dragger {...draggerProps} style={{ padding: "20px" }}>
          <p className="ant-upload-drag-icon">
            <InboxOutlined />
          </p>
          <p className="ant-upload-text">Click or drag a file into this area</p>
          <p className="ant-upload-hint">
            Support for tree (.nexus, .nwk) and alignment (.fasta, .aln) and CQL files.
          </p>
        </Dragger>
      );
    }

    if (selectedFile.type === "tree") {
      return (
        <PhylogeneticTreeViewer
          data={selectedFile.content}
          onNodeClick={handleNodeClick}
        />
      );
    }

    if (selectedFile.type === "alignment") {
      return (
        <MSAViewer
          data={selectedFile.content}
          onSequenceSelect={(seq) => console.log("Selected seq:", seq)}
        />
      );
    }

    if (selectedFile.type === "cql") {
      return (
        <CQLExecutor
          fileContent={selectedFile.content}
          fileName={selectedFile.name}
          onClose={() => setSelectedFile(null)}
        />
      );
    }
  };

  const tabItems = [
    {
      key: "phylogenetic",
      label: (
        <>
          <ExperimentOutlined /> Phylogenetic Analysis
        </>
      ),
      children: (
        <Row gutter={[16, 16]}>
          <Col xs={24} lg={18} style={{ display: "flex" }}>
            <Card
              style={{ width: "100%" }}
              extra={
                selectedFile && (
                  <Button onClick={() => setSelectedFile(null)}>
                    Upload New File
                  </Button>
                )
              }
            >
              <div style={{ height: "65vh",overflow: 'auto' }}>{renderViewer()}</div>
            </Card>
          </Col>
          <Col xs={24} lg={6}>
            <InsightsPanelAntd
              selectedNode={selectedNode}
              insights={insights}
              isLoading={isLoading}
            />
          </Col>
        </Row>
      ),
    },
    {
      key: "graph",
      label: (
        <>
          <ShareAltOutlined /> Graph Visualization
        </>
      ),
      children: <GraphVisualization />,
    },
  ];

  // Mesmo conteúdo do "Deep Analysis" do explorador, agora em página própria
  // (sem modal): o componente só precisa do nome do projeto.
  if (projeto) {
    return (
      <Layout>
        <Content
          style={{ padding: "24px", backgroundColor: "#ffffff", borderRadius: 8 }}
        >
          <Link to="/analysis">← All results</Link>
          <Title level={3}>Results: {projeto}</Title>
          <DeepAnalysis projectName={projeto} />
        </Content>
      </Layout>
    );
  }

  return (
    <Layout>
      <Content
        style={{ padding: "24px", backgroundColor: "#ffffff", borderRadius: 8 }}
      >
        <Title level={3}>Analysis Panel</Title>
        <ListaDeResultados />
        <Tabs defaultActiveKey="phylogenetic" items={tabItems} />
      </Content>
    </Layout>
  );
};

export default AnalysisPage;
