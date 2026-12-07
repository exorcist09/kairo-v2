import type { Request, Response } from "express";
import { getUserId } from "../workflows/workflow.controller";
import * as workflowService from "./credentials.service";

export const getAllCredentialsController = async (
  req: Request,
  res: Response,
) => {
  try {
    const userId = getUserId(req);

    if (!userId) {
      return res.status(400).json({
        message: "User Not found",
      });
    }

    const credentials = await workflowService.getAll(userId);

    return res.status(200).json({
      message: "Credentials fetched successfully",
      credentials,
    });
  } catch (error) {
    return res.status(400).json({
      message:
        error instanceof Error ? error.message : "Failed to fetch credentials",
    });
  }
};

export const savecredentialsController = async (
  req: Request,
  res: Response,
) => {
  try {
    const userId = getUserId(req);

    if (!userId) {
      return res.status(400).json({
        message: "User Not found",
      });
    }

    const { type, name, value } = req.body;

    const credential = await workflowService.save(userId, type, name, value);

    return res.status(200).json({
      message: "Credentails Saved",
      credential,
    });
  } catch (error) {
    return res.status(400).json({
      message:
        error instanceof Error ? error.message : "Failed to save credentials",
    });
  }
};

export const deleteCredentialController = async (
  req: Request,
  res: Response,
) => {
  try {
    const userId = getUserId(req);

    if (!userId) {
      return res.status(400).json({
        message: "User Not found",
      });
    }

    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

    if (!id) {
      return res.status(400).json({
        message: "Credential ID is required",
      });
    }

    await workflowService.remove(userId, id);

    return res.status(200).json({
      message: "Credential deleted successfully",
    });
  } catch (error) {
    return res.status(400).json({
      message:
        error instanceof Error ? error.message : "Failed to delete credential",
    });
  }
};

export const getCredentialModelsController = async (
  req: Request,
  res: Response,
) => {
  try {
    const userId = getUserId(req);
    if (!userId) {
      return res.status(400).json({ message: "User Not found" });
    }

    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    if (!id) {
      return res.status(400).json({ message: "Credential ID is required" });
    }

    const provider = typeof req.query.provider === "string" ? req.query.provider : undefined;
    const models = await workflowService.listModels(userId, id, provider);

    return res.status(200).json({ models });
  } catch (error) {
    return res.status(400).json({
      message: error instanceof Error ? error.message : "Failed to fetch models",
    });
  }
};

export const testPostgresPayloadController = async (
  req: Request,
  res: Response,
) => {
  try {
    const userId = getUserId(req);
    if (!userId) {
      return res.status(400).json({ message: "User Not found" });
    }

    const { value } = req.body || {};
    if (typeof value !== "string" || !value.trim()) {
      return res.status(400).json({ message: "Connection value is required" });
    }

    const result = await workflowService.testPostgresPayload(value);
    return res.status(200).json(result);
  } catch (error) {
    return res.status(400).json({
      message:
        error instanceof Error ? error.message : "Failed to connect to PostgreSQL",
    });
  }
};

export const testCredentialController = async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    if (!userId) {
      return res.status(400).json({ message: "User Not found" });
    }

    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    if (!id) {
      return res.status(400).json({ message: "Credential ID is required" });
    }

    const result = await workflowService.testCredentialById(userId, id);
    return res.status(200).json(result);
  } catch (error) {
    return res.status(400).json({
      message:
        error instanceof Error ? error.message : "Failed to test credential",
    });
  }
};

export const getPostgresSchemaController = async (
  req: Request,
  res: Response,
) => {
  try {
    const userId = getUserId(req);
    if (!userId) {
      return res.status(400).json({ message: "User Not found" });
    }

    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    if (!id) {
      return res.status(400).json({ message: "Credential ID is required" });
    }

    const schema = await workflowService.getPostgresSchemaById(userId, id);
    return res.status(200).json(schema);
  } catch (error) {
    return res.status(400).json({
      message:
        error instanceof Error ? error.message : "Failed to inspect database schema",
    });
  }
};

export const runPostgresQueryController = async (
  req: Request,
  res: Response,
) => {
  try {
    const userId = getUserId(req);
    if (!userId) {
      return res.status(400).json({ message: "User Not found" });
    }

    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    if (!id) {
      return res.status(400).json({ message: "Credential ID is required" });
    }

    const { query, params, runInTransaction } = req.body || {};
    if (typeof query !== "string" || !query.trim()) {
      return res.status(400).json({ message: "SQL query is required" });
    }

    let parsedParams: any[] | undefined;
    if (Array.isArray(params)) {
      parsedParams = params;
    } else if (typeof params === "string" && params.trim()) {
      try {
        const parsed = JSON.parse(params);
        if (!Array.isArray(parsed)) {
          return res.status(400).json({ message: "Parameters must be a JSON array" });
        }
        parsedParams = parsed;
      } catch {
        return res.status(400).json({ message: "Parameters must be valid JSON" });
      }
    }

    const result = await workflowService.runPostgresQueryById(
      userId,
      id,
      query,
      parsedParams,
      Boolean(runInTransaction),
    );
    return res.status(200).json(result);
  } catch (error) {
    return res.status(400).json({
      message:
        error instanceof Error ? error.message : "Failed to execute SQL query",
    });
  }
};

