import axiosInstance from "./axios";

interface CredentialData {
  type: string;
  name: string;
  value: string;
}

export const getCredentials = async () => {
  const response = await axiosInstance.get("/credentials/");

  return response.data;
};

export const saveCredentials = async (data: CredentialData) => {
  const response = await axiosInstance.post("/credentials/save", data);

  return response.data;
};

export const deleteCredential = async (id: string) => {
  const response = await axiosInstance.delete(`/credentials/${id}`);

  return response.data;
};

export const getCredentialModels = async (id: string, provider?: string) => {
  const response = await axiosInstance.get(`/credentials/${id}/models`, {
    params: provider ? { provider } : undefined,
  });

  return response.data as { models: Array<{ value: string; label: string }> };
};

export interface PostgresConnectionTestResult {
  connected: boolean;
  database: string;
  username: string;
  version: string;
  latencyMs: number;
}

export interface PostgresTableColumn {
  name: string;
  dataType: string;
  nullable: boolean;
  defaultValue: string | null;
}

export interface PostgresTableSchema {
  schema: string;
  name: string;
  type: string;
  columns: PostgresTableColumn[];
}

export interface PostgresSchemaResponse {
  database: string;
  tables: PostgresTableSchema[];
}

export interface PostgresQueryResult {
  query: string;
  command: string;
  rowCount: number;
  rows: Record<string, any>[];
  fields: Array<{ name: string; dataTypeID: number }>;
  durationMs: number;
}

export const testPostgresConnectionPayload = async (value: string) => {
  const response = await axiosInstance.post("/credentials/postgres/test", {
    value,
  });
  return response.data as PostgresConnectionTestResult;
};

export const testCredentialConnection = async (id: string) => {
  const response = await axiosInstance.post(`/credentials/${id}/test`);
  return response.data as PostgresConnectionTestResult;
};

export const getPostgresSchema = async (id: string) => {
  const response = await axiosInstance.get(`/credentials/${id}/schema`);
  return response.data as PostgresSchemaResponse;
};

export const runPostgresTestQuery = async (
  id: string,
  payload: { query: string; params?: any[]; runInTransaction?: boolean },
) => {
  const response = await axiosInstance.post(`/credentials/${id}/query`, payload);
  return response.data as PostgresQueryResult;
};

