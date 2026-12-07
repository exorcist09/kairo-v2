import { Router } from "express";
import * as credentialsController from "./credentials.controller";

const credentialsRouter = Router();

credentialsRouter.get("/", credentialsController.getAllCredentialsController);

credentialsRouter.post(
  "/postgres/test",
  credentialsController.testPostgresPayloadController,
);

credentialsRouter.get(
  "/:id/models",
  credentialsController.getCredentialModelsController,
);

credentialsRouter.post(
  "/:id/test",
  credentialsController.testCredentialController,
);

credentialsRouter.get(
  "/:id/schema",
  credentialsController.getPostgresSchemaController,
);

credentialsRouter.post(
  "/:id/query",
  credentialsController.runPostgresQueryController,
);

credentialsRouter.post(
  "/save",
  credentialsController.savecredentialsController,
);

credentialsRouter.delete(
  "/:id",
  credentialsController.deleteCredentialController,
);

export default credentialsRouter;

