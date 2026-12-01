import React, { useState, useRef, useEffect } from "react";
import {
  Card,
  Button,
  Upload,
  message,
  Alert,
  Space,
  Typography,
  Progress,
  Row,
  Col,
  Statistic,
  Tag,
  List,
  Collapse,
  Tooltip,
  Input,
} from "antd";
import {
  PlayCircleOutlined,
  RedoOutlined,
  FileTextOutlined,
  CloseOutlined,
  UploadOutlined,
  PauseOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  LoadingOutlined,
} from "@ant-design/icons";
import { useNotification } from "../contexts/NotificationContext";
import { useUser } from "../contexts/UserContext";
import { useNavigate } from "react-router-dom";
import { httpPost } from "../services/http";

const { Title, Text } = Typography;
const { Dragger } = Upload;
const { Panel } = Collapse;

const CQLExecutor = ({
  fileContent: initialContent,
  fileName: initialName,
  projectName = null,
  onClose,
  truncated = false,
  totalBytes = null,
  previewBytes = null,
}) => {
  const [editedCommands, setEditedCommands] = useState({});
  const [fileContent, setFileContent] = useState("");
  const [fileName, setFileName] = useState("");
  const [isExecuting, setIsExecuting] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [executionResult, setExecutionResult] = useState(null);
  const [currentNotificationId, setCurrentNotificationId] = useState(null);
  const [executionStats, setExecutionStats] = useState({
    totalBlocks: 0,
    completedBlocks: 0,
    successfulBlocks: 0,
    failedBlocks: 0,
    progress: 0,
    currentBlock: 0,
    status: "idle",
  });
  const [executionConfig] = useState({
    delayBetweenCommands: 100,
  });
  const [cqlBlocks, setCqlBlocks] = useState([]);
  const [executionDetails, setExecutionDetails] = useState([]);
  // M4.23: banner de "Neo4j fora do ar" — distinto do erro genérico de comando,
  // preenchido a partir do corpo 503 devolvido por /api/cql/execute[-batch].
  const [neo4jUnavailable, setNeo4jUnavailable] = useState(null);
  const { userId } = useUser();
  const navigate = useNavigate();
  const abortControllerRef = useRef(null);
  const executionQueueRef = useRef([]);
  const currentIndexRef = useRef(0);
  const isMountedRef = useRef(true);
  const executionStateRef = useRef({
    isExecuting: false,
    isPaused: false,
  });
  // Correção: executeNextCommand se rechama via setTimeout referenciando a
  // si mesma (closure da própria função), então nunca vê os re-renders
  // seguintes — o `executionStats` fechado nessa cadeia fica travado no
  // valor de quando a execução começou. finishExecution/notificação final
  // liam esse `executionStats` direto e mostravam sucesso/falha zerados ou
  // desatualizados. O ref é atualizado de forma síncrona junto de todo
  // `setExecutionStats`, então sempre reflete o valor real mais recente,
  // independentemente de qual closure o está lendo.
  const executionStatsRef = useRef(executionStats);
  const { addNotification, removeNotification, updateNotification } =
    useNotification();

  // Substitui todo `setExecutionStats` direto: mantém executionStatsRef
  // sincronizado no mesmo instante, para leitura confiável fora de render
  // (dentro de closures de fetch/setTimeout, onde o estado do React pode
  // estar desatualizado).
  const updateExecutionStats = (updater) => {
    setExecutionStats((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      executionStatsRef.current = next;
      return next;
    });
  };

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      cleanupResources();
    };
  }, []);

  useEffect(() => {
    executionStateRef.current = {
      isExecuting,
      isPaused,
    };
  }, [isExecuting, isPaused]);

  useEffect(() => {
    console.log("📊 Current state:", {
      fileName,
      fileContentLength: fileContent?.length,
      cqlBlocksLength: cqlBlocks.length,
      isExecuting,
      isPaused,
    });
  }, [fileName, fileContent, cqlBlocks, isExecuting, isPaused]);

  useEffect(() => {
    if (initialContent) {
      setFileContent(initialContent);
      processCQLContent(initialContent);
      setFileName(initialName);
    }
  }, [initialContent, initialName]);

  const debugCQLBlock = (block, index) => {
    console.log(`🔍 Debug Block ${index + 1}:`, {
      length: block.length,
      hasSingleQuotes: (block.match(/'/g) || []).length,
      hasDoubleQuotes: (block.match(/"/g) || []).length,
      first100Chars: block.substring(0, 100),
      last50Chars: block.substring(block.length - 50),
    });
  };

  const processCQLContent = (content) => {
    const blocks = parseCQLBlocks(content);
    setCqlBlocks(blocks);

    console.log(`Parsed blocks: ${blocks.length} commands found`);

    updateExecutionStats((prev) => ({
      ...prev,
      totalBlocks: blocks.length,
      currentBlock: 0,
      progress: 0,
    }));

    const details = blocks.map((block, index) => ({
      index,
      command: block,
      status: "pending",
      result: null,
      error: null,
      timestamp: null,
    }));
    setExecutionDetails(details);
  };

  const retryCommand = async (commandIndex, customCommand = null) => {
    if (isExecuting) {
      message.warning("Cannot retry while batch execution is in progress");
      return;
    }

    const commandToExecute = customCommand || cqlBlocks[commandIndex];

    setExecutionDetails((prev) =>
      prev.map((detail, idx) =>
        idx === commandIndex
          ? { ...detail, status: "executing", error: null, result: null }
          : detail,
      ),
    );

    try {
      const result = await httpPost("/api/cql/execute", {
        query: commandToExecute,
        parameters: {},
        user_id: userId,
      });

      setNeo4jUnavailable(null);

      setCqlBlocks((prev) => {
        const newBlocks = [...prev];
        newBlocks[commandIndex] = commandToExecute;
        return newBlocks;
      });

      setExecutionDetails((prev) =>
        prev.map((detail, idx) =>
          idx === commandIndex
            ? {
                ...detail,
                command: commandToExecute,
                status: "success",
                result: result,
                timestamp: new Date(),
              }
            : detail,
        ),
      );

      updateExecutionStats((prev) => ({
        ...prev,
        successfulBlocks: prev.successfulBlocks + 1,
        failedBlocks: prev.failedBlocks - 1,
      }));

      setEditedCommands((prev) => {
        const newState = { ...prev };
        delete newState[commandIndex];
        return newState;
      });

      message.success(`Command ${commandIndex + 1} executed successfully`);
    } catch (error) {
      console.error(`Retry failed for command ${commandIndex + 1}:`, error);

      // `httpPost` já lança `ApiError`; `isServiceUnavailable` é `status === 503`
      // (era `err.isNeo4jUnavailable` marcado manualmente antes do F-8).
      if (error.isServiceUnavailable) {
        setNeo4jUnavailable({
          message: error.message || "Neo4j is unavailable right now.",
        });
      }

      setExecutionDetails((prev) =>
        prev.map((detail, idx) =>
          idx === commandIndex
            ? {
                ...detail,
                status: "error",
                error: error.message,
                timestamp: new Date(),
              }
            : detail,
        ),
      );

      message.error(`Retry failed for command ${commandIndex + 1}`);
    }
  };

  const handleCommandEdit = (index, value) => {
    setEditedCommands((prev) => ({ ...prev, [index]: value }));
  };

  const parseCQLBlocks = (content) => {
    if (!content) return [];

    const cleanedContent = content
      .replace(/\/\/.*$/gm, "")
      .replace(/\/\*[\s\S]*?\*\//g, "");

    const blocks = [];
    let currentBlock = "";
    let inSingleQuote = false;
    let inDoubleQuote = false;
    let isEscaped = false;

    for (let i = 0; i < cleanedContent.length; i++) {
      const char = cleanedContent[i];
      currentBlock += char;

      if (isEscaped) {
        isEscaped = false;
        continue;
      }

      if (char === "\\") {
        isEscaped = true;
        continue;
      }

      if (char === "'" && !inDoubleQuote) {
        inSingleQuote = !inSingleQuote;
      } else if (char === '"' && !inSingleQuote) {
        inDoubleQuote = !inDoubleQuote;
      } else if (char === ";" && !inSingleQuote && !inDoubleQuote) {
        const block = currentBlock.trim();
        if (block.length > 0) {
          blocks.push(block);
        }
        currentBlock = "";
      }
    }

    const lastBlock = currentBlock.trim();
    if (lastBlock.length > 0) {
      blocks.push(lastBlock);
    }

    console.log(`Parsed ${blocks.length} CQL blocks (smart parser)`);
    return blocks;
  };

  const cleanupResources = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    if (currentNotificationId) {
      removeNotification(currentNotificationId);
      setCurrentNotificationId(null);
    }
    setIsExecuting(false);
    setIsPaused(false);
    executionStateRef.current = {
      isExecuting: false,
      isPaused: false,
    };
  };

  const executeCQL = async () => {
    if (!fileName && !projectName) {
      message.warning("No file or project selected!");
      return;
    }

    if (cqlBlocks.length === 0) {
      message.warning("No CQL commands to execute!");
      return;
    }

    await executeCQLDirect();
  };

  const executeCQLDirect = async () => {
    if (!fileName && !projectName) {
      message.warning("No file or project selected!");
      return;
    }

    if (cqlBlocks.length === 0) {
      message.warning("No CQL commands to execute!");
      return;
    }

    console.log("🚀 STARTING CQL EXECUTION");

    setExecutionResult(null);
    setIsPaused(false);

    executionStateRef.current = {
      isExecuting: true,
      isPaused: false,
    };

    setIsExecuting(true);

    updateExecutionStats({
      totalBlocks: cqlBlocks.length,
      completedBlocks: 0,
      successfulBlocks: 0,
      failedBlocks: 0,
      progress: 0,
      currentBlock: 0,
      status: "executing",
    });

    const notificationId = addNotification({
      type: "info",
      message: "Starting CQL Execution",
      description: `Processing ${cqlBlocks.length} commands...`,
      duration: 0,
      showProgress: false,
      progress: 0,
    });
    setCurrentNotificationId(notificationId);

    executionQueueRef.current = [...cqlBlocks];
    currentIndexRef.current = 0;

    executeNextCommand(notificationId);
  };

  const executeNextCommand = async (notificationId, retryCount = 0) => {
    const currentState = executionStateRef.current;

    if (!isMountedRef.current || !currentState.isExecuting) {
      return;
    }

    if (currentState.isPaused) {
      return;
    }

    if (currentIndexRef.current >= executionQueueRef.current.length) {
      finishExecution(notificationId, true);
      return;
    }

    const blockIndex = currentIndexRef.current;
    const BATCH_SIZE = 500;

    const currentChunk = executionQueueRef.current.slice(
      blockIndex,
      blockIndex + BATCH_SIZE,
    );

    const endIndex = Math.min(
      blockIndex + BATCH_SIZE,
      executionQueueRef.current.length,
    );

    updateExecutionStats((prev) => ({
      ...prev,
      currentBlock: endIndex,
      status: "executing",
    }));

    setExecutionDetails((prev) => {
      const newDetails = [...prev];
      for (let i = blockIndex; i < endIndex; i++) {
        newDetails[i] = {
          ...newDetails[i],
          status: "executing",
          timestamp: new Date(),
        };
      }
      return newDetails;
    });

    try {
      abortControllerRef.current = new AbortController();

      const result = await httpPost(
        "/api/cql/execute-batch",
        { queries: currentChunk, user_id: userId },
        { signal: abortControllerRef.current.signal },
      );

      setNeo4jUnavailable(null);

      setExecutionDetails((prev) => {
        const newDetails = [...prev];
        for (let i = blockIndex; i < endIndex; i++) {
          const apiResult = result.results
            ? result.results[i - blockIndex]
            : null;
          const isSuccess = apiResult ? apiResult.success : true;

          newDetails[i] = {
            ...newDetails[i],
            status: isSuccess ? "success" : "error",
            error: isSuccess ? null : apiResult?.error,
            result: apiResult,
            timestamp: new Date(),
          };
        }
        return newDetails;
      });

      updateExecutionStats((prev) => {
        const newStats = {
          ...prev,
          completedBlocks: prev.completedBlocks + currentChunk.length,
          successfulBlocks: prev.successfulBlocks + result.executed,
          failedBlocks:
            prev.failedBlocks + (currentChunk.length - result.executed),
          progress: Math.round((endIndex / prev.totalBlocks) * 100),
        };

        updateNotification(notificationId, {
          progress: newStats.progress,
          message: `Executing CQL - ${endIndex}/${cqlBlocks.length}`,
          description: (
            <div style={{ fontSize: "12px", lineHeight: "1.4" }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: "8px",
                  flexWrap: "wrap",
                }}
              >
                <span>
                  <Text strong>Total:</Text> {cqlBlocks.length}
                </span>
                <span>
                  <Text strong>Executing:</Text> {endIndex}
                </span>
                <span style={{ color: "#3f8600" }}>
                  <Text strong>Success:</Text> {newStats.successfulBlocks}{" "}
                </span>
                <span style={{ color: "#cf1322" }}>
                  <Text strong>Failures:</Text> {newStats.failedBlocks}{" "}
                </span>
              </div>
              <div
                style={{ marginTop: "4px", color: "#8c8c8c", fontSize: "11px" }}
              >
                Progress: {newStats.progress}%
              </div>
            </div>
          ),
        });

        return newStats;
      });
    } catch (error) {
      if (error.name === "AbortError") {
        return;
      }

      console.error(
        `Command batch starting at ${blockIndex} failed:`,
        error.message,
      );

      if (error.isServiceUnavailable) {
        setNeo4jUnavailable({
          message: error.message || "Neo4j is unavailable right now.",
        });
      }

      setExecutionDetails((prev) => {
        const newDetails = [...prev];
        for (let i = blockIndex; i < endIndex; i++) {
          newDetails[i] = {
            ...newDetails[i],
            status: "error",
            error: error.message,
            timestamp: new Date(),
          };
        }
        return newDetails;
      });

      updateExecutionStats((prev) => {
        const newStats = {
          ...prev,
          completedBlocks: prev.completedBlocks + currentChunk.length,
          failedBlocks: prev.failedBlocks + currentChunk.length,
          progress: Math.round((endIndex / prev.totalBlocks) * 100),
        };

        // Alteração: A atualização da notificação foi movida para dentro do setState
        // para garantir que os valores mais recentes (newStats) sejam exibidos,
        // evitando problemas de concorrência com o estado anterior.
        updateNotification(notificationId, {
          progress: newStats.progress,
          message: `Executing CQL - ${endIndex}/${cqlBlocks.length}`,
          description: (
            <div style={{ fontSize: "12px", lineHeight: "1.4" }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: "8px",
                  flexWrap: "wrap",
                }}
              >
                <span>
                  <Text strong>Total:</Text> {cqlBlocks.length}
                </span>
                <span>
                  <Text strong>Executing:</Text> {endIndex}
                </span>
                <span style={{ color: "#3f8600" }}>
                  <Text strong>Success:</Text> {newStats.successfulBlocks}
                </span>
                <span style={{ color: "#cf1322" }}>
                  <Text strong>Failures:</Text> {newStats.failedBlocks}
                </span>
              </div>
              <div
                style={{ marginTop: "4px", color: "#8c8c8c", fontSize: "11px" }}
              >
                Progress: {newStats.progress}%
              </div>
            </div>
          ),
        });

        return newStats;
      });
    } finally {
      abortControllerRef.current = null;
    }

    currentIndexRef.current += BATCH_SIZE;

    const nextState = executionStateRef.current;
    if (isMountedRef.current && nextState.isExecuting && !nextState.isPaused) {
      setTimeout(() => {
        executeNextCommand(notificationId);
      }, executionConfig.delayBetweenCommands);
    }
  };

  const finishExecution = (notificationId, success) => {
    console.log("🏁 Finishing execution", { success });

    executionStateRef.current = {
      isExecuting: false,
      isPaused: false,
    };

    setIsExecuting(false);
    setIsPaused(false);

    // Lê do ref, não do `executionStats` fechado nesta closure: quando
    // finishExecution é chamada pela cadeia executeNextCommand → setTimeout
    // → executeNextCommand, a closure é a de quando a execução começou, e
    // `executionStats` ali está travado nos valores iniciais (ver comentário
    // em executionStatsRef). O ref é sempre o valor mais recente.
    const finalStats = { ...executionStatsRef.current };

    setExecutionResult({ success });

    if (success) {
      const successRate =
        finalStats.totalBlocks > 0
          ? Math.round(
              (finalStats.successfulBlocks / finalStats.totalBlocks) * 100,
            )
          : 0;

      updateNotification(notificationId, {
        type: "success",
        message: "CQL Execution Completed",
        description: (
          <div style={{ fontSize: "12px", lineHeight: "1.4" }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: "8px",
                flexWrap: "wrap",
                marginBottom: "4px",
              }}
            >
              <span>
                <Text strong>Total:</Text> {finalStats.totalBlocks}
              </span>
              <span style={{ color: "#3f8600" }}>
                <Text strong>Success:</Text> {finalStats.successfulBlocks}
              </span>
              <span style={{ color: "#cf1322" }}>
                <Text strong>Failures:</Text> {finalStats.failedBlocks}
              </span>
            </div>
            <div style={{ color: "#52c41a", fontWeight: "bold" }}>
              Success rate: {successRate}%
            </div>
          </div>
        ),
        duration: 10,
      });
      message.success(
        `Execution completed: ${finalStats.successfulBlocks}/${finalStats.totalBlocks} commands successful`,
      );
    }

    setCurrentNotificationId(null);
  };

  const pauseExecution = () => {
    console.log("⏸️ Pausing execution");

    executionStateRef.current.isPaused = true;

    setIsPaused(true);

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }

    message.info("Execution paused");
  };

  const resumeExecution = () => {
    if (!isExecuting) {
      message.warning("No execution in progress");
      return;
    }

    console.log("▶️ Resuming execution");

    executionStateRef.current.isPaused = false;

    setIsPaused(false);

    message.info("Execution resumed");

    if (currentNotificationId) {
      console.log("Continuing execution from command", currentIndexRef.current);
      setTimeout(() => {
        executeNextCommand(currentNotificationId);
      }, executionConfig.delayBetweenCommands);
    }
  };

  const stopExecution = () => {
    console.log("🛑 Stopping execution");

    executionStateRef.current = {
      isExecuting: false,
      isPaused: false,
    };

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }

    if (currentNotificationId) {
      finishExecution(currentNotificationId, false);
    } else {
      setIsExecuting(false);
      setIsPaused(false);
    }

    message.warning("Execution stopped by user");
  };

  const handleFileUpload = async (info) => {
    const { file } = info;

    if (file.status === "uploading") {
      return;
    }

    if (file.status === "done") {
      const content = file.response?.content || "";
      setFileContent(content);
      processCQLContent(content);
      setFileName(file.name);
      message.success(`${file.name} loaded successfully!`);
    } else if (file.status === "error") {
      message.error(`Failed to upload ${file.name}.`);
    }
  };

  const beforeUpload = (file) => {
    const isCQL = file.name.endsWith(".cql");
    if (!isCQL) {
      message.error("Only .cql files are allowed!");
      return Upload.LIST_IGNORE;
    }
    return true;
  };

  const customRequest = async ({ file, onSuccess, onError }) => {
    try {
      const content = await readFileContent(file);
      onSuccess({ content }, file);
    } catch (error) {
      onError(error);
    }
  };

  const readFileContent = (file) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => resolve(e.target.result);
      reader.onerror = (error) => reject(error);
      reader.readAsText(file);
    });
  };

  const clearSelection = () => {
    setFileContent("");
    setFileName("");
    setCqlBlocks([]);
    setExecutionDetails([]);
    setExecutionResult(null);
    stopExecution();
  };

  const getStatusIcon = (status) => {
    switch (status) {
      case "success":
        return <CheckCircleOutlined style={{ color: "#52c41a" }} />;
      case "error":
        return <CloseCircleOutlined style={{ color: "#ff4d4f" }} />;
      case "executing":
        return <LoadingOutlined style={{ color: "#1890ff" }} />;
      default:
        return <FileTextOutlined style={{ color: "#d9d9d9" }} />;
    }
  };

  const getStatusColor = (status) => {
    switch (status) {
      case "success":
        return "success";
      case "error":
        return "error";
      case "executing":
        return "processing";
      default:
        return "default";
    }
  };

  const draggerProps = {
    name: "file",
    multiple: false,
    accept: ".cql",
    beforeUpload: beforeUpload,
    customRequest: customRequest,
    onChange: handleFileUpload,
    showUploadList: true,
  };

  return (
    <Card
      title={
        <Space>
          <FileTextOutlined />
          <span>CQL Executor</span>
          {cqlBlocks.length > 0 && (
            <Tag color="green">{cqlBlocks.length} commands</Tag>
          )}
        </Space>
      }
      style={{ width: "100%" }}
      extra={
        <Button type="primary" onClick={() => navigate("/analysis")}>
          Neo4j Visualizer
        </Button>
      }
    >
      <Space direction="vertical" style={{ width: "100%" }} size="middle">
        {neo4jUnavailable && (
          <Alert
            message="Neo4j unavailable"
            description={`${neo4jUnavailable.message} Try again in a few moments.`}
            type="warning"
            showIcon
            closable
            onClose={() => setNeo4jUnavailable(null)}
          />
        )}
        <div>
          {!fileName ? (
            <Dragger {...draggerProps} style={{ padding: "20px" }}>
              <p>
                <UploadOutlined />
              </p>
              <p>Click or drag CQL file</p>
              <p>Supports files of any size with sequential execution</p>
            </Dragger>
          ) : (
            <>
              {truncated && (
                <Alert
                  message="File larger than the preview limit"
                  description={
                    totalBytes
                      ? `Showing only the first ${(previewBytes / 1e6).toFixed(1)} MB of ${(totalBytes / 1e6).toFixed(1)} MB. The commands below are a valid prefix of the file, not its whole content — batch execution was disabled so that a partial subset is not written to the database.`
                      : "This file exceeds the preview limit; the commands below are only a prefix of the full content."
                  }
                  type="warning"
                  showIcon
                  style={{ marginBottom: "8px" }}
                />
              )}
              <Alert
                message={
                  <Space direction="vertical" style={{ width: "100%" }}>
                    <Text strong>{fileName}</Text>
                    <Text type="secondary" style={{ fontSize: "12px" }}>
                      {cqlBlocks.length} commands detected
                      {truncated ? " (truncated prefix)" : ""}
                    </Text>
                  </Space>
                }
                type={truncated ? "warning" : "info"}
                showIcon
                style={{ marginTop: "8px" }}
                action={
                  <Space>
                    <Button
                      size="small"
                      icon={<CloseOutlined />}
                      onClick={clearSelection}
                      disabled={isExecuting}
                    >
                      Clear
                    </Button>
                    <Tooltip
                      title={
                        truncated
                          ? "Disabled: the file was truncated in the preview. Run the complete file through the pipeline/server."
                          : ""
                      }
                    >
                      <Button
                        size="small"
                        type="primary"
                        icon={<PlayCircleOutlined />}
                        onClick={executeCQL}
                        loading={isExecuting}
                        disabled={cqlBlocks.length === 0 || truncated}
                      >
                        Execute
                      </Button>
                    </Tooltip>
                  </Space>
                }
              />
            </>
          )}
        </div>

        {isExecuting && (
          <Alert
            message={
              <Space direction="vertical" style={{ width: "100%" }}>
                <Text>
                  Please wait! The execution of the CQL commands is currently in
                  progress. Once the database has been fully populated, you will
                  be able to perform your queries directly within the{" "}
                  <Tag>Neo4j Visualizer</Tag>
                  terminal.
                </Text>
              </Space>
            }
            type="info"
            showIcon
            style={{ marginTop: "8px" }}
            closable
          />
        )}

        {cqlBlocks.length > 0 && (
          <Card
            size="small"
            title={`Preview - ${cqlBlocks.length} commands detected`}
          >
            <Collapse size="small">
              <Panel header="View commands" key="1">
                <List
                  size="small"
                  dataSource={cqlBlocks.slice(0, 5)}
                  renderItem={(block, index) => (
                    <List.Item>
                      <Space direction="vertical" style={{ width: "100%" }}>
                        <Text strong>Command {index + 1}:</Text>
                        <pre
                          style={{
                            fontSize: "11px",
                            backgroundColor: "#f5f5f5",
                            padding: "4px",
                            borderRadius: "2px",
                            margin: 0,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {block.length > 100
                            ? block.substring(0, 100) + "..."
                            : block}
                        </pre>
                      </Space>
                    </List.Item>
                  )}
                />
                {cqlBlocks.length > 5 && (
                  <Text type="secondary" style={{ fontSize: "12px" }}>
                    ... and {cqlBlocks.length - 5} more commands
                  </Text>
                )}
              </Panel>
            </Collapse>
          </Card>
        )}

        {isExecuting && (
          <Card
            size="small"
            title={
              <Space>
                <span>Execution in Progress</span>
                {isPaused && <Tag color="orange">PAUSED</Tag>}
              </Space>
            }
          >
            <Space direction="vertical" style={{ width: "100%" }}>
              <Progress
                percent={executionStats.progress}
                status={
                  executionStats.failedBlocks > 0 ? "exception" : "active"
                }
              />

              <Row gutter={16}>
                <Col span={6}>
                  <Statistic
                    title="Total Commands"
                    value={executionStats.totalBlocks}
                  />
                </Col>
                <Col span={6}>
                  <Statistic
                    title="Current"
                    value={`${executionStats.currentBlock}/${executionStats.totalBlocks}`}
                  />
                </Col>
                <Col span={6}>
                  <Statistic
                    title="Success"
                    value={executionStats.successfulBlocks}
                    valueStyle={{ color: "#3f8600" }}
                  />
                </Col>
                <Col span={6}>
                  <Statistic
                    title="Failures"
                    value={executionStats.failedBlocks}
                    valueStyle={{ color: "#cf1322" }}
                  />
                </Col>
              </Row>

              <Space>
                {isPaused ? (
                  <Button
                    type="primary"
                    onClick={resumeExecution}
                    icon={<PlayCircleOutlined />}
                  >
                    Resume
                  </Button>
                ) : (
                  <Button icon={<PauseOutlined />} onClick={pauseExecution}>
                    Pause
                  </Button>
                )}
                <Button danger onClick={stopExecution}>
                  Stop Execution
                </Button>
              </Space>
            </Space>
          </Card>
        )}

        {isExecuting &&
          executionDetails.some((d) => d.status !== "pending") && (
            <Card
              size="small"
              title="Execution Details"
              style={{ overflow: "auto",maxHeight: "400px" }}
            >
              <List
                size="small"
                dataSource={executionDetails
                  .slice(
                    Math.max(0, currentIndexRef.current - 50),
                    currentIndexRef.current + 500,
                  )
                  .filter((d) => d.status !== "pending")
                  .reverse()}
                renderItem={(detail) => (
                  <List.Item>
                    <Space>
                      {getStatusIcon(detail.status)}
                      <Tag color={getStatusColor(detail.status)}>
                        Command {detail.index + 1}
                      </Tag>
                      <Text style={{ fontSize: "12px" }}>
                        {detail.command.length > 50
                          ? detail.command.substring(0, 50) + "..."
                          : detail.command}
                      </Text>
                      {detail.error && (
                        <Text type="secondary" style={{ fontSize: "11px" }}>
                          Error: {detail.error}
                        </Text>
                      )}
                      {detail.status === "error" && (
                        <Tooltip title="Retry this command">
                          <Button
                            size="small"
                            icon={<RedoOutlined />}
                            onClick={() => retryCommand(detail.index)}
                            style={{ marginLeft: 8 }}
                          >
                            Retry
                          </Button>
                        </Tooltip>
                      )}
                    </Space>
                  </List.Item>
                )}
              />
            </Card>
          )}

        {executionResult && !isExecuting && (
          <div>
            <Title level={4}>Execution Result:</Title>
            {/* Lê executionStats (estado ao vivo), a mesma fonte do card de
                retry logo abaixo: antes o Alert lia uma cópia congelada no
                instante em que a execução terminou, que nunca via os
                sucessos de retry subsequentes nem, por um bug de closure
                em finishExecution, os totais corretos da própria execução —
                Alert e card de retry podiam mostrar números diferentes
                para o mesmo lote. Uma única fonte elimina o desalinhamento. */}
            <Alert
              message={`Execution Completed - ${
                executionStats.totalBlocks > 0
                  ? Math.round(
                      (executionStats.successfulBlocks /
                        executionStats.totalBlocks) *
                        100,
                    )
                  : 0
              }% success rate`}
              description={
                <div>
                  <p>
                    <strong>{executionStats.successfulBlocks}</strong> of{" "}
                    <strong>{executionStats.totalBlocks}</strong> commands
                    executed successfully
                  </p>
                  <p>
                    <strong>{executionStats.failedBlocks}</strong> commands
                    failed
                  </p>
                </div>
              }
              type={executionResult.success ? "success" : "warning"}
              showIcon
            />

            {executionStats.failedBlocks > 0 && (
              <Card
                type="inner"
                title={`Review and Retry Failed Commands (${executionStats.failedBlocks})`}
                style={{ marginTop: 16, borderColor: "#ff4d4f" }}
              >
                <List
                  itemLayout="vertical"
                  dataSource={executionDetails.filter(
                    (d) => d.status === "error",
                  )}
                  renderItem={(item) => (
                    <List.Item>
                      <Space direction="vertical" style={{ width: "100%" }}>
                        <Space>
                          <Tag color="error">Command {item.index + 1}</Tag>
                          <Text type="danger" strong>
                            Error Details:
                          </Text>
                        </Space>
                        <Alert
                          message={item.error}
                          type="error"
                          style={{ fontSize: "12px", fontFamily: "monospace" }}
                        />

                        <Text strong>Edit Query:</Text>
                        <Input.TextArea
                          rows={4}
                          value={
                            editedCommands[item.index] !== undefined
                              ? editedCommands[item.index]
                              : item.command
                          }
                          onChange={(e) =>
                            handleCommandEdit(item.index, e.target.value)
                          }
                          style={{
                            fontFamily: "monospace",
                            fontSize: "12px",
                            backgroundColor: "#fafafa",
                          }}
                        />

                        <Button
                          type="primary"
                          icon={<RedoOutlined />}
                          onClick={() =>
                            retryCommand(
                              item.index,
                              editedCommands[item.index] || item.command,
                            )
                          }
                          loading={item.status === "executing"}
                        >
                          Retry Command
                        </Button>
                      </Space>
                    </List.Item>
                  )}
                />
              </Card>
            )}
          </div>
        )}
      </Space>
    </Card>
  );
};

export default CQLExecutor;
