import { Router } from "express";
import { getNotificationsController } from "./notifications.controller";

const notificationsRouter = Router();

notificationsRouter.get("/", getNotificationsController);

export default notificationsRouter;
