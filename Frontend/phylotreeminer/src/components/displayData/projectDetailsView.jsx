import React, { useState, useEffect, useRef } from "react";
import { Button, Card, Col, Row, Typography, Collapse } from "antd";
import {
  ApartmentOutlined,
  AuditOutlined,
  BarChartOutlined,
  SwapOutlined,
} from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import ProjectExplorer from "../displayData/projectExplorer";

const { Title, Text } = Typography;

/**
 * Cartões de ação do detalhe do projeto (P1-1, P-03): o detalhe era só um
 * explorador de arquivos, e o Deep Analysis e a comparação só existiam dentro
 * de `out/Trees` — o biólogo precisava saber o caminho.
 */
const CartaoDeAcao = ({ icone, titulo, descricao, aoAbrir }) => (
  <Card
    size="small"
    hoverable
    role="button"
    tabIndex={0}
    aria-label={`${titulo}: ${descricao}`}
    onClick={aoAbrir}
    onKeyDown={(e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        aoAbrir();
      }
    }}
    style={{ height: "100%" }}
  >
    <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
      <span style={{ fontSize: 24, color: "#0958D9", lineHeight: 1 }}>{icone}</span>
      <div>
        <Text strong>{titulo}</Text>
        <br />
        <Text type="secondary" style={{ fontSize: 13 }}>
          {descricao}
        </Text>
      </div>
    </div>
  </Card>
);

const ProjectDetailView = ({ projectName, onBack }) => {
  const [logs, setLogs] = useState([]);
  const logContainerRef = useRef(null);
  const [comando, setComando] = useState(null);
  const navigate = useNavigate();
  const pedir = (tipo) => setComando((c) => ({ tipo, n: (c?.n ?? 0) + 1 }));

  useEffect(() => {
    if (logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [logs]);

  const logColorMap = {
    INFO: "white",
    WARNING: "#faad14",
    ERROR: "#f5222d",
    RAW: "#8c8c8c",
  };

  return (
    <div>
      <Button onClick={onBack} style={{ marginBottom: 24 }}>
        ← Return to Project Gallery
      </Button>
      <Title level={3}>Project Details: {projectName}</Title>
      <Button
        type="primary"
        style={{ marginBottom: 16 }}
        onClick={() => navigate(`/analysis?project=${encodeURIComponent(projectName)}`)}
      >
        Open results
      </Button>
      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        <Col xs={24} sm={12} xl={6}>
          <CartaoDeAcao
            icone={<ApartmentOutlined />}
            titulo="Trees"
            descricao="Open the inferred trees of this project."
            aoAbrir={() => pedir("trees")}
          />
        </Col>
        <Col xs={24} sm={12} xl={6}>
          <CartaoDeAcao
            icone={<BarChartOutlined />}
            titulo="Deep Analysis"
            descricao="FPMax patterns, bootstrap × methodological support, divergence dates, sequences."
            aoAbrir={() => pedir("deep")}
          />
        </Col>
        <Col xs={24} sm={12} xl={6}>
          <CartaoDeAcao
            icone={<SwapOutlined />}
            titulo="Compare trees"
            descricao="Pick two trees and see which clades differ."
            aoAbrir={() => pedir("compare")}
          />
        </Col>
        <Col xs={24} sm={12} xl={6}>
          <CartaoDeAcao
            icone={<AuditOutlined />}
            titulo="Provenance"
            descricao="Versions, seeds, tools and checksums of the run."
            aoAbrir={() => navigate(`/provenance?project=${encodeURIComponent(projectName)}`)}
          />
        </Col>
      </Row>
      <Row gutter={24} justify="center" align="middle">
        <Col xs={24} md={10}>
          <Title level={4}>File Explorer</Title>
          <ProjectExplorer initialProjectName={projectName} comando={comando} />
        </Col>

      </Row>
    </div>
  );
};

export default ProjectDetailView;
