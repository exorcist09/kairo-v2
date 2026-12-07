import type { Request, Response } from "express";
import { getUserId } from "../workflows/workflow.controller";
import { getUserNotifications } from "./notifications.service";

export const getNotificationsController = async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    if (!userId) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const notifications = await getUserNotifications(userId);
    return res.status(200).json({ notifications });
  } catch (error) {
    return res.status(400).json({
      message: error instanceof Error ? error.message : "Failed to fetch notifications",
    });
  }
};
