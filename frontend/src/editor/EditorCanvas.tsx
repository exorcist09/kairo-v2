"use client";

import { useCallback, useState, useRef, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  ReactFlow,
  Controls,
  Background,
  BackgroundVariant,
  MiniMap,
  applyNodeChanges,
  applyEdgeChanges,
  addEdge,
  Node,
  Edge,
  NodeChange,
  EdgeChange,
  Connection,
  ReactFlowProvider,
  useReactFlow,
} from "@xyflow/react";
import { nodeComponents } from "./node-components";
import "@xyflow/react/dist/style.css";
import { WorkflowNodeData, formatCleanOutput } from "./CustomNode";
import { NodePaletteItem } from "./sidebar/EditorSidebar";
import { NodeType } from "@/utils/constants";
import {
  getCredentials,
  getCredentialModels,
  testCredentialConnection,
  getPostgresSchema,
  runPostgresTestQuery,
  type PostgresSchemaResponse,
  type PostgresQueryResult,
} from "@/api/credentials.api";
import { getSocket } from "@/lib/socket";
import {
  X,
  Trash,
  FloppyDiskBackIcon,
  CaretDown,
  Key,
  CheckCircle,
  WarningCircle,
  Play,
  Table,
  ArrowsClockwise,
} from "@phosphor-icons/react";

interface EditorCanvasProps {
  workflowId: string;
  workflowStatus?: string;
  initialNodes?: Node[];
  initialEdges?: Edge[];
  isExecuting: boolean;
  onExecutionComplete?: () => void;
  onExecutionFailed?: (error?: string) => void;
  externalAddNodeRef?: React.MutableRefObject<
    ((item: NodePaletteItem) => void) | null
  >;
  externalSaveRef?: React.MutableRefObject<
    (() => { nodes: any[]; connections: any[] }) | null
  >;
  onNodesUpdate?: (nodes: Node[], edges: Edge[]) => void;
}

const CLAUDE_MODELS = [
  { value: "claude-3-5-sonnet-20241022", label: "Claude 3.5 Sonnet (Recommended)" },
  { value: "claude-3-5-haiku-20241022", label: "Claude 3.5 Haiku (Fastest)" },
  { value: "claude-3-opus-20240229", label: "Claude 3 Opus" },
];

const OPENAI_MODELS = [
  { value: "gpt-4o", label: "GPT-4o (Omni Recommended)" },
  { value: "gpt-4o-mini", label: "GPT-4o Mini (Fast & Cheap)" },
  { value: "gpt-4-turbo", label: "GPT-4 Turbo" },
];

const GEMINI_MODELS = [
  { value: "gemini-1.5-flash", label: "Gemini 1.5 Flash (Fast)" },
  { value: "gemini-1.5-pro", label: "Gemini 1.5 Pro (Reasoning)" },
  { value: "gemini-2.0-flash-exp", label: "Gemini 2.0 Flash (Experimental)" },
];

function InnerEditorCanvas({
  workflowId,
  workflowStatus = "DRAFT",
  initialNodes = [],
  initialEdges = [],
  isExecuting,
  onExecutionComplete,
  onExecutionFailed,
  externalAddNodeRef,
  externalSaveRef,
  onNodesUpdate,
}: EditorCanvasProps) {
  const reactFlowWrapper = useRef<HTMLDivElement>(null);
  const { screenToFlowPosition } = useReactFlow();

  const isCompleted = workflowStatus.toUpperCase() === "COMPLETED";

  const mapNodeData = useCallback(
    (n: Node): Node => {
      const d = (n.data || {}) as unknown as WorkflowNodeData;
      return {
        ...n,
        data: {
          ...d,
          title: d.title || (n as any).name || n.type || "Node",
          type: d.type || (n.type as NodeType),
          status: isCompleted ? "success" : (d.status || "idle"),
          isCompletedWorkflow: isCompleted,
          prompt: d.prompt ?? d.textValue ?? "",
          textValue: d.textValue ?? d.prompt ?? "",
          urlForm: d.urlForm || d.browserUrl || "",
        },
      };
    },
    [isCompleted],
  );

  const [nodes, setNodes] = useState<Node[]>(() => initialNodes.map(mapNodeData));
  const [edges, setEdges] = useState<Edge[]>(() =>
    initialEdges.map((e) => ({
      ...e,
      sourceHandle: e.sourceHandle || "main",
      targetHandle: e.targetHandle || "main",
      animated: isExecuting,
      style: { stroke: isExecuting ? "#2563EB" : "#94A3B8", strokeWidth: 2 },
    })),
  );
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [isEditingDrawerTitle, setIsEditingDrawerTitle] = useState(false);
  const [drawerTitleDraft, setDrawerTitleDraft] = useState("");
  const [outputViewMode, setOutputViewMode] = useState<"text" | "raw">("text");
  const [credentials, setCredentials] = useState<Array<{ id: string; type: string; name: string }>>([]);
  const [fetchedModels, setFetchedModels] = useState<Record<string, Array<{ value: string; label: string }>>>({});
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [pgConnStatus, setPgConnStatus] = useState<{
    loading: boolean;
    ok?: boolean;
    message?: string;
  }>({ loading: false });
  const [pgSchemaState, setPgSchemaState] = useState<{
    loading: boolean;
    expanded: boolean;
    data?: PostgresSchemaResponse;
    error?: string;
  }>({ loading: false, expanded: false });
  const [pgQueryPreview, setPgQueryPreview] = useState<{
    loading: boolean;
    result?: PostgresQueryResult;
    error?: string;
  }>({ loading: false });

  // Sync nodes and edges with parent component if callback provided
  useEffect(() => {
    onNodesUpdate?.(nodes, edges);
  }, [nodes, edges, onNodesUpdate]);

  const loadCredentials = useCallback(async () => {
    try {
      const res = await getCredentials();
      if (res?.credentials) {
        setCredentials(res.credentials);
      }
    } catch (err) {
      console.warn("Failed to load user credentials for editor:", err);
    }
  }, []);

  // Fetch available credentials on mount and when window regains focus
  useEffect(() => {
    loadCredentials();
    const onFocus = () => {
      loadCredentials();
    };
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
    };
  }, [loadCredentials]);

  // Sync initial nodes/edges when loaded
  useEffect(() => {
    if (initialNodes.length > 0) {
      setNodes((current) => {
        if (current.length === 0) {
          return initialNodes.map(mapNodeData);
        }
        return current;
      });
    }
  }, [initialNodes, mapNodeData]);

  useEffect(() => {
    if (initialEdges.length > 0) {
      setEdges((current) => {
        if (current.length === 0) {
          return initialEdges.map((e) => ({
            ...e,
            sourceHandle: e.sourceHandle || "main",
            targetHandle: e.targetHandle || "main",
            animated: isExecuting,
            style: { stroke: isExecuting ? "#2563EB" : "#94A3B8", strokeWidth: 2 },
          }));
        }
        return current;
      });
    }
  }, [initialEdges, isExecuting]);

  // Edges style: solid when connected, dotted running ONLY while isExecuting
  useEffect(() => {
    setEdges((eds) =>
      eds.map((edge) => ({
        ...edge,
        animated: isExecuting,
        style: { stroke: isExecuting ? "#2563EB" : "#94A3B8", strokeWidth: 2 },
      })),
    );
  }, [isExecuting]);

  // Reset node status/error when a new execution starts
  const prevExecutingRef = useRef(false);
  useEffect(() => {
    if (isExecuting && !prevExecutingRef.current) {
      setNodes((nds) =>
        nds.map((n) => ({
          ...n,
          data: {
            ...n.data,
            status: "idle",
            error: undefined,
          },
        })),
      );
    }
    prevExecutingRef.current = isExecuting;
  }, [isExecuting]);

  const edgesRef = useRef(edges);
  edgesRef.current = edges;
  const onExecutionCompleteRef = useRef(onExecutionComplete);
  onExecutionCompleteRef.current = onExecutionComplete;
  const onExecutionFailedRef = useRef(onExecutionFailed);
  onExecutionFailedRef.current = onExecutionFailed;

  // Real-time Socket.io Execution Feedback
  useEffect(() => {
    if (!workflowId) return;
    const socket = getSocket();

    // Join room for this workflow
    socket.emit("join:workflow", workflowId);

    const handleNodeStart = (data: { nodeId: string }) => {
      setNodes((nds) =>
        nds.map((n) =>
          n.id === data.nodeId
            ? { ...n, data: { ...n.data, status: "running", error: undefined } }
            : n,
        ),
      );
    };

    const handleNodeSuccess = (data: { nodeId: string; result: any }) => {
      setNodes((nds) => {
        return nds.map((n) => {
          if (n.id === data.nodeId) {
            return {
              ...n,
              data: {
                ...n.data,
                status: "success",
                outputData: data.result,
              },
            };
          }

          // If a connected downstream output node exists, feed it with previous node result
          const isDownstreamOutput =
            n.type === NodeType.OUTPUT ||
            (n.data as any)?.iconName === "output" ||
            (n.data as any)?.iconName === "diamond";

          return n;
        });
      });
    };

    const handleNodeError = (data: { nodeId: string; error: string }) => {
      setNodes((nds) =>
        nds.map((n) =>
          n.id === data.nodeId
            ? {
                ...n,
                data: {
                  ...n.data,
                  status: "error",
                  error: data.error,
                },
              }
            : n,
        ),
      );
    };

    const handleExecutionComplete = (data: { results: Record<string, any> }) => {
      setNodes((nds) =>
        nds.map((n) => {
          const isOutputNode =
            n.type === NodeType.OUTPUT ||
            (n.data as any)?.iconName === "output" ||
            (n.data as any)?.iconName === "diamond";

          // If this is an output node, get result from incoming node or output node id
          let finalOutput = n.data?.outputData;
          if (isOutputNode && data?.results) {
            if (data.results[n.id] !== undefined) {
              finalOutput = data.results[n.id];
            } else {
              // Find edge connecting to this output node
              const incoming = edgesRef.current.find((e) => e.target === n.id);
              if (incoming && data.results[incoming.source] !== undefined) {
                finalOutput = data.results[incoming.source];
              } else {
                const resultKeys = Object.keys(data.results);
                if (resultKeys.length > 0) {
                  finalOutput = data.results[resultKeys[resultKeys.length - 1]];
                }
              }
            }
          }

          return {
            ...n,
            data: {
              ...n.data,
              status: n.data.status === "error" ? "error" : "success",
              ...(isOutputNode && finalOutput !== undefined && { outputData: finalOutput }),
            },
          };
        }),
      );
      onExecutionCompleteRef.current?.();
    };

    const handleExecutionFailed = (data: { error?: string }) => {
      onExecutionFailedRef.current?.(data?.error);
    };

    socket.on("workflow:node:start", handleNodeStart);
    socket.on("workflow:node:success", handleNodeSuccess);
    socket.on("workflow:node:error", handleNodeError);
    socket.on("workflow:execution:complete", handleExecutionComplete);
    socket.on("workflow:execution:failed", handleExecutionFailed);

    return () => {
      socket.off("workflow:node:start", handleNodeStart);
      socket.off("workflow:node:success", handleNodeSuccess);
      socket.off("workflow:node:error", handleNodeError);
      socket.off("workflow:execution:complete", handleExecutionComplete);
      socket.off("workflow:execution:failed", handleExecutionFailed);
      socket.emit("leave:workflow", workflowId);
    };
  }, [workflowId]);

  // Derive selectedNode
  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) || null,
    [nodes, selectedNodeId],
  );

  const selectedNodeData = selectedNode
    ? (selectedNode.data as unknown as WorkflowNodeData)
    : null;

  // Fetch live models from provider API when an AI node has a credential selected
  const selectedCredentialId = selectedNodeData?.credentialId;
  const selectedNodeType = selectedNode?.type;

  // Reset Postgres inspector state when switching node or credential
  useEffect(() => {
    setPgConnStatus({ loading: false });
    setPgSchemaState({ loading: false, expanded: false });
    setPgQueryPreview({ loading: false });
  }, [selectedNodeId, selectedCredentialId]);
  useEffect(() => {
    const isAINode =
      selectedNodeType === NodeType.CLAUDE_EXECUTER ||
      selectedNodeType === NodeType.OPENAI_EXECUTER ||
      selectedNodeType === NodeType.GEMINI_EXECUTER;

    if (!isAINode || !selectedCredentialId) {
      setModelsError(null);
      return;
    }

    const providerHint =
      selectedNodeType === NodeType.CLAUDE_EXECUTER
        ? "CLAUDE"
        : selectedNodeType === NodeType.OPENAI_EXECUTER
          ? "OPENAI"
          : "GEMINI";
    const cacheKey = `${providerHint}:${selectedCredentialId}`;

    if (fetchedModels[cacheKey]) {
      setModelsError(null);
      return;
    }

    let cancelled = false;
    setModelsLoading(true);
    setModelsError(null);

    getCredentialModels(selectedCredentialId, providerHint)
      .then((res) => {
        if (cancelled) return;
        const models = Array.isArray(res?.models) ? res.models : [];
        if (models.length > 0) {
          setFetchedModels((prev) => ({ ...prev, [cacheKey]: models }));
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setModelsError(err?.response?.data?.message || err?.message || "Failed to fetch models");
      })
      .finally(() => {
        if (!cancelled) setModelsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedNodeType, selectedCredentialId, fetchedModels]);

  // Node deletions
  const handleDeleteNode = useCallback(
    (id: string) => {
      setNodes((nds) => nds.filter((n) => n.id !== id));
      setEdges((eds) => eds.filter((e) => e.source !== id && e.target !== id));
      if (selectedNodeId === id) {
        setSelectedNodeId(null);
        setIsDirty(false);
      }
    },
    [selectedNodeId],
  );

  // Open settings drawer
  const handleOpenSettings = useCallback((id: string) => {
    setSelectedNodeId(id);
    setIsDirty(false);
  }, []);

  // Text change callback from node
  const handleTextChange = useCallback(
    (id: string, text: string) => {
      setNodes((nds) =>
        nds.map((n) =>
          n.id === id
            ? {
                ...n,
                data: {
                  ...n.data,
                  prompt: text,
                  textValue: text,
                },
              }
            : n,
        ),
      );
      if (selectedNodeId === id) {
        setIsDirty(true);
      }
    },
    [selectedNodeId],
  );

  // Method change callback from node
  const handleMethodChange = useCallback(
    (id: string, method: string) => {
      setNodes((nds) =>
        nds.map((n) =>
          n.id === id
            ? {
                ...n,
                data: {
                  ...n.data,
                  method,
                  httpMethod: method,
                },
              }
            : n,
        ),
      );
      if (selectedNodeId === id) {
        setIsDirty(true);
      }
    },
    [selectedNodeId],
  );

  // Title change callback from node
  const handleTitleChange = useCallback(
    (id: string, title: string) => {
      setNodes((nds) =>
        nds.map((n) =>
          n.id === id
            ? {
                ...n,
                data: {
                  ...n.data,
                  originalTitle: (n.data as any).originalTitle || (n.data as any).title,
                  title,
                },
              }
            : n,
        ),
      );
      if (selectedNodeId === id) {
        setIsDirty(true);
      }
    },
    [selectedNodeId],
  );

  // Save feedback in drawer
  const handleSaveDialog = useCallback(() => {
    setIsSaved(true);
    setIsDirty(false);
    setTimeout(() => setIsSaved(false), 1500);
  }, []);

  // Update selected node data
  const updateSelectedNodeData = useCallback(
    (updates: Partial<WorkflowNodeData>) => {
      if (!selectedNodeId) return;
      setIsDirty(true);
      setNodes((nds) =>
        nds.map((n) =>
          n.id === selectedNodeId
            ? { ...n, data: { ...n.data, ...updates } }
            : n,
        ),
      );
    },
    [selectedNodeId],
  );

  // Serialization for saving workflow
  useEffect(() => {
    if (externalSaveRef) {
      externalSaveRef.current = () => {
        const backendNodes = nodes.map((node) => {
          const data = (node.data || {}) as unknown as WorkflowNodeData;
          return {
            id: node.id,
            name: data.title || node.type || "Node",
            type: (node.type || NodeType.OUTPUT) as NodeType,
            position: node.position,
            data: {
              title: data.title || node.type || "Node",
              originalTitle: data.originalTitle || data.title || node.type || "Node",
              subtitle: data.subtitle,
              description: data.description,
              category: data.category,
              iconName: data.iconName,
              cost: data.cost,
              outputData: data.outputData,
              status: data.status || "idle",
              error: data.error,
              prompt: data.prompt ?? data.textValue ?? "",
              urlForm: data.urlForm || data.browserUrl || "",
              url: data.url || data.endpointUrl || "",
              method: data.method || data.httpMethod || "GET",
              headers: data.headers || {},
              body: data.body || (data.requestBody ? safeParseJson(data.requestBody) : {}),
              credentialId: data.credentialId || "",
              model: data.model || "",
              temperature: typeof data.temperature === "number" ? data.temperature : 0.7,
              query: data.query || "",
              queryMode: data.queryMode || "manual",
              params: data.params ?? "",
              runInTransaction: Boolean(data.runInTransaction),
              from: data.from || "",
              to: data.to || "",
              subject: data.subject || "",
              bodyMode: data.bodyMode || (typeof data.body === "string" && data.body.trim() ? "manual" : "auto"),
              formUrl: data.formUrl || "",
              formId: data.formId || "",
              values: data.values || {},
              channel: data.channel || "",
              message: data.message || "",
              secret: data.secret || "",
              condition: data.condition,
              expression: data.expression,
              cases: data.cases,
              code: data.code,
            },
          };
        });

        const backendConnections = edges.map((edge) => ({
          fromNodeId: edge.source,
          toNodeId: edge.target,
          fromOutput: edge.sourceHandle || "main",
          toInput: edge.targetHandle || "main",
        }));

        return { nodes: backendNodes, connections: backendConnections };
      };
    }
  }, [nodes, edges, externalSaveRef]);

  // Inject callbacks into node data
  useEffect(() => {
    setNodes((nds) =>
      nds.map((n) => ({
        ...n,
        data: {
          ...n.data,
          onDelete: handleDeleteNode,
          onOpenSettings: handleOpenSettings,
          onChangeText: handleTextChange,
          onChangeMethod: handleMethodChange,
          onChangeTitle: handleTitleChange,
        },
      })),
    );
  }, [
    handleDeleteNode,
    handleOpenSettings,
    handleTextChange,
    handleMethodChange,
    handleTitleChange,
  ]);

  // Default data factory based on NodeType
  const getDefaultNodeData = useCallback(
    (item: NodePaletteItem): Partial<WorkflowNodeData> => {
      const base: Partial<WorkflowNodeData> = {
        title: item.title,
        originalTitle: item.title,
        subtitle: item.description || item.subtitle || "",
        category: item.category,
        iconName: item.iconName || "generic",
        type: item.type,
        status: "idle",
      };

      switch (item.type) {
        case NodeType.INPUT_TRIGGER:
          // User requirement: Enter text node should be empty by default
          return {
            ...base,
            prompt: "",
            textValue: "",
          };
        case NodeType.BROWSER_TRIGGER:
          return {
            ...base,
            urlForm: "https://www.google.com",
            browserUrl: "https://www.google.com",
          };
        case NodeType.HTTP_TRIGGER:
          return {
            ...base,
            url: "https://jsonplaceholder.typicode.com/posts/1",
            endpointUrl: "https://jsonplaceholder.typicode.com/posts/1",
            method: "GET",
            httpMethod: "GET",
            headers: {},
            body: {},
          };
        case NodeType.WEBHOOK_TRIGGER:
          return {
            ...base,
            method: "POST",
            body: {},
          };
        case NodeType.CLAUDE_EXECUTER:
          return {
            ...base,
            model: "claude-3-5-sonnet-20241022",
            prompt: "Summarize the incoming information clearly.",
          };
        case NodeType.OPENAI_EXECUTER:
          return {
            ...base,
            model: "gpt-4o",
            prompt: "Analyze the incoming data and produce a structured response.",
            temperature: 0.7,
          };
        case NodeType.GEMINI_EXECUTER:
          return {
            ...base,
            model: "gemini-1.5-flash",
            prompt: "Generate an analysis of the provided content.",
          };
        case NodeType.POSTGRES_EXECUTER:
          return {
            ...base,
            queryMode: "manual",
            query: "SELECT id, email, created_at FROM users ORDER BY created_at DESC LIMIT 10;",
            params: "",
            runInTransaction: false,
          };
        case NodeType.EMAIL_EXECUTER:
          return {
            ...base,
            to: "",
            subject: "Kairo Workflow Execution Update",
            bodyMode: "auto",
            body: "",
          };
        case NodeType.GOOGLE_FORM_EXECUTER:
          return {
            ...base,
            formUrl: "https://docs.google.com/forms/d/e/.../viewform",
            formId: "",
            fields: [],
            values: {},
          };
        case NodeType.IF_ELSE_EXECUTER:
          return {
            ...base,
            condition: "{{input.value}} === true",
          };
        case NodeType.SWITCH_EXECUTER:
          return {
            ...base,
            expression: "{{input.status}}",
            cases: ["success", "error"],
          };
        case NodeType.CODE_EXECUTER:
          return {
            ...base,
            code: "return { result: input };",
          };
        case NodeType.OUTPUT:
          // User requirement: No hardcoded status/ready
          return {
            ...base,
            outputData: null,
          };
        default:
          return base;
      }
    },
    [],
  );

  // Add node dynamically from sidebar
  const addNodeFromPalette = useCallback(
    (item: NodePaletteItem) => {
      const newNodeId = `node-${Date.now()}`;
      const lastNode = nodes[nodes.length - 1];
      const position = lastNode
        ? { x: lastNode.position.x + 220, y: lastNode.position.y }
        : { x: 180, y: 180 };

      const defaults = getDefaultNodeData(item);

      const newNode: Node = {
        id: newNodeId,
        type: item.type,
        position,
        data: {
          ...defaults,
          onDelete: handleDeleteNode,
          onOpenSettings: handleOpenSettings,
          onChangeText: handleTextChange,
          onChangeMethod: handleMethodChange,
          onChangeTitle: handleTitleChange,
        },
      };

      setNodes((nds) => [...nds, newNode]);
    },
    [nodes, getDefaultNodeData, handleDeleteNode, handleOpenSettings, handleTextChange, handleMethodChange, handleTitleChange],
  );

  // Connect ref to sidebar click
  useEffect(() => {
    if (externalAddNodeRef) {
      externalAddNodeRef.current = addNodeFromPalette;
    }
  }, [addNodeFromPalette, externalAddNodeRef]);

  const onNodesChange = useCallback(
    (changes: NodeChange<Node>[]) =>
      setNodes((nds) => applyNodeChanges(changes, nds)),
    [],
  );

  const onEdgesChange = useCallback(
    (changes: EdgeChange<Edge>[]) =>
      setEdges((eds) => applyEdgeChanges(changes, eds)),
    [],
  );

  // While connected, edge is solid. Only animated/running during execution
  const onConnect = useCallback(
    (connection: Connection) =>
      setEdges((eds) =>
        addEdge(
          {
            ...connection,
            animated: isExecuting,
            style: { stroke: isExecuting ? "#2563EB" : "#94A3B8", strokeWidth: 2 },
          },
          eds,
        ),
      ),
    [isExecuting],
  );

  // Drag and Drop from Sidebar
  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  }, []);

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();

      const raw = event.dataTransfer.getData("application/reactflow");
      if (!raw) return;

      const item: NodePaletteItem = JSON.parse(raw);
      const position = screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });

      const defaults = getDefaultNodeData(item);

      const newNode: Node = {
        id: `node-${Date.now()}`,
        type: item.type,
        position,
        data: {
          ...defaults,
          onDelete: handleDeleteNode,
          onOpenSettings: handleOpenSettings,
          onChangeText: handleTextChange,
          onChangeMethod: handleMethodChange,
          onChangeTitle: handleTitleChange,
        },
      };

      setNodes((nds) => [...nds, newNode]);
    },
    [
      screenToFlowPosition,
      getDefaultNodeData,
      handleDeleteNode,
      handleOpenSettings,
      handleTextChange,
      handleMethodChange,
      handleTitleChange,
    ],
  );

  const onNodeClick = useCallback((_: React.MouseEvent, node: Node) => {
    setSelectedNodeId(node.id);
    setIsDirty(false);
  }, []);

  const onPaneClick = useCallback(() => {
    setSelectedNodeId(null);
    setIsDirty(false);
  }, []);

  // Filter credentials matching node requirement
  const matchingCredentials = useMemo(() => {
    if (!selectedNode) return [];
    const type = selectedNode.type;
    return credentials.filter((c) => {
      const cType = c.type.toLowerCase();
      if (type === NodeType.CLAUDE_EXECUTER) return cType.includes("claude") || cType.includes("anthropic");
      if (type === NodeType.OPENAI_EXECUTER) return cType.includes("openai") || cType.includes("gpt");
      if (type === NodeType.GEMINI_EXECUTER) return cType.includes("gemini") || cType.includes("google");
      if (type === NodeType.POSTGRES_EXECUTER) {
        return (
          cType.includes("postgres") ||
          cType.includes("pg") ||
          cType.includes("sql") ||
          cType.includes("database") ||
          cType.includes("supabase") ||
          cType.includes("neon")
        );
      }
      if (type === NodeType.EMAIL_EXECUTER) return cType.includes("email") || cType.includes("smtp");
      return true;
    });
  }, [selectedNode, credentials]);

  const requiresCredential =
    selectedNode &&
    [
      NodeType.CLAUDE_EXECUTER,
      NodeType.OPENAI_EXECUTER,
      NodeType.GEMINI_EXECUTER,
      NodeType.POSTGRES_EXECUTER,
      NodeType.EMAIL_EXECUTER,
    ].includes(selectedNode.type as NodeType);

  return (
    <div ref={reactFlowWrapper} className="w-full h-full relative select-none">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeComponents}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onDragOver={onDragOver}
        onDrop={onDrop}
        onNodeClick={onNodeClick}
        onPaneClick={onPaneClick}
        fitView
        proOptions={{ hideAttribution: true }}
      >
        <Background
          variant={BackgroundVariant.Cross}
          color="rgba(0, 0, 0, 0.7)"
          gap={20}
          size={1.2}
        />
        <Controls
          showFitView={true}
          showInteractive={false}
          className="!bg-white text-[#2563EB] !border !border-gray-200 !rounded-xl !shadow-sm overflow-hidden"
        />
        <MiniMap
          nodeColor="#2563EB"
          className="!bg-gray-300/90 !border !border-gray-200 !rounded-xl !shadow-sm overflow-hidden"
          zoomable
          pannable
        />
      </ReactFlow>

      {/* Selected Node Configuration Drawer / Dialog */}
      {selectedNode && selectedNodeData && (
        <div className="absolute top-4 right-4 w-96 bg-white rounded-2xl border border-gray-200 shadow-xl p-5 z-40 flex flex-col gap-4 animate-in fade-in zoom-in-95 duration-150 max-h-[92vh] overflow-y-auto">
          {/* Header */}
          <div className="flex items-center justify-between pb-3 border-b border-gray-100">
            <div className="flex items-center gap-2 min-w-0">
              {isEditingDrawerTitle ? (
                <input
                  type="text"
                  autoFocus
                  value={drawerTitleDraft}
                  onChange={(e) => setDrawerTitleDraft(e.target.value)}
                  onBlur={() => {
                    const next = drawerTitleDraft.trim();
                    if (next && next !== selectedNodeData.title) {
                      updateSelectedNodeData({
                        originalTitle: selectedNodeData.originalTitle || selectedNodeData.title,
                        title: next,
                      });
                    }
                    setIsEditingDrawerTitle(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      (e.target as HTMLInputElement).blur();
                    } else if (e.key === "Escape") {
                      setIsEditingDrawerTitle(false);
                    }
                  }}
                  className="text-sm font-bold text-gray-900 bg-blue-50/60 border border-blue-400 rounded-lg px-2 py-0.5 focus:outline-none min-w-0 w-44"
                />
              ) : (
                <h3
                  onDoubleClick={() => {
                    setDrawerTitleDraft(selectedNodeData.title || "");
                    setIsEditingDrawerTitle(true);
                  }}
                  title="Double-click to rename"
                  className="text-sm font-bold text-gray-900 truncate cursor-text"
                >
                  {selectedNodeData.title}
                </h3>
              )}
              <span className="text-[9px] font-semibold uppercase tracking-wider text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200/60 shrink-0">
                {selectedNodeData.category}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedNodeId(null);
                setIsDirty(false);
                setIsEditingDrawerTitle(false);
              }}
              className="p-1 rounded-full text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors cursor-pointer shrink-0 ml-2"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-col gap-3.5">
            {/* Description */}
            <p className="text-xs text-gray-500 leading-relaxed">
              {selectedNodeData.subtitle ||
                selectedNodeData.description ||
                "Configure node settings for execution."}
            </p>

            {/* Credential Selection */}
            {requiresCredential && (
              <div className="flex flex-col gap-1 p-3 bg-gray-50 rounded-xl border border-gray-200/80">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-gray-700 flex items-center gap-1.5">
                    <Key className="w-3.5 h-3.5 text-blue-600" />
                    <span>Select Credential</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => loadCredentials()}
                      title="Refresh credentials"
                      aria-label="Refresh credentials"
                      className="text-gray-400 hover:text-blue-600 transition-colors cursor-pointer"
                    >
                      <ArrowsClockwise className="w-3.5 h-3.5" />
                    </button>
                    <Link
                      href="/credentials"
                      target="_blank"
                      className="text-[10px] text-blue-600 hover:underline font-medium"
                    >
                      Manage Keys &rarr;
                    </Link>
                  </div>
                </div>

                <div className="relative mt-1">
                  <select
                    value={selectedNodeData.credentialId || ""}
                    onChange={(e) =>
                      updateSelectedNodeData({ credentialId: e.target.value })
                    }
                    className="w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs font-semibold text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 appearance-none pr-8 cursor-pointer"
                  >
                    <option value="">-- Choose Credential --</option>
                    {matchingCredentials.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.type})
                      </option>
                    ))}
                  </select>
                  <CaretDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
                </div>
                {matchingCredentials.length === 0 && (
                  <p className="text-[11px] text-amber-600 mt-0.5">
                    No matching credentials found. Add one in Credentials.
                  </p>
                )}
                {!selectedNodeData.credentialId && (
                  <p className="text-[11px] text-amber-600 mt-0.5">
                    Required: This executor will fail unless a valid credential is selected.
                  </p>
                )}
              </div>
            )}

            {/* Claude Executor Settings */}
            {selectedNode.type === NodeType.CLAUDE_EXECUTER && (() => {
              const claudeOptions =
                (selectedCredentialId && fetchedModels[`CLAUDE:${selectedCredentialId}`]) || CLAUDE_MODELS;
              return (
              <div className="flex flex-col gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-gray-700 flex items-center justify-between">
                    <span>Claude Model</span>
                    {modelsLoading && <span className="text-[10px] text-blue-600">Fetching from API...</span>}
                  </label>
                  <div className="relative">
                    <select
                      value={selectedNodeData.model || claudeOptions[0]?.value || "claude-3-5-sonnet-20241022"}
                      onChange={(e) => updateSelectedNodeData({ model: e.target.value })}
                      className="w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs font-semibold text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 appearance-none pr-8 cursor-pointer"
                    >
                      {claudeOptions.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                    <CaretDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
                  </div>
                  {modelsError && <p className="text-[11px] text-red-600">{modelsError}</p>}
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-gray-700">Prompt</label>
                  <textarea
                    rows={4}
                    value={selectedNodeData.prompt || ""}
                    onChange={(e) => updateSelectedNodeData({ prompt: e.target.value })}
                    placeholder="Enter prompt for Claude (e.g. Summarize previous result)..."
                    className="px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-sans leading-relaxed"
                  />
                  <p className="text-[11px] text-gray-400">
                    Will receive context from connected nodes automatically.
                  </p>
                </div>
              </div>
              );
            })()}

            {/* OpenAI Executor Settings */}
            {selectedNode.type === NodeType.OPENAI_EXECUTER && (() => {
              const openaiOptions =
                (selectedCredentialId && fetchedModels[`OPENAI:${selectedCredentialId}`]) || OPENAI_MODELS;
              return (
              <div className="flex flex-col gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-gray-700 flex items-center justify-between">
                    <span>OpenAI Model</span>
                    {modelsLoading && <span className="text-[10px] text-blue-600">Fetching from API...</span>}
                  </label>
                  <div className="relative">
                    <select
                      value={selectedNodeData.model || openaiOptions[0]?.value || "gpt-4o"}
                      onChange={(e) => updateSelectedNodeData({ model: e.target.value })}
                      className="w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs font-semibold text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 appearance-none pr-8 cursor-pointer"
                    >
                      {openaiOptions.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                    <CaretDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
                  </div>
                  {modelsError && <p className="text-[11px] text-red-600">{modelsError}</p>}
                </div>

                <div className="flex flex-col gap-1">
                  <div className="flex justify-between items-center text-xs font-semibold text-gray-700">
                    <span>Temperature</span>
                    <span className="font-mono text-blue-600">{selectedNodeData.temperature ?? 0.7}</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={selectedNodeData.temperature ?? 0.7}
                    onChange={(e) => updateSelectedNodeData({ temperature: parseFloat(e.target.value) })}
                    className="w-full accent-blue-600 cursor-pointer"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-gray-700">Prompt</label>
                  <textarea
                    rows={4}
                    value={selectedNodeData.prompt || ""}
                    onChange={(e) => updateSelectedNodeData({ prompt: e.target.value })}
                    placeholder="Enter prompt for OpenAI..."
                    className="px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-sans leading-relaxed"
                  />
                </div>
              </div>
              );
            })()}

            {/* Google Gemini Executor Settings */}
            {selectedNode.type === NodeType.GEMINI_EXECUTER && (() => {
              const geminiOptions =
                (selectedCredentialId && fetchedModels[`GEMINI:${selectedCredentialId}`]) || GEMINI_MODELS;
              return (
              <div className="flex flex-col gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-gray-700 flex items-center justify-between">
                    <span>Gemini Model</span>
                    {modelsLoading && <span className="text-[10px] text-blue-600">Fetching from API...</span>}
                  </label>
                  <div className="relative">
                    <select
                      value={selectedNodeData.model || geminiOptions[0]?.value || "gemini-1.5-flash"}
                      onChange={(e) => updateSelectedNodeData({ model: e.target.value })}
                      className="w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs font-semibold text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 appearance-none pr-8 cursor-pointer"
                    >
                      {geminiOptions.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                    <CaretDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
                  </div>
                  {modelsError && <p className="text-[11px] text-red-600">{modelsError}</p>}
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-gray-700">Prompt</label>
                  <textarea
                    rows={4}
                    value={selectedNodeData.prompt || ""}
                    onChange={(e) => updateSelectedNodeData({ prompt: e.target.value })}
                    placeholder="Enter prompt for Gemini..."
                    className="px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-sans leading-relaxed"
                  />
                </div>
              </div>
              );
            })()}

            {/* PostgreSQL Database Executor */}
            {selectedNode.type === NodeType.POSTGRES_EXECUTER && (() => {
              const queryMode =
                selectedNodeData.queryMode ||
                (selectedNodeData.query?.trim() ? "manual" : "manual");
              const sqlText = selectedNodeData.query || "";
              const paramsString =
                typeof selectedNodeData.params === "string"
                  ? selectedNodeData.params
                  : Array.isArray(selectedNodeData.params)
                    ? JSON.stringify(selectedNodeData.params)
                    : "";

              const handleTestDb = async () => {
                if (!selectedCredentialId) return;
                setPgConnStatus({ loading: true });
                try {
                  const res = await testCredentialConnection(selectedCredentialId);
                  setPgConnStatus({
                    loading: false,
                    ok: true,
                    message: `Connected to "${res.database}" (${res.latencyMs}ms)`,
                  });
                } catch (err: any) {
                  setPgConnStatus({
                    loading: false,
                    ok: false,
                    message: err?.response?.data?.message || err?.message || "Connection failed",
                  });
                }
              };

              const handleToggleSchema = async () => {
                if (!selectedCredentialId) return;
                if (pgSchemaState.expanded) {
                  setPgSchemaState((prev) => ({ ...prev, expanded: false }));
                  return;
                }
                setPgSchemaState({ loading: true, expanded: true });
                try {
                  const data = await getPostgresSchema(selectedCredentialId);
                  setPgSchemaState({ loading: false, expanded: true, data });
                } catch (err: any) {
                  setPgSchemaState({
                    loading: false,
                    expanded: true,
                    error: err?.response?.data?.message || err?.message || "Failed to load schema",
                  });
                }
              };

              const handleRunTestQuery = async () => {
                if (!selectedCredentialId || !sqlText.trim()) return;
                if (/\{\{\s*input(?:\.[a-zA-Z0-9_.]+)?\s*\}\}/.test(sqlText) && !paramsString.trim()) {
                  setPgQueryPreview({
                    loading: false,
                    error:
                      "Query uses {{input}} placeholders. Replace them with sample values or pass a JSON array in Parameters to test-run.",
                  });
                  return;
                }
                setPgQueryPreview({ loading: true });
                try {
                  let parsedParams: any[] | undefined;
                  if (paramsString.trim()) {
                    const parsed = JSON.parse(paramsString);
                    if (!Array.isArray(parsed)) {
                      throw new Error("Parameters must be a JSON array");
                    }
                    parsedParams = parsed;
                  }
                  const result = await runPostgresTestQuery(selectedCredentialId, {
                    query: sqlText,
                    params: parsedParams,
                    runInTransaction: Boolean(selectedNodeData.runInTransaction),
                  });
                  setPgQueryPreview({ loading: false, result });
                } catch (err: any) {
                  setPgQueryPreview({
                    loading: false,
                    error:
                      err?.response?.data?.message ||
                      err?.message ||
                      "Query execution failed",
                  });
                }
              };

              const SQL_SNIPPETS: Array<{ label: string; sql: string }> = [
                {
                  label: "SELECT",
                  sql: "SELECT * FROM table_name ORDER BY id DESC LIMIT 10;",
                },
                {
                  label: "INSERT",
                  sql: "INSERT INTO table_name (payload, created_at) VALUES ($1, NOW()) RETURNING *;",
                },
                {
                  label: "UPDATE",
                  sql: "UPDATE table_name SET status = 'processed' WHERE id = {{input.id}} RETURNING *;",
                },
                {
                  label: "DELETE",
                  sql: "DELETE FROM table_name WHERE id = {{input.id}} RETURNING *;",
                },
              ];

              return (
              <div className="flex flex-col gap-3">
                {/* Connection Test & Schema Browser Controls */}
                {selectedCredentialId && (
                  <div className="flex flex-col gap-2">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={handleTestDb}
                        disabled={pgConnStatus.loading}
                        className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200/70 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle weight="bold" className="w-3.5 h-3.5" />
                        <span>{pgConnStatus.loading ? "Testing..." : "Test Connection"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleToggleSchema}
                        disabled={pgSchemaState.loading}
                        className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-gray-100 hover:bg-gray-200/70 text-gray-700 border border-gray-200 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Table weight="bold" className="w-3.5 h-3.5" />
                        <span>
                          {pgSchemaState.loading
                            ? "Loading..."
                            : pgSchemaState.expanded
                              ? "Hide Tables"
                              : "Browse Tables"}
                        </span>
                      </button>
                    </div>

                    {pgConnStatus.message && (
                      <div
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium flex items-center gap-1.5 border ${
                          pgConnStatus.ok
                            ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                            : "bg-red-50 border-red-200 text-red-700"
                        }`}
                      >
                        {pgConnStatus.ok ? (
                          <CheckCircle weight="fill" className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <WarningCircle weight="fill" className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span className="truncate">{pgConnStatus.message}</span>
                      </div>
                    )}

                    {pgSchemaState.expanded && (
                      <div className="p-2.5 rounded-xl bg-gray-50 border border-gray-200 max-h-44 overflow-y-auto flex flex-col gap-1.5">
                        {pgSchemaState.loading ? (
                          <span className="text-[11px] text-gray-500">Loading database tables...</span>
                        ) : pgSchemaState.error ? (
                          <span className="text-[11px] text-red-600">{pgSchemaState.error}</span>
                        ) : !pgSchemaState.data?.tables?.length ? (
                          <span className="text-[11px] text-gray-500">
                            No user tables found in &ldquo;{pgSchemaState.data?.database}&rdquo;.
                          </span>
                        ) : (
                          <>
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-gray-500">
                              Tables in {pgSchemaState.data.database} (click to query)
                            </div>
                            {pgSchemaState.data.tables.map((t) => {
                              const qualified =
                                t.schema === "public"
                                  ? `"${t.name}"`
                                  : `"${t.schema}"."${t.name}"`;
                              return (
                                <div
                                  key={`${t.schema}.${t.name}`}
                                  className="bg-white rounded-lg border border-gray-200/80 p-1.5 flex flex-col gap-1"
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateSelectedNodeData({
                                        queryMode: "manual",
                                        query: `SELECT * FROM ${qualified} LIMIT 10;`,
                                      })
                                    }
                                    className="text-left text-[11px] font-mono font-bold text-blue-700 hover:underline cursor-pointer flex items-center justify-between"
                                  >
                                    <span>
                                      {t.schema === "public" ? t.name : `${t.schema}.${t.name}`}
                                    </span>
                                    <span className="text-[9px] font-sans text-gray-400">
                                      {t.columns.length} cols
                                    </span>
                                  </button>
                                  <div className="flex flex-wrap gap-1">
                                    {t.columns.slice(0, 8).map((c) => (
                                      <span
                                        key={c.name}
                                        title={`${c.name} (${c.dataType}${c.nullable ? ", nullable" : ""})`}
                                        className="text-[9px] font-mono bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded"
                                      >
                                        {c.name}
                                      </span>
                                    ))}
                                    {t.columns.length > 8 && (
                                      <span className="text-[9px] text-gray-400">
                                        +{t.columns.length - 8}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Query Source Selector */}
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-gray-700">SQL Query Source</label>
                  <div className="relative">
                    <select
                      value={queryMode}
                      onChange={(e) =>
                        updateSelectedNodeData({
                          queryMode: e.target.value as "manual" | "auto",
                        })
                      }
                      className="w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs font-semibold text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 appearance-none pr-8 cursor-pointer"
                    >
                      <option value="manual">Write SQL Query</option>
                      <option value="auto">From previous node (AI / Upstream SQL)</option>
                    </select>
                    <CaretDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
                  </div>
                </div>

                {queryMode === "auto" ? (
                  <p className="text-[11px] text-gray-500 bg-gray-50 border border-gray-200/80 rounded-xl px-3 py-2 leading-relaxed">
                    Executes the SQL query returned by the connected previous node. Markdown SQL code fences are stripped automatically.
                  </p>
                ) : (
                  <>
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-semibold text-gray-700">SQL Query</label>
                        <div className="flex items-center gap-1">
                          {SQL_SNIPPETS.map((snippet) => (
                            <button
                              key={snippet.label}
                              type="button"
                              onClick={() => updateSelectedNodeData({ query: snippet.sql })}
                              className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-gray-100 hover:bg-blue-50 text-gray-600 hover:text-blue-700 border border-gray-200 cursor-pointer transition-colors"
                            >
                              {snippet.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <textarea
                        rows={5}
                        value={sqlText}
                        onChange={(e) => updateSelectedNodeData({ query: e.target.value })}
                        placeholder="SELECT * FROM users LIMIT 10;"
                        className="px-3 py-2 bg-gray-900 text-emerald-400 border border-gray-800 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono leading-relaxed"
                      />
                      <p className="text-[11px] text-gray-400 leading-tight">
                        Supports <code className="text-gray-600 font-mono">$1</code> or{" "}
                        <code className="text-gray-600 font-mono">{"{{input}}"}</code> /{" "}
                        <code className="text-gray-600 font-mono">{"{{input.field}}"}</code> from connected upstream nodes.
                      </p>
                    </div>

                    <div className="flex flex-col gap-1">
                      <label className="text-xs font-semibold text-gray-700">
                        Parameters (Optional JSON Array)
                      </label>
                      <input
                        type="text"
                        value={paramsString}
                        onChange={(e) => updateSelectedNodeData({ params: e.target.value })}
                        placeholder='e.g. ["{{input.email}}", 42]'
                        className="px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono"
                      />
                    </div>
                  </>
                )}

                <label className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={Boolean(selectedNodeData.runInTransaction)}
                    onChange={(e) =>
                      updateSelectedNodeData({ runInTransaction: e.target.checked })
                    }
                    className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>Run inside transaction (BEGIN / COMMIT)</span>
                </label>

                {queryMode === "manual" && (
                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      disabled={
                        pgQueryPreview.loading ||
                        !selectedCredentialId ||
                        !sqlText.trim()
                      }
                      onClick={handleRunTestQuery}
                      className="w-full flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <Play weight="fill" className="w-3 h-3" />
                      <span>
                        {pgQueryPreview.loading ? "Running Query..." : "Run Test Query"}
                      </span>
                    </button>

                    {pgQueryPreview.error && (
                      <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-[11px] font-mono break-words">
                        {pgQueryPreview.error}
                      </div>
                    )}

                    {pgQueryPreview.result && (
                      <div className="rounded-xl border border-gray-200 bg-gray-950 text-gray-100 overflow-hidden">
                        <div className="px-3 py-1.5 bg-gray-900 border-b border-gray-800 flex items-center justify-between text-[10px] font-mono text-emerald-400">
                          <span>
                            {pgQueryPreview.result.command} • {pgQueryPreview.result.rowCount} row(s)
                          </span>
                          <span className="text-gray-400">{pgQueryPreview.result.durationMs}ms</span>
                        </div>
                        <pre className="p-2.5 text-[10px] font-mono text-gray-200 max-h-40 overflow-auto whitespace-pre-wrap break-all">
                          {pgQueryPreview.result.rows.length > 0
                            ? JSON.stringify(pgQueryPreview.result.rows, null, 2)
                            : "Query succeeded with 0 returned rows."}
                        </pre>
                      </div>
                    )}
                  </div>
                )}
              </div>
              );
            })()}

            {/* Email Executor */}
            {selectedNode.type === NodeType.EMAIL_EXECUTER && (
              <div className="flex flex-col gap-2.5">
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-gray-700">Recipient Email (To)</label>
                  <input
                    type="email"
                    value={selectedNodeData.to || ""}
                    onChange={(e) => updateSelectedNodeData({ to: e.target.value })}
                    placeholder="recipient@example.com"
                    className="px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-gray-700">Subject</label>
                  <input
                    type="text"
                    value={selectedNodeData.subject || ""}
                    onChange={(e) => updateSelectedNodeData({ subject: e.target.value })}
                    placeholder="Subject line..."
                    className="px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-gray-700">Email Body Source</label>
                  <div className="relative">
                    <select
                      value={selectedNodeData.bodyMode || "auto"}
                      onChange={(e) =>
                        updateSelectedNodeData({
                          bodyMode: e.target.value as "auto" | "manual",
                        })
                      }
                      className="w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs font-semibold text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 appearance-none pr-8 cursor-pointer"
                    >
                      <option value="auto">From previous node (auto)</option>
                      <option value="manual">Write manually</option>
                    </select>
                    <CaretDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
                  </div>

                  {(selectedNodeData.bodyMode || "auto") === "auto" ? (
                    <p className="text-[11px] text-gray-500 bg-gray-50 border border-gray-200/80 rounded-xl px-3 py-2">
                      Automatically sends the output from the connected previous node.
                    </p>
                  ) : (
                    <textarea
                      rows={4}
                      value={typeof selectedNodeData.body === "string" ? selectedNodeData.body : ""}
                      onChange={(e) => updateSelectedNodeData({ body: e.target.value })}
                      placeholder="Write your email body..."
                      className="px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                  )}
                </div>
              </div>
            )}

            {/* Input Trigger (Empty by default) */}
            {selectedNode.type === NodeType.INPUT_TRIGGER && (
              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-gray-700">Input Prompt / Text</label>
                <textarea
                  rows={5}
                  value={selectedNodeData.prompt ?? selectedNodeData.textValue ?? ""}
                  onChange={(e) =>
                    updateSelectedNodeData({
                      prompt: e.target.value,
                      textValue: e.target.value,
                    })
                  }
                  placeholder="Enter text here..."
                  className="px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-sans leading-relaxed"
                />
                <p className="text-[11px] text-gray-400">
                  Initial input injected into the workflow execution graph.
                </p>
              </div>
            )}

            {/* Browser Trigger */}
            {selectedNode.type === NodeType.BROWSER_TRIGGER && (
              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-gray-700">Target URL to Scrape</label>
                <input
                  type="url"
                  value={selectedNodeData.urlForm || selectedNodeData.browserUrl || ""}
                  onChange={(e) =>
                    updateSelectedNodeData({
                      urlForm: e.target.value,
                      browserUrl: e.target.value,
                    })
                  }
                  placeholder="https://www.google.com"
                  className="px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono"
                />
                <p className="text-[11px] text-gray-400 leading-tight">
                  Playwright headless Chromium will visit this URL and extract page title &amp; text body.
                </p>
              </div>
            )}

            {/* HTTP Trigger / Outbound Request */}
            {selectedNode.type === NodeType.HTTP_TRIGGER && (
              <div className="flex flex-col gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-gray-700">HTTP Method</label>
                  <div className="relative">
                    <select
                      value={selectedNodeData.method || selectedNodeData.httpMethod || "GET"}
                      onChange={(e) =>
                        updateSelectedNodeData({
                          method: e.target.value,
                          httpMethod: e.target.value,
                        })
                      }
                      className="w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs font-semibold text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 appearance-none pr-8 cursor-pointer"
                    >
                      <option value="GET">GET</option>
                      <option value="POST">POST</option>
                      <option value="PUT">PUT</option>
                      <option value="PATCH">PATCH</option>
                    </select>
                    <CaretDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-gray-700">Request URL</label>
                  <input
                    type="url"
                    value={selectedNodeData.url || selectedNodeData.endpointUrl || ""}
                    onChange={(e) =>
                      updateSelectedNodeData({
                        url: e.target.value,
                        endpointUrl: e.target.value,
                      })
                    }
                    placeholder="https://api.example.com/data"
                    className="px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono"
                  />
                </div>

                {["POST", "PUT", "PATCH"].includes(
                  (selectedNodeData.method || selectedNodeData.httpMethod || "GET").toUpperCase(),
                ) && (
                  <div className="flex flex-col gap-1">
                    <label className="text-xs font-semibold text-gray-700">JSON Body</label>
                    <textarea
                      rows={4}
                      value={
                        typeof selectedNodeData.body === "string"
                          ? selectedNodeData.body
                          : selectedNodeData.requestBody ||
                            (selectedNodeData.body ? JSON.stringify(selectedNodeData.body, null, 2) : "{}")
                      }
                      onChange={(e) =>
                        updateSelectedNodeData({
                          requestBody: e.target.value,
                          body: safeParseJson(e.target.value),
                        })
                      }
                      className="px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono"
                    />
                  </div>
                )}
              </div>
            )}

            {/* Webhook Trigger Settings */}
            {selectedNode.type === NodeType.WEBHOOK_TRIGGER && (() => {
              const defaultWebhookUrl = `${(process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/api\/?$/, "")}/api/webhooks/${workflowId}`;
              const webhookUrlValue = selectedNodeData.url || defaultWebhookUrl;
              return (
              <div className="flex flex-col gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-gray-700">Webhook Endpoint URL</label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="url"
                      value={webhookUrlValue}
                      onChange={(e) => updateSelectedNodeData({ url: e.target.value })}
                      placeholder={defaultWebhookUrl}
                      className="flex-1 px-3 py-2 bg-white border border-gray-200 rounded-xl text-[11px] text-gray-900 font-mono focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                    <button
                      type="button"
                      onClick={() => navigator.clipboard.writeText(webhookUrlValue)}
                      className="px-2.5 py-2 bg-blue-50 hover:bg-blue-100 text-blue-700 text-[11px] font-semibold rounded-xl border border-blue-200 transition-colors cursor-pointer"
                    >
                      Copy
                    </button>
                  </div>
                  <p className="text-[11px] text-gray-400">
                    Send an HTTP request to this URL to trigger the workflow with its payload.
                  </p>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-gray-700">Allowed Method</label>
                  <div className="relative">
                    <select
                      value={selectedNodeData.method || "POST"}
                      onChange={(e) => updateSelectedNodeData({ method: e.target.value })}
                      className="w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs font-semibold text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 appearance-none pr-8 cursor-pointer"
                    >
                      <option value="POST">POST</option>
                      <option value="GET">GET</option>
                      <option value="PUT">PUT</option>
                      <option value="ANY">ANY</option>
                    </select>
                    <CaretDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-gray-700">Webhook Secret (Optional)</label>
                  <input
                    type="password"
                    value={selectedNodeData.secret || ""}
                    onChange={(e) => updateSelectedNodeData({ secret: e.target.value })}
                    placeholder="Verified via x-webhook-secret header"
                    className="px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-gray-700">Test Payload (JSON for manual Run)</label>
                  <textarea
                    rows={3}
                    value={
                      typeof selectedNodeData.body === "string"
                        ? selectedNodeData.body
                        : selectedNodeData.requestBody ||
                          (selectedNodeData.body ? JSON.stringify(selectedNodeData.body, null, 2) : "{}")
                    }
                    onChange={(e) =>
                      updateSelectedNodeData({
                        requestBody: e.target.value,
                        body: safeParseJson(e.target.value),
                      })
                    }
                    className="px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono"
                  />
                </div>
              </div>
              );
            })()}

            {/* Google Form */}
            {selectedNode.type === NodeType.GOOGLE_FORM_EXECUTER && (
              <div className="flex flex-col gap-2.5">
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-gray-700">Google Form URL</label>
                  <input
                    type="url"
                    value={selectedNodeData.formUrl || ""}
                    onChange={(e) => updateSelectedNodeData({ formUrl: e.target.value })}
                    placeholder="https://docs.google.com/forms/d/e/.../viewform"
                    className="px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono"
                  />
                </div>
              </div>
            )}

            {/* If / Else */}
            {selectedNode.type === NodeType.IF_ELSE_EXECUTER && (
              <div className="flex flex-col gap-2.5">
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-gray-700">Condition Expression</label>
                  <input
                    type="text"
                    value={selectedNodeData.condition || ""}
                    onChange={(e) => updateSelectedNodeData({ condition: e.target.value })}
                    placeholder="{{input.value}} === true"
                    className="px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono"
                  />
                </div>
              </div>
            )}

            {/* Switch */}
            {selectedNode.type === NodeType.SWITCH_EXECUTER && (
              <div className="flex flex-col gap-2.5">
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-gray-700">Switch Expression</label>
                  <input
                    type="text"
                    value={selectedNodeData.expression || ""}
                    onChange={(e) => updateSelectedNodeData({ expression: e.target.value })}
                    placeholder="{{input.status}}"
                    className="px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-gray-700">Cases (comma-separated)</label>
                  <input
                    type="text"
                    value={
                      Array.isArray(selectedNodeData.cases)
                        ? selectedNodeData.cases.join(", ")
                        : selectedNodeData.cases || ""
                    }
                    onChange={(e) =>
                      updateSelectedNodeData({
                        cases: e.target.value.split(",").map((s) => s.trim()).filter(Boolean),
                      })
                    }
                    placeholder="success, error, default"
                    className="px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono"
                  />
                </div>
              </div>
            )}

            {/* Code */}
            {selectedNode.type === NodeType.CODE_EXECUTER && (
              <div className="flex flex-col gap-2.5">
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-gray-700">JavaScript Code</label>
                  <textarea
                    rows={6}
                    value={selectedNodeData.code || ""}
                    onChange={(e) => updateSelectedNodeData({ code: e.target.value })}
                    placeholder="return { result: input };"
                    className="px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono"
                  />
                </div>
              </div>
            )}

            {/* Output Node: Answer Only / Raw Payload selector */}
            {selectedNode.type === NodeType.OUTPUT && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-gray-700">
                    {outputViewMode === "text" ? "Answer Only" : "Raw Execution Payload"}
                  </span>
                  <div className="inline-flex rounded-lg bg-gray-100 p-0.5 border border-gray-200">
                    <button
                      type="button"
                      onClick={() => setOutputViewMode("text")}
                      className={`px-2 py-0.5 text-[10px] font-semibold rounded-md transition-colors cursor-pointer ${
                        outputViewMode === "text"
                          ? "bg-white text-blue-600 shadow-xs"
                          : "text-gray-500 hover:text-gray-800"
                      }`}
                    >
                      Text Only
                    </button>
                    <button
                      type="button"
                      onClick={() => setOutputViewMode("raw")}
                      className={`px-2 py-0.5 text-[10px] font-semibold rounded-md transition-colors cursor-pointer ${
                        outputViewMode === "raw"
                          ? "bg-white text-blue-600 shadow-xs"
                          : "text-gray-500 hover:text-gray-800"
                      }`}
                    >
                      Raw JSON
                    </button>
                  </div>
                </div>
                <textarea
                  rows={8}
                  readOnly
                  value={
                    selectedNodeData.outputData !== null && selectedNodeData.outputData !== undefined
                      ? outputViewMode === "text"
                        ? formatCleanOutput(selectedNodeData.outputData)
                        : typeof selectedNodeData.outputData === "string"
                          ? selectedNodeData.outputData
                          : JSON.stringify(selectedNodeData.outputData, null, 2)
                      : "No output payload received yet. Run workflow to inspect data."
                  }
                  className={
                    outputViewMode === "text"
                      ? "px-3 py-2 bg-gray-50 text-gray-900 text-xs border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 leading-relaxed"
                      : "px-3 py-2 bg-gray-900 text-emerald-400 font-mono text-xs border border-gray-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  }
                />
              </div>
            )}

            {/* Actions: Save Dialog & Delete Node */}
            <div className="pt-2 flex flex-col gap-2 border-t border-gray-100 mt-2">
              <button
                type="button"
                onClick={handleSaveDialog}
                className={`w-full flex items-center justify-center gap-2 py-2 rounded-xl text-xs font-semibold transition-all ${
                  isDirty
                    ? "text-white bg-blue-600 hover:bg-blue-700 shadow-xs cursor-pointer"
                    : "text-gray-400 bg-gray-100 border border-gray-200 cursor-default"
                }`}
              >
                <FloppyDiskBackIcon weight="fill" className="w-3.5 h-3.5" />
                <span>{isSaved ? "Saved!" : "Save Node Settings"}</span>
              </button>

              {!isCompleted && (
                <button
                  type="button"
                  onClick={() => handleDeleteNode(selectedNode.id)}
                  className="w-full flex items-center justify-center gap-2 py-2 rounded-xl text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 border border-red-200/60 transition-colors cursor-pointer"
                >
                  <Trash className="w-3.5 h-3.5" />
                  <span>Delete Node</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function safeParseJson(val: any) {
  if (typeof val !== "string") return val;
  try {
    return JSON.parse(val);
  } catch {
    return {};
  }
}

export default function EditorCanvas(props: EditorCanvasProps) {
  return (
    <ReactFlowProvider>
      <InnerEditorCanvas {...props} />
    </ReactFlowProvider>
  );
}
