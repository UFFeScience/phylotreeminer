import { useState, useEffect, useCallback, useRef } from "react";
import {
  Card,
  Row,
  Col,
  Typography,
  Button,
  Space,
  Select,
  Input,
  Alert,
  Spin,
  Segmented,
} from "antd";
import {
  FilterOutlined,
  AppstoreOutlined,
  TableOutlined,
  PlusCircleOutlined,
} from "@ant-design/icons";

const { Title, Text } = Typography;
const { Option } = Select;
const { Search } = Input;

import { STATUS_MAP, VALID_STATUSES } from "../../constants/executionStatus";
import ProjectsCardsView from "./projectsCardsView";
import ProjectsTableView from "./projectsTableView";
import { useNavigate } from "react-router-dom";
import { httpPost, wsUrl } from "../../services/http";
import { fetchProjectsWithStatus } from "../../services/dataServices";

const ProjectGallery = ({ onProjectSelect }) => {
  const [projects, setProjects] = useState([]);
  const [progressData, setProgressData] = useState({});
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [viewMode, setViewMode] = useState("table");
  // Filtro/ordenação de coluna do Table, controlados aqui em vez de deixados
  // no estado interno do antd — sobrevive tanto ao polling de 30s quanto à
  // troca entre "Table view"/"Cards view", que desmontam ProjectsTableView.
  const [tableFilters, setTableFilters] = useState({});
  const [tableSorter, setTableSorter] = useState({});

  const navigate = useNavigate();

  const socketsRef = useRef({});

  const fetchJobsData = useCallback(async (isBackgroundRefresh = false) => {
    if (!isBackgroundRefresh) setIsLoading(true);
    try {
      let projectsData = await fetchProjectsWithStatus();

      if (projectsData.length > 0) {
        const projectNames = projectsData.map((p) => p.name);
        // Igual ao `detailsRes.ok ? ... : {}` de antes: os detalhes são um
        // extra (progresso/passo atual) — se essa chamada falhar, o resto da
        // tabela continua de pé em vez de quebrar a tela inteira.
        const detailsData = await httpPost("/projects/details", projectNames).catch(
          () => ({}),
        );

        projectsData = projectsData.map((p) => ({
          ...p,
          details: detailsData[p.name] || {
            input_file: null,
            current_step: null,
            progress: null,
            trees_built: 0,
          },
        }));
      }

      setProjects(projectsData);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      if (!isBackgroundRefresh) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchJobsData();
  }, [fetchJobsData]);

  useEffect(() => {
    const connect = (projectName) => {
      if (
        socketsRef.current[projectName] &&
        socketsRef.current[projectName].readyState < 2
      ) {
        return;
      }

      const socket = new WebSocket(wsUrl(`/ws/progress/${projectName}`));
      socketsRef.current[projectName] = socket;

      socket.onmessage = (event) => {
        const data = JSON.parse(event.data);

        if (data.type === "tqdm_update") {
          setProgressData((prevData) => ({
            ...prevData,
            [projectName]: data.payload.percentage,
          }));
        }

        if (
          data.type === "workflow_complete" ||
          data.type === "workflow_failed"
        ) {
          fetchJobsData();
          setProgressData((prevData) => {
            const newData = { ...prevData };
            delete newData[projectName];
            return newData;
          });
          socket.close();
        }
      };

      socket.onclose = () => {
        delete socketsRef.current[projectName];
      };

      socket.onerror = (err) => {
        console.error(`WebSocket error for ${projectName}:`, err);
        socket.close();
      };
    };

    projects.forEach((project) => {
      if (project.status === "running") {
        connect(project.name);
      }
    });

    return () => {
      Object.values(socketsRef.current).forEach((socket) => {
        if (socket.readyState === 1) {
          socket.close();
        }
      });
      socketsRef.current = {};
    };
  }, [projects, fetchJobsData]);

  useEffect(() => {
    const intervalId = setInterval(() => {
      // isBackgroundRefresh=true: sem isso, isLoading vira true a cada 30s e
      // a tabela é substituída por um spinner — desmonta o Table do antd, que
      // perde o estado interno de filtro/ordenação de coluna a cada ciclo.
      fetchJobsData(true);
    }, 30000);

    return () => clearInterval(intervalId);
  }, [fetchJobsData]);

  const statusMap = STATUS_MAP;

  const filteredProjects = projects
    .map((p) => ({
      ...p,
      // Durante a execução o WebSocket manda o percentual; fora dela, vale o
      // que o backend calculou — que é `null` quando indeterminado. `|| 0`
      // aqui transformava "não sei" em "0%", que era metade de D22.
      progress: progressData[p.name] ?? p.details?.progress ?? null,
    }))
    .filter(
      (p) =>
        p.name.toLowerCase().includes(searchTerm.toLowerCase()) &&
        (statusFilter === "all" || p.status === statusFilter)
    );

  return (
    <div>
      <Title level={3}>Recent Projects</Title>
      <Card style={{ marginBottom: 24 }}>
        <Space direction="vertical" style={{ width: "100%" }} size="middle">
          <Row justify="space-between" align="middle" gutter={[16, 16]}>
            <Col flex="auto">
              <Search
                placeholder="Search by project name..."
                onChange={(e) => setSearchTerm(e.target.value)}
                allowClear
              />
            </Col>
            <Col>
              <Space>
                <FilterOutlined />
                <Select
                  defaultValue="all"
                  style={{ width: 150 }}
                  onChange={(value) => setStatusFilter(value)}
                >
                  <Option value="all">All</Option>
                  {VALID_STATUSES.map((estado) => (
                    <Option key={estado} value={estado}>
                      {STATUS_MAP[estado].text}
                    </Option>
                  ))}
                </Select>
              </Space>
            </Col>
            <Col>
              <Segmented
                options={[
                  {
                    label: "Table view",
                    value: "table",
                    icon: <TableOutlined />,
                  },
                  {
                    label: "Cards view",
                    value: "cards",
                    icon: <AppstoreOutlined />,
                  },
                ]}
                value={viewMode}
                onChange={setViewMode}
              />
            </Col>
            <Button
              color="default"
              variant="dashed"
              icon={<PlusCircleOutlined />}
              onClick={() => {
                navigate("/workflow");
              }}
            >
              Create Project
            </Button>
          </Row>
        </Space>
      </Card>
      {isLoading && (
        <div style={{ textAlign: "center", padding: 50 }}>
          <Spin size="large" />
        </div>
      )}
      {error && (
        <Alert message="Error" description={error} type="error" showIcon />
      )}
      {!isLoading &&
        !error &&
        (viewMode === "cards" ? (
          <ProjectsCardsView
            projects={filteredProjects}
            statusMap={statusMap}
            onProjectSelect={onProjectSelect}
            progressData={progressData}
          />
        ) : (
          <ProjectsTableView
            projects={filteredProjects}
            statusMap={statusMap}
            onProjectSelect={onProjectSelect}
            progressData={progressData}
            onRefresh={fetchJobsData}
            columnFilters={tableFilters}
            columnSorter={tableSorter}
            onColumnStateChange={(filters, sorter) => {
              setTableFilters(filters);
              setTableSorter(sorter);
            }}
          />
        ))}
    </div>
  );
};

export default ProjectGallery;
