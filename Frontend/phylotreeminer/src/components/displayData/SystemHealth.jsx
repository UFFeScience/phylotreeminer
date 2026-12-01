import React, { useState, useEffect } from "react";
import {
  Card,
  Row,
  Col,
  Statistic,
  Table,
  Tag,
  Progress,
  Alert,
  Button,
  Space,
  Typography,
  Spin,
  Divider,
  List,
  Badge,
  Flex,
} from "antd";
import {
  DashboardOutlined,
  ProjectOutlined,
  FileTextOutlined,
  SyncOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  ClockCircleOutlined,
  MinusCircleOutlined,
} from "@ant-design/icons";
import { httpGet } from "../../services/http";
import { STATUS_MAP } from "../../constants/executionStatus";
import { formatarDataHora, formatarHora } from "../../utils/formatarData";

const { Title, Text } = Typography;

const SystemHealth = () => {
  const [healthData, setHealthData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchHealthData = async () => {
    try {
      setLoading(true);
      const data = await httpGet("/api/system/health");
      setHealthData(data);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHealthData();

    const interval = setInterval(fetchHealthData, 30000);
    return () => clearInterval(interval);
  }, []);

  // `status` vem direto de `resolver_estado` (DEC pendente — achado da
  // revisao do BMC de 2026-10-16): este componente filtrava por um campo que
  // o backend nunca devolvia, então "Completed"/"Failed"/"Idle" ficavam
  // sempre zerados. `STATUS_MAP` é a mesma fonte única que `ProvenanceView`
  // usa — reusar em vez de reinventar cor/ícone/texto por estado aqui.
  const columns = [
    {
      title: "Project",
      dataIndex: "name",
      key: "name",
      render: (text) => <Text strong>{text}</Text>,
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: (status) => {
        const info = STATUS_MAP[status] || STATUS_MAP.unknown;
        return (
          <Tag color={info.color} icon={info.icon}>
            {info.text}
          </Tag>
        );
      },
    },
    {
      title: "Logs",
      dataIndex: "log_files",
      key: "logs",
      render: (files) => (
        <Text type="secondary">{files?.length || 0} file(s)</Text>
      ),
    },
    {
      title: "Last Modified",
      dataIndex: "log_modified",
      key: "modified",
      render: (date) => (date ? formatarDataHora(date) : "N/A"),
    },
    {
      title: "Actions",
      key: "actions",
      render: (_, record) => (
        <Space>
          <Button
            size="small"
            icon={<FileTextOutlined />}
            disabled={!record.has_outputs}
          >
            View Logs
          </Button>
        </Space>
      ),
    },
  ];

  if (loading && !healthData) {
    return (
      <div style={{ textAlign: "center", padding: "50px" }}>
        <Spin size="large" />
        <div style={{ marginTop: 16 }}>Loading system status...</div>
      </div>
    );
  }

  if (error) {
    return (
      <Alert
        message="Error"
        description={error}
        type="error"
        action={
          <Button size="small" onClick={fetchHealthData}>
            Try again
          </Button>
        }
      />
    );
  }

  const tableData = healthData
    ? Object.entries(healthData.projects_status || {}).map(
        ([name, status]) => ({
          key: name,
          name,
          ...status,
        })
      )
    : [];

  const runningCount = tableData.filter((item) => item.process_running).length;
  const completedCount = tableData.filter(
    (item) => item.status === "completed"
  ).length;
  const failedCount = tableData.filter(
    (item) => item.status === "failed"
  ).length;
  // `idle` não existe mais em `ESTADOS` (D22 o separou em `interrupted` e
  // `never_run`) — o cartão mostra `interrupted`, o mais acionável dos dois.
  const interruptedCount = tableData.filter(
    (item) => item.status === "interrupted"
  ).length;
  // Os cinco estados somam o total: antes `never_run` ficava fora dos cartões
  // e 0 + 19 + 0 + 2 não fechava com os 22 projetos (E-04).
  const neverRunCount = tableData.filter(
    (item) => item.status === "never_run"
  ).length;

  return (
    <div style={{ padding: "24px" }}>
      <Row gutter={[16, 16]}>
        <Col span={24}>
          <Flex horizontal justify="space-between">
            <Title level={2}>
              <DashboardOutlined /> System Health (Alpha)
            </Title>
            <Flex vertical>
              <Button
                icon={<SyncOutlined />}
                onClick={fetchHealthData}
                loading={loading}
                style={{ width: "260px", marginBottom: "8px" }}
              >
                Refresh
              </Button>
              <Text type="secondary">
                Last updated:{" "}
                {healthData?.timestamp
                  ? formatarDataHora(healthData.timestamp)
                  : "N/A"}
              </Text>
            </Flex>
          </Flex>
        </Col>

        <Col flex="1 1 180px">
          <Card>
            <Statistic
              title="Running Projects"
              value={runningCount}
              valueStyle={{ color: "#1890ff" }}
              prefix={<SyncOutlined spin />}
            />
          </Card>
        </Col>
        <Col flex="1 1 180px">
          <Card>
            <Statistic
              title="Completed Projects"
              value={completedCount}
              valueStyle={{ color: "#52c41a" }}
              prefix={<CheckCircleOutlined />}
            />
          </Card>
        </Col>
        <Col flex="1 1 180px">
          <Card>
            <Statistic
              title="Failed Projects"
              value={failedCount}
              valueStyle={{ color: "#ff4d4f" }}
              prefix={<CloseCircleOutlined />}
            />
          </Card>
        </Col>
        <Col flex="1 1 180px">
          <Card>
            <Statistic
              title="Interrupted Projects"
              value={interruptedCount}
              valueStyle={{ color: "#d9d9d9" }}
              prefix={<ClockCircleOutlined />}
            />
          </Card>
        </Col>
        <Col flex="1 1 180px">
          <Card>
            <Statistic
              title="Never Run Projects"
              value={neverRunCount}
              valueStyle={{ color: "#8c8c8c" }}
              prefix={<MinusCircleOutlined />}
            />
          </Card>
        </Col>

        {runningCount > 0 && (
          <Col span={24}>
            <Card
              title={
                <Space>
                  <SyncOutlined spin />
                  <span>Running Workflows</span>
                  <Badge count={runningCount} showZero={false} />
                </Space>
              }
              type="inner"
            >
              <List
                dataSource={tableData.filter((item) => item.process_running)}
                renderItem={(item) => (
                  <List.Item>
                    <List.Item.Meta
                      avatar={
                        <SyncOutlined spin style={{ color: "#1890ff" }} />
                      }
                      title={item.name}
                      description={
                        <Space direction="vertical" size="small">
                          <Text>PID: {item.pid || "N/A"}</Text>
                          <Text type="secondary">
                            Logs: {item.log_files?.length || 0} file(s)
                          </Text>
                        </Space>
                      }
                    />
                    
                  </List.Item>
                )}
              />
            </Card>
          </Col>
        )}

        <Col span={24}>
          <Card
            title={
              <Space>
                <ProjectOutlined />
                <span>All Projects</span>
                <Badge count={tableData.length} showZero />
              </Space>
            }
          >
            <Table
              columns={columns}
              dataSource={tableData}
              pagination={{ pageSize: 10 }}
              scroll={{ x: 800 }}
              expandable={{
                expandedRowRender: (record) => (
                  <div style={{ margin: 0 }}>
                    <Text strong>Details:</Text>
                    <Divider style={{ margin: "8px 0" }} />
                    <Space direction="vertical">
                      <Text>Exists: {record.exists ? "Yes" : "No"}</Text>
                      <Text>
                        Has outputs: {record.has_outputs ? "Yes" : "No"}
                      </Text>
                      <Text>
                        Process running: {record.process_running ? "Yes" : "No"}
                      </Text>
                      {record.latest_log && (
                        <Text>Main log: {record.latest_log}</Text>
                      )}
                      {record.log_size && (
                        <Text>
                          Log size: {(record.log_size / 1024).toFixed(2)} KB
                        </Text>
                      )}
                    </Space>
                  </div>
                ),
                rowExpandable: (record) => record.has_outputs,
              }}
            />
          </Card>
        </Col>

        <Col span={24}>
          <Card title="System Information">
            <Row gutter={16}>
              <Col span={8}>
                <Statistic
                  title="Active Workflows"
                  value={healthData?.running_workflows?.length || 0}
                  prefix={<SyncOutlined />}
                />
              </Col>
              <Col span={8}>
                <Statistic
                  title="Total Projects"
                  value={tableData.length}
                  prefix={<ProjectOutlined />}
                />
              </Col>
              <Col span={8}>
                <Statistic
                  title="Server Time"
                  value={
                    healthData?.timestamp
                      ? formatarHora(healthData.timestamp)
                      : "N/A"
                  }
                  prefix={<ClockCircleOutlined />}
                />
              </Col>
            </Row>
          </Card>
        </Col>
      </Row>
    </div>
  );
};

export default SystemHealth;
