import type { Request, Response } from "express";
import { getUserId } from "../workflows/workflow.controller";
import { startWorkflowExecution } from "./execution.service";
import { prisma } from "../lib/prisma";

export const executeWorkflowController = async (
  req: Request,
  res: Response,
) => {
  try {
    //  POST /workflows/:id/execute
    // get workflow id from the url of post request
    const workflowId = req.params.id;

    if (!workflowId || Array.isArray(workflowId)) {
      return res.status(400).json({
        message: "Invalid workflow ID",
      });
    }
    const userId = getUserId(req);

    const result = await startWorkflowExecution(workflowId, userId);

    return res.status(202).json(result);
  } catch (error: any) {
    console.error("Execute workflow controller error:", error);
    const message = error instanceof Error ? error.message : "Failed to execute workflow";
    const status = message.includes("Token") || message.includes("jwt") ? 401 : 400;
    return res.status(status).json({
      message,
    });
  }
};

export const triggerWebhookController = async (req: Request, res: Response) => {
  try {
    const workflowId = req.params.workflowId;
    if (!workflowId || Array.isArray(workflowId)) {
      return res.status(400).json({ message: "Invalid workflow ID" });
    }

    const workflow = await prisma.workflow.findUnique({
      where: { id: workflowId },
      include: { nodes: true },
    });

    if (!workflow) {
      return res.status(404).json({ message: "Workflow not found" });
    }

    const webhookNode = workflow.nodes.find((n) => n.type === "WEBHOOK_TRIGGER");
    if (!webhookNode) {
      return res.status(404).json({ message: "Workflow has no Webhook Trigger node" });
    }

    const nodeData = (webhookNode.data as Record<string, any>) || {};
    const allowedMethod = String(nodeData.method || "ANY").toUpperCase();
    if (allowedMethod !== "ANY" && req.method.toUpperCase() !== allowedMethod) {
      return res.status(405).json({
        message: `Method ${req.method} not allowed. Expected ${allowedMethod}.`,
      });
    }

    if (nodeData.secret) {
      const provided = req.headers["x-webhook-secret"] || req.query.secret;
      if (provided !== nodeData.secret) {
        return res.status(401).json({ message: "Invalid webhook secret" });
      }
    }

    const webhookPayload = {
      received: true,
      method: req.method,
      query: req.query,
      headers: req.headers,
      body: req.body,
      receivedAt: new Date().toISOString(),
    };

    const result = await startWorkflowExecution(workflowId, workflow.userId, webhookPayload);
    return res.status(202).json(result);
  } catch (error: any) {
    console.error("Webhook trigger controller error:", error);
    const message = error instanceof Error ? error.message : "Failed to trigger webhook";
    return res.status(400).json({ message });
  }
};
