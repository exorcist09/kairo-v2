import { describe, expect, test } from "bun:test";
import { parsePostgresCredentialValue } from "./postgres";
import {
  bindQueryParameters,
  executePostgres,
  parseExplicitParams,
  stripSqlCodeFences,
} from "../execution/executors/postgresql.executor";

describe("parsePostgresCredentialValue", () => {
  test("parses structured JSON connection fields", () => {
    const cfg = parsePostgresCredentialValue(
      JSON.stringify({
        host: "db.example.com",
        port: 5432,
        database: "kairo",
        username: "postgres",
        password: "secret",
        ssl: true,
      }),
    );

    expect(cfg).toEqual({
      host: "db.example.com",
      port: 5432,
      database: "kairo",
      user: "postgres",
      password: "secret",
      ssl: true,
    });
  });

  test("parses postgresql:// connection URI and detects sslmode=require", () => {
    const cfg = parsePostgresCredentialValue(
      "postgresql://admin:pwd@ep-cool.neon.tech:5432/neondb?sslmode=require",
    );

    expect(cfg).toEqual({
      connectionString:
        "postgresql://admin:pwd@ep-cool.neon.tech:5432/neondb?sslmode=require",
      ssl: true,
    });
  });

  test("parses JSON with connectionString and explicit ssl", () => {
    const cfg = parsePostgresCredentialValue(
      JSON.stringify({
        connectionString: "postgres://user:pass@localhost:5432/app",
        ssl: false,
      }),
    );

    expect(cfg).toEqual({
      connectionString: "postgres://user:pass@localhost:5432/app",
      ssl: false,
    });
  });

  test("throws clear error on missing host/database/username", () => {
    expect(() =>
      parsePostgresCredentialValue(JSON.stringify({ host: "localhost" })),
    ).toThrow(/host, database, and username/i);
  });

  test("throws clear error on invalid format", () => {
    expect(() => parsePostgresCredentialValue("not-json-or-uri")).toThrow(
      /Invalid PostgreSQL credential format/i,
    );
  });
});

describe("executePostgres validation", () => {
  test("throws if credentialId is missing", async () => {
    await expect(
      executePostgres(
        {
          id: "n1",
          name: "Postgres",
          type: "POSTGRES_EXECUTER",
          workflowId: "wf1",
          position: {},
          data: { query: "SELECT 1;" },
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        { results: {}, connections: [] },
      ),
    ).rejects.toThrow("PostgreSQL credential is required");
  });
});

describe("SQL parameter binding & code fence stripping", () => {
  test("strips markdown SQL code fences from AI output", () => {
    expect(stripSqlCodeFences("```sql\nSELECT * FROM users;\n```")).toBe(
      "SELECT * FROM users;",
    );
    expect(stripSqlCodeFences("```\nSELECT 1;\n```")).toBe("SELECT 1;");
  });

  test("binds {{input}} and {{input.field}} safely into positional $1, $2", () => {
    const bound = bindQueryParameters(
      "INSERT INTO users (email, name) VALUES ('{{input.email}}', {{input.name}}) RETURNING *;",
      [{ email: "ada@example.com", name: "Ada" }],
    );

    expect(bound.query).toBe(
      "INSERT INTO users (email, name) VALUES ($1, $2) RETURNING *;",
    );
    expect(bound.params).toEqual(["ada@example.com", "Ada"]);
  });

  test("binds $1 directly to upstream result when no explicit params given", () => {
    const bound = bindQueryParameters(
      "INSERT INTO webhook_events (payload, received_at) VALUES ($1, NOW());",
      [{ response: '{"event":"paid"}' }],
    );

    expect(bound.query).toBe(
      "INSERT INTO webhook_events (payload, received_at) VALUES ($1, NOW());",
    );
    expect(bound.params).toEqual(['{"event":"paid"}']);
  });

  test("resolves explicit JSON params containing {{input.field}}", () => {
    const params = parseExplicitParams('["{{input.id}}", "active"]', [
      { id: 42 },
    ]);
    expect(params).toEqual([42, "active"]);
  });

  test("throws when $1 is used with no upstream node and no explicit params", () => {
    expect(() =>
      bindQueryParameters("SELECT * FROM users WHERE id = $1;", []),
    ).toThrow(/no upstream node is connected/i);
  });
});
