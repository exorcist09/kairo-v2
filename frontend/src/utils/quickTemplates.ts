import { CanvasConnectionPayload, CanvasNodePayload } from "@/api/workflow.api";
import { NodeType } from "@/utils/constants";

export interface QuickTemplate {
  id: string;
  name: string;
  description: string;
  buildCanvas: () => {
    nodes: CanvasNodePayload[];
    connections: CanvasConnectionPayload[];
  };
}

function createId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `node-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function chainConnections(nodeIds: string[]): CanvasConnectionPayload[] {
  const connections: CanvasConnectionPayload[] = [];
  for (let i = 0; i < nodeIds.length - 1; i++) {
    connections.push({
      fromNodeId: nodeIds[i],
      toNodeId: nodeIds[i + 1],
      fromOutput: "main",
      toInput: "main",
    });
  }
  return connections;
}

export const QUICK_TEMPLATES: QuickTemplate[] = [
  {
    id: "webhook-ingestion",
    name: "Webhook Ingestion",
    description: "Listen for external webhooks and pipe validated payloads directly into database.",
    buildCanvas: () => {
      const webhookId = createId();
      const validateId = createId();
      const postgresId = createId();
      const outputId = createId();

      const nodes: CanvasNodePayload[] = [
        {
          id: webhookId,
          name: "Webhook Trigger",
          type: NodeType.WEBHOOK_TRIGGER,
          position: { x: 100, y: 180 },
          data: {
            title: "Webhook Trigger",
            subtitle: "Receive incoming payloads from external services",
            category: "trigger",
            iconName: "webhook",
            status: "idle",
            cost: 0,
          },
        },
        {
          id: validateId,
          name: "Validate Payload",
          type: NodeType.GEMINI_EXECUTER,
          position: { x: 360, y: 180 },
          data: {
            title: "Validate Payload",
            originalTitle: "Google Gemini",
            subtitle: "Gemini 1.5 Pro & Flash multimodal intelligence",
            category: "ai",
            iconName: "gemini",
            status: "idle",
            cost: 2,
            credentialId: "",
            model: "gemini-1.5-flash",
            prompt:
              "Return only a valid PostgreSQL INSERT statement into webhook_events (payload, received_at) VALUES ('{\"event\":\"webhook_received\"}', NOW());",
          },
        },
        {
          id: postgresId,
          name: "PostgreSQL Database",
          type: NodeType.POSTGRES_EXECUTER,
          position: { x: 620, y: 180 },
          data: {
            title: "PostgreSQL Database",
            subtitle: "Execute SQL queries, updates, and transactions",
            category: "action",
            iconName: "postgres",
            status: "idle",
            cost: 2,
            credentialId: "",
            query: "INSERT INTO webhook_events (payload, received_at) VALUES ($1, NOW());",
          },
        },
        {
          id: outputId,
          name: "Output",
          type: NodeType.OUTPUT,
          position: { x: 880, y: 180 },
          data: {
            title: "Output",
            subtitle: "Collect and return workflow final results",
            category: "trigger",
            iconName: "output",
            status: "idle",
            cost: 0,
            outputData: null,
          },
        },
      ];

      return {
        nodes,
        connections: chainConnections([webhookId, validateId, postgresId, outputId]),
      };
    },
  },
  {
    id: "scheduled-cron-sync",
    name: "Scheduled Cron Sync",
    description: "Automated recurring pipeline for snapshots, indexing, and cold storage backups.",
    buildCanvas: () => {
      const httpId = createId();
      const aiId = createId();
      const emailId = createId();
      const outputId = createId();

      const nodes: CanvasNodePayload[] = [
        {
          id: httpId,
          name: "Fetch Snapshot",
          type: NodeType.HTTP_TRIGGER,
          position: { x: 100, y: 180 },
          data: {
            title: "Fetch Snapshot",
            originalTitle: "HTTP Request",
            subtitle: "Trigger via HTTP or make outbound REST API requests",
            category: "trigger",
            iconName: "http",
            status: "idle",
            cost: 0,
            method: "GET",
            url: "https://jsonplaceholder.typicode.com/posts/1",
            headers: {},
          },
        },
        {
          id: aiId,
          name: "Summarize Snapshot",
          type: NodeType.OPENAI_EXECUTER,
          position: { x: 360, y: 180 },
          data: {
            title: "Summarize Snapshot",
            originalTitle: "OpenAI GPT",
            subtitle: "GPT-4o & GPT-4o-mini completion and reasoning",
            category: "ai",
            iconName: "openai",
            status: "idle",
            cost: 3,
            credentialId: "",
            model: "gpt-4o-mini",
            temperature: 0.7,
            prompt: "Summarize the fetched snapshot status and produce a concise sync report.",
          },
        },
        {
          id: emailId,
          name: "Backup Summary Email",
          type: NodeType.EMAIL_EXECUTER,
          position: { x: 620, y: 180 },
          data: {
            title: "Backup Summary Email",
            originalTitle: "Send Email",
            subtitle: "Deliver transactional emails via SMTP",
            category: "action",
            iconName: "email",
            status: "idle",
            cost: 1,
            credentialId: "",
            from: "notifications@kairo.dev",
            to: "",
            subject: "Scheduled Cron Sync Completed",
            body: "",
          },
        },
        {
          id: outputId,
          name: "Output",
          type: NodeType.OUTPUT,
          position: { x: 880, y: 180 },
          data: {
            title: "Output",
            subtitle: "Collect and return workflow final results",
            category: "trigger",
            iconName: "output",
            status: "idle",
            cost: 0,
            outputData: null,
          },
        },
      ];

      return {
        nodes,
        connections: chainConnections([httpId, aiId, emailId, outputId]),
      };
    },
  },
  {
    id: "ai-reasoning-pipeline",
    name: "AI Reasoning Pipeline",
    description: "Analyze incoming support logs with Kai AI and dispatch structured email alerts.",
    buildCanvas: () => {
      const inputId = createId();
      const claudeId = createId();
      const emailId = createId();
      const outputId = createId();

      const nodes: CanvasNodePayload[] = [
        {
          id: inputId,
          name: "Support Logs Input",
          type: NodeType.INPUT_TRIGGER,
          position: { x: 100, y: 180 },
          data: {
            title: "Support Logs Input",
            originalTitle: "Input Trigger",
            subtitle: "Provide initial text prompt or structured data",
            category: "trigger",
            iconName: "input",
            status: "idle",
            cost: 0,
            prompt:
              "ERROR [2026-12-07] Payment gateway timeout on checkout-service (userId: usr_9281, latency: 15200ms)",
          },
        },
        {
          id: claudeId,
          name: "Kai AI Reasoning",
          type: NodeType.CLAUDE_EXECUTER,
          position: { x: 360, y: 180 },
          data: {
            title: "Kai AI Reasoning",
            originalTitle: "Anthropic Claude",
            subtitle: "Claude 3.5 Sonnet & Haiku text reasoning",
            category: "ai",
            iconName: "claude",
            status: "idle",
            cost: 3,
            credentialId: "",
            model: "claude-3-5-sonnet-20241022",
            prompt:
              "Analyze the incoming support log, classify severity (P1-P3), identify root cause, and produce a concise structured alert summary.",
          },
        },
        {
          id: emailId,
          name: "Email Alert",
          type: NodeType.EMAIL_EXECUTER,
          position: { x: 620, y: 180 },
          data: {
            title: "Email Alert",
            originalTitle: "Send Email",
            subtitle: "Send automated email alerts to your team",
            category: "action",
            iconName: "email",
            status: "idle",
            cost: 1,
            credentialId: "",
            to: "oncall@example.com",
            subject: "Kai AI Support Alert",
            bodyMode: "auto",
            body: "",
          },
        },
        {
          id: outputId,
          name: "Output",
          type: NodeType.OUTPUT,
          position: { x: 880, y: 180 },
          data: {
            title: "Output",
            subtitle: "Collect and return workflow final results",
            category: "trigger",
            iconName: "output",
            status: "idle",
            cost: 0,
            outputData: null,
          },
        },
      ];

      return {
        nodes,
        connections: chainConnections([inputId, claudeId, emailId, outputId]),
      };
    },
  },
];
