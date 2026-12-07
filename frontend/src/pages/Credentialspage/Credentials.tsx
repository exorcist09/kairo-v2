"use client";

import {
  CheckCircle,
  Database,
  Eye,
  EyeClosed,
  Key,
  Plus,
  Trash,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import {
  testCredentialConnection,
  testPostgresConnectionPayload,
} from "@/api/credentials.api";
import DeleteCredentialModal from "@/shared/DeleteCredentialModal";
import { CredentialListSkeleton } from "@/shared/Skeleton";
import {
  type CredentialItem,
  useCredentialStore,
} from "@/zusstore/credential.store";

const PROVIDER_OPTIONS = [
  {
    value: "Anthropic Claude",
    label: "Anthropic Claude",
    placeholder: "sk-ant-api03-••••••••••••••••",
  },
  {
    value: "OpenAI",
    label: "OpenAI API",
    placeholder: "sk-proj-••••••••••••••••",
  },
  {
    value: "Google Gemini",
    label: "Google Gemini",
    placeholder: "AIzaSy••••••••••••••••",
  },
  { value: "Slack", label: "Slack Bot", placeholder: "xoxb-••••••••••••••••" },
  { value: "Email", label: "Email (SMTP JSON)", placeholder: '{"host":"smtp.mail.com","port":587,"username":"user","password":"pwd"}' },
  {
    value: "PostgreSQL",
    label: "PostgreSQL Database",
    placeholder: "postgresql://postgres:password@localhost:5432/app",
  },
  {
    value: "Google Form",
    label: "Google Form",
    placeholder: "1FAIpQLSc••••••••••••••••",
  },
];

function maskKey(val: string) {
  if (!val) return "••••••••••••••••";
  if (val.length <= 8) return "••••••••••••••••";
  return val.slice(0, 4) + "••••••••••••" + val.slice(-4);
}

function formatMaskedCredential(provider: string, val: string) {
  if (provider.toLowerCase().includes("postgres")) {
    try {
      const parsed = JSON.parse(val);
      if (parsed.connectionString) {
        return String(parsed.connectionString).replace(
          /(:\/\/[^:]+:)([^@]+)(@)/,
          "$1••••••••$3",
        );
      }
      if (parsed.host || parsed.database) {
        return `${parsed.username || "postgres"}@${parsed.host || "localhost"}:${parsed.port || 5432}/${parsed.database || ""}${parsed.ssl ? " (SSL)" : ""}`;
      }
    } catch {
      if (/^postgres(ql)?:\/\//i.test(val)) {
        return val.replace(/(:\/\/[^:]+:)([^@]+)(@)/, "$1••••••••$3");
      }
    }
  }
  return maskKey(val);
}

function formatDate(dateStr?: string) {
  if (!dateStr) return "Recently";
  try {
    const d = new Date(dateStr);
    return d.toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return dateStr;
  }
}

export default function Credentials() {
  const {
    credentials,
    loading,
    hasLoaded,
    fetchCredentials,
    addCredential,
    deleteCredential,
  } = useCredentialStore();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<CredentialItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Form State
  const [name, setName] = useState("");
  const [provider, setProvider] = useState("OpenAI");
  const [secretKey, setSecretKey] = useState("");
  const [smtpHost, setSmtpHost] = useState("");
  const [smtpPort, setSmtpPort] = useState("587");
  const [smtpUsername, setSmtpUsername] = useState("");
  const [smtpPassword, setSmtpPassword] = useState("");
  const [pgInputMode, setPgInputMode] = useState<"fields" | "uri">("fields");
  const [pgHost, setPgHost] = useState("localhost");
  const [pgPort, setPgPort] = useState("5432");
  const [pgDatabase, setPgDatabase] = useState("");
  const [pgUsername, setPgUsername] = useState("postgres");
  const [pgPassword, setPgPassword] = useState("");
  const [pgConnectionString, setPgConnectionString] = useState("");
  const [pgSsl, setPgSsl] = useState(false);
  const [pgTesting, setPgTesting] = useState(false);
  const [pgTestResult, setPgTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [testingRowId, setTestingRowId] = useState<string | null>(null);
  const [rowTestResults, setRowTestResults] = useState<
    Record<string, { ok: boolean; message: string }>
  >({});
  const [showModalSecret, setShowModalSecret] = useState(false);

  const isEmailProvider = provider === "Email";
  const isPostgresProvider = provider === "PostgreSQL";
  const isFormValid =
    Boolean(name.trim()) &&
    (isEmailProvider
      ? Boolean(
          smtpHost.trim() &&
            smtpPort.trim() &&
            smtpUsername.trim() &&
            smtpPassword,
        )
      : isPostgresProvider
        ? pgInputMode === "uri"
          ? Boolean(pgConnectionString.trim())
          : Boolean(pgHost.trim() && pgPort.trim() && pgDatabase.trim() && pgUsername.trim())
        : Boolean(secretKey.trim()));

  const buildPostgresValue = () =>
    pgInputMode === "uri"
      ? JSON.stringify({
          connectionString: pgConnectionString.trim(),
          ssl: pgSsl,
        })
      : JSON.stringify({
          host: pgHost.trim(),
          port: Number(pgPort) || 5432,
          database: pgDatabase.trim(),
          username: pgUsername.trim(),
          password: pgPassword,
          ssl: pgSsl,
        });

  const resetModalFields = () => {
    setName("");
    setSecretKey("");
    setSmtpHost("");
    setSmtpPort("587");
    setSmtpUsername("");
    setSmtpPassword("");
    setPgInputMode("fields");
    setPgHost("localhost");
    setPgPort("5432");
    setPgDatabase("");
    setPgUsername("postgres");
    setPgPassword("");
    setPgConnectionString("");
    setPgSsl(false);
    setPgTestResult(null);
    setErrorMsg("");
    setShowModalSecret(false);
  };

  useEffect(() => {
    fetchCredentials();
  }, [fetchCredentials]);

  const toggleReveal = (id: string) => {
    setRevealedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleTestPostgresInModal = async () => {
    try {
      setPgTesting(true);
      setPgTestResult(null);
      const res = await testPostgresConnectionPayload(buildPostgresValue());
      setPgTestResult({
        ok: true,
        message: `Connected to "${res.database}" (${res.version || "PostgreSQL"}) in ${res.latencyMs}ms`,
      });
    } catch (err: any) {
      setPgTestResult({
        ok: false,
        message:
          err?.response?.data?.message ||
          err?.message ||
          "Connection failed",
      });
    } finally {
      setPgTesting(false);
    }
  };

  const handleTestExistingCredential = async (id: string) => {
    try {
      setTestingRowId(id);
      const res = await testCredentialConnection(id);
      setRowTestResults((prev) => ({
        ...prev,
        [id]: {
          ok: true,
          message: `Connected (${res.database}, ${res.latencyMs}ms)`,
        },
      }));
    } catch (err: any) {
      setRowTestResults((prev) => ({
        ...prev,
        [id]: {
          ok: false,
          message:
            err?.response?.data?.message ||
            err?.message ||
            "Connection failed",
        },
      }));
    } finally {
      setTestingRowId(null);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isFormValid) return;

    const credentialValue = isEmailProvider
      ? JSON.stringify({
          host: smtpHost.trim(),
          port: Number(smtpPort) || 587,
          username: smtpUsername.trim(),
          password: smtpPassword,
        })
      : isPostgresProvider
        ? buildPostgresValue()
        : secretKey.trim();

    try {
      setSubmitting(true);
      setErrorMsg("");
      await addCredential({
        type: provider,
        name: name.trim(),
        value: credentialValue,
      });

      resetModalFields();
      setIsModalOpen(false);
    } catch (err: any) {
      setErrorMsg(
        err.response?.data?.message ||
          err.message ||
          "Failed to save credential",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      setDeleting(true);
      await deleteCredential(deleteTarget.id);
      setRevealedIds((prev) => {
        const next = new Set(prev);
        next.delete(deleteTarget.id);
        return next;
      });
      setDeleteTarget(null);
    } catch (err) {
      console.error("Failed to delete credential", err);
    } finally {
      setDeleting(false);
    }
  };

  const currentProviderObj =
    PROVIDER_OPTIONS.find((p) => p.value === provider) || PROVIDER_OPTIONS[0];

  return (
    <div className="w-full h-full flex flex-col">
      {/* Page Header */}
      <div className="flex items-center justify-between mb-6 flex-shrink-0">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Credentials</h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Store and manage secure credentials and tokens for workflows and
            integrations.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            resetModalFields();
            setProvider("OpenAI");
            setIsModalOpen(true);
          }}
          className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2.5 rounded-xl text-sm font-semibold hover:bg-blue-700 transition-colors shadow-xs cursor-pointer flex-shrink-0"
        >
          <Plus weight="bold" className="w-4 h-4" />
          <span>New Credential</span>
        </button>
      </div>

      {/* Main Container */}
      <div className="flex-1 border border-gray-200 rounded-2xl bg-white overflow-hidden flex flex-col">
        {loading && !hasLoaded ? (
          <CredentialListSkeleton />
        ) : credentials.length === 0 ? (
          /* Empty State */
          <div className="flex-1 flex flex-col items-center justify-center p-8 sm:p-12 text-center max-w-lg mx-auto">
            {/* Visual Icon Badge */}
            <div className="relative mb-6">
              <div className="w-20 h-20 rounded-3xl bg-blue-50/60 border border-blue-100 flex items-center justify-center text-blue-600 shadow-xs">
                <Key weight="duotone" className="w-10 h-10" />
              </div>
            </div>

            <h2 className="text-xl font-bold text-gray-900 mb-2">
              No credentials connected yet
            </h2>
            <p className="text-xs text-gray-500 max-w-sm mb-6">
              Connect API keys and secrets for OpenAI, Gemini, Slack, Email,
              PostgreSQL, and Google Forms.
            </p>

            {/* Primary Action Button */}
            <button
              type="button"
              onClick={() => {
                resetModalFields();
                setProvider("OpenAI");
                setIsModalOpen(true);
              }}
              className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-6 py-3 rounded-xl transition-all shadow-xs hover:shadow-md cursor-pointer"
            >
              <Plus weight="bold" className="w-4 h-4" />
              <span>Connect Your First Credential</span>
            </button>
          </div>
        ) : (
          /* Credentials List */
          <div className="flex-1 overflow-y-auto no-scrollbar p-6 flex flex-col gap-3">
            {credentials.map((item) => {
              const isRevealed = revealedIds.has(item.id);
              const isPgItem = item.provider.toLowerCase().includes("postgres");
              const rowTest = rowTestResults[item.id];
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between p-4 rounded-xl border border-gray-200/80 bg-white hover:border-gray-300 transition-colors shadow-xs gap-4"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center flex-shrink-0">
                      {isPgItem ? (
                        <Database weight="bold" className="w-5 h-5" />
                      ) : (
                        <Key weight="bold" className="w-5 h-5" />
                      )}
                    </div>
                    <div className="flex flex-col min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-gray-900 truncate">
                          {item.name}
                        </span>
                        <span className="text-[10px] font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200/60 shrink-0">
                          {item.provider}
                        </span>
                      </div>

                      {/* API Key / Connection Preview */}
                      <div className="mt-1">
                        <span className="font-mono text-xs text-gray-500 truncate max-w-[200px] sm:max-w-md block select-none">
                          {isRevealed
                            ? item.value
                            : formatMaskedCredential(item.provider, item.value)}
                        </span>
                      </div>
                      {rowTest && (
                        <div
                          className={`mt-1 text-[11px] font-medium flex items-center gap-1 ${
                            rowTest.ok ? "text-emerald-600" : "text-red-600"
                          }`}
                        >
                          {rowTest.ok ? (
                            <CheckCircle weight="fill" className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <WarningCircle weight="fill" className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span className="truncate">{rowTest.message}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 sm:gap-2 shrink-0">
                    {isPgItem && (
                      <button
                        type="button"
                        onClick={() => handleTestExistingCredential(item.id)}
                        disabled={testingRowId === item.id}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-blue-600 bg-blue-50 hover:bg-blue-100 border border-blue-200/60 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {testingRowId === item.id ? "Testing..." : "Test"}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => toggleReveal(item.id)}
                      title={isRevealed ? "Hide key" : "Show key"}
                      aria-label={isRevealed ? "Hide key" : "Show key"}
                      className="p-2 rounded-lg text-gray-400 hover:text-blue-600 active:text-blue-700 hover:bg-blue-50 transition-colors cursor-pointer select-none"
                    >
                      {isRevealed ? (
                        <EyeClosed
                          weight="bold"
                          className="w-4 h-4 text-blue-600"
                        />
                      ) : (
                        <Eye weight="bold" className="w-4 h-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      aria-label="Delete credential"
                      className="p-2 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                    >
                      <Trash weight="bold" className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* New Credential Modal */}
      {isModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-blue-900/10 backdrop-blur-sm animate-in fade-in duration-200"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsModalOpen(false);
          }}
        >
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 sm:p-8 flex flex-col gap-6 border border-gray-100 animate-in zoom-in-95 duration-200">
            {/* Header */}
            <div className="flex items-center justify-between pb-4 border-b border-gray-200">
              <div className="flex items-center gap-2.5">
                <Key weight="bold" className="w-6 h-6 text-blue-600" />
                <h2 className="text-xl font-bold text-gray-900">
                  Add Credential
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1 rounded-full hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleCreate} className="flex flex-col gap-4">
              {/* Provider Selection */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-gray-700">
                  Service / Integration
                </label>
                <select
                  value={provider}
                  onChange={(e) => {
                    const nextP = e.target.value;
                    setProvider(nextP);
                    if (
                      !name ||
                      name.endsWith("Key") ||
                      name.endsWith("Token")
                    ) {
                      setName(`${nextP} Key`);
                    }
                  }}
                  className="px-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm text-gray-900 bg-white cursor-pointer"
                >
                  {PROVIDER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Credential Name */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-gray-700">
                  Credential Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={`e.g. ${provider} Production Key`}
                  className="px-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm text-gray-900 bg-white"
                />
              </div>

              {/* Email SMTP / PostgreSQL Fixed Fields or Secret Value */}
              {isEmailProvider ? (
                <div className="flex flex-col gap-3">
                  <div className="grid grid-cols-3 gap-3">
                    <div className="col-span-2 flex flex-col gap-1.5">
                      <label className="text-xs font-semibold uppercase tracking-wider text-gray-700">
                        SMTP Host <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={smtpHost}
                        onChange={(e) => setSmtpHost(e.target.value)}
                        placeholder="smtp.gmail.com"
                        className="px-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm text-gray-900 bg-white font-mono"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-semibold uppercase tracking-wider text-gray-700">
                        Port <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="number"
                        required
                        value={smtpPort}
                        onChange={(e) => setSmtpPort(e.target.value)}
                        placeholder="587"
                        className="px-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm text-gray-900 bg-white font-mono"
                      />
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wider text-gray-700">
                      Username / Email <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={smtpUsername}
                      onChange={(e) => setSmtpUsername(e.target.value)}
                      placeholder="you@gmail.com"
                      className="px-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm text-gray-900 bg-white font-mono"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wider text-gray-700">
                      Password / App Password <span className="text-red-500">*</span>
                    </label>
                    <div className="relative">
                      <input
                        type={showModalSecret ? "text" : "password"}
                        required
                        value={smtpPassword}
                        onChange={(e) => setSmtpPassword(e.target.value)}
                        placeholder="••••••••••••••••"
                        className="w-full pl-4 pr-11 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm text-gray-900 bg-white font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowModalSecret((prev) => !prev)}
                        title={showModalSecret ? "Hide password" : "Show password"}
                        aria-label={showModalSecret ? "Hide password" : "Show password"}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 active:text-blue-600 transition-colors cursor-pointer select-none p-1"
                      >
                        {showModalSecret ? (
                          <EyeClosed
                            weight="bold"
                            className="w-5 h-5 text-blue-600"
                          />
                        ) : (
                          <Eye className="w-5 h-5" />
                        )}
                      </button>
                    </div>
                    <p className="text-[11px] text-gray-500">
                      Automatically formatted as SMTP JSON and encrypted before saving.
                    </p>
                  </div>
                </div>
              ) : isPostgresProvider ? (
                <div className="flex flex-col gap-3">
                  <div className="inline-flex rounded-xl bg-gray-100 p-1 border border-gray-200/80">
                    <button
                      type="button"
                      onClick={() => {
                        setPgInputMode("fields");
                        setPgTestResult(null);
                      }}
                      className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                        pgInputMode === "fields"
                          ? "bg-white text-blue-600 shadow-xs"
                          : "text-gray-500 hover:text-gray-800"
                      }`}
                    >
                      Connection Fields
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPgInputMode("uri");
                        setPgTestResult(null);
                      }}
                      className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                        pgInputMode === "uri"
                          ? "bg-white text-blue-600 shadow-xs"
                          : "text-gray-500 hover:text-gray-800"
                      }`}
                    >
                      Connection URI
                    </button>
                  </div>

                  {pgInputMode === "uri" ? (
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-semibold uppercase tracking-wider text-gray-700">
                        PostgreSQL Connection URI <span className="text-red-500">*</span>
                      </label>
                      <div className="relative">
                        <input
                          type={showModalSecret ? "text" : "password"}
                          required
                          value={pgConnectionString}
                          onChange={(e) => {
                            setPgConnectionString(e.target.value);
                            setPgTestResult(null);
                          }}
                          placeholder="postgresql://postgres:password@localhost:5432/app"
                          className="w-full pl-4 pr-11 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm text-gray-900 bg-white font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => setShowModalSecret((prev) => !prev)}
                          title={showModalSecret ? "Hide URI" : "Show URI"}
                          aria-label={showModalSecret ? "Hide URI" : "Show URI"}
                          className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 active:text-blue-600 transition-colors cursor-pointer select-none p-1"
                        >
                          {showModalSecret ? (
                            <EyeClosed weight="bold" className="w-5 h-5 text-blue-600" />
                          ) : (
                            <Eye className="w-5 h-5" />
                          )}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-3 gap-3">
                        <div className="col-span-2 flex flex-col gap-1.5">
                          <label className="text-xs font-semibold uppercase tracking-wider text-gray-700">
                            Host <span className="text-red-500">*</span>
                          </label>
                          <input
                            type="text"
                            required
                            value={pgHost}
                            onChange={(e) => {
                              setPgHost(e.target.value);
                              setPgTestResult(null);
                            }}
                            placeholder="localhost"
                            className="px-4 py-2.5 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm text-gray-900 bg-white font-mono"
                          />
                        </div>
                        <div className="flex flex-col gap-1.5">
                          <label className="text-xs font-semibold uppercase tracking-wider text-gray-700">
                            Port <span className="text-red-500">*</span>
                          </label>
                          <input
                            type="number"
                            required
                            value={pgPort}
                            onChange={(e) => {
                              setPgPort(e.target.value);
                              setPgTestResult(null);
                            }}
                            placeholder="5432"
                            className="px-4 py-2.5 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm text-gray-900 bg-white font-mono"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div className="flex flex-col gap-1.5">
                          <label className="text-xs font-semibold uppercase tracking-wider text-gray-700">
                            Database <span className="text-red-500">*</span>
                          </label>
                          <input
                            type="text"
                            required
                            value={pgDatabase}
                            onChange={(e) => {
                              setPgDatabase(e.target.value);
                              setPgTestResult(null);
                            }}
                            placeholder="app"
                            className="px-4 py-2.5 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm text-gray-900 bg-white font-mono"
                          />
                        </div>
                        <div className="flex flex-col gap-1.5">
                          <label className="text-xs font-semibold uppercase tracking-wider text-gray-700">
                            Username <span className="text-red-500">*</span>
                          </label>
                          <input
                            type="text"
                            required
                            value={pgUsername}
                            onChange={(e) => {
                              setPgUsername(e.target.value);
                              setPgTestResult(null);
                            }}
                            placeholder="postgres"
                            className="px-4 py-2.5 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm text-gray-900 bg-white font-mono"
                          />
                        </div>
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <label className="text-xs font-semibold uppercase tracking-wider text-gray-700">
                          Password
                        </label>
                        <div className="relative">
                          <input
                            type={showModalSecret ? "text" : "password"}
                            value={pgPassword}
                            onChange={(e) => {
                              setPgPassword(e.target.value);
                              setPgTestResult(null);
                            }}
                            placeholder="••••••••••••••••"
                            className="w-full pl-4 pr-11 py-2.5 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm text-gray-900 bg-white font-mono"
                          />
                          <button
                            type="button"
                            onClick={() => setShowModalSecret((prev) => !prev)}
                            title={showModalSecret ? "Hide password" : "Show password"}
                            aria-label={showModalSecret ? "Hide password" : "Show password"}
                            className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 active:text-blue-600 transition-colors cursor-pointer select-none p-1"
                          >
                            {showModalSecret ? (
                              <EyeClosed weight="bold" className="w-5 h-5 text-blue-600" />
                            ) : (
                              <Eye className="w-5 h-5" />
                            )}
                          </button>
                        </div>
                      </div>
                    </>
                  )}

                  <label className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer select-none pt-0.5">
                    <input
                      type="checkbox"
                      checked={pgSsl}
                      onChange={(e) => {
                        setPgSsl(e.target.checked);
                        setPgTestResult(null);
                      }}
                      className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span>Enable SSL (required for Neon, Supabase, RDS, Render)</span>
                  </label>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <p className="text-[11px] text-gray-500">
                      Stored as structured PostgreSQL JSON.
                    </p>
                    <button
                      type="button"
                      disabled={
                        pgTesting ||
                        (pgInputMode === "uri"
                          ? !pgConnectionString.trim()
                          : !pgHost.trim() || !pgDatabase.trim() || !pgUsername.trim())
                      }
                      onClick={handleTestPostgresInModal}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                    >
                      {pgTesting ? "Testing..." : "Test Connection"}
                    </button>
                  </div>

                  {pgTestResult && (
                    <div
                      className={`p-2.5 rounded-xl text-xs font-medium flex items-start gap-2 border ${
                        pgTestResult.ok
                          ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                          : "bg-red-50 border-red-200 text-red-700"
                      }`}
                    >
                      {pgTestResult.ok ? (
                        <CheckCircle weight="fill" className="w-4 h-4 shrink-0 mt-0.5" />
                      ) : (
                        <WarningCircle weight="fill" className="w-4 h-4 shrink-0 mt-0.5" />
                      )}
                      <span className="break-words">{pgTestResult.message}</span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wider text-gray-700">
                    Secret Value <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type={showModalSecret ? "text" : "password"}
                      required
                      value={secretKey}
                      onChange={(e) => setSecretKey(e.target.value)}
                      placeholder={currentProviderObj.placeholder}
                      className="w-full pl-4 pr-11 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm text-gray-900 bg-white font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowModalSecret((prev) => !prev)}
                      title={showModalSecret ? "Hide secret" : "Show secret"}
                      aria-label={showModalSecret ? "Hide secret" : "Show secret"}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 active:text-blue-600 transition-colors cursor-pointer select-none p-1"
                    >
                      {showModalSecret ? (
                        <EyeClosed
                          weight="bold"
                          className="w-5 h-5 text-blue-600"
                        />
                      ) : (
                        <Eye className="w-5 h-5" />
                      )}
                    </button>
                  </div>
                  <p className="text-[11px] text-gray-500">
                    Click eye icon to toggle secret visibility. Encrypted securely
                    before saving.
                  </p>
                </div>
              )}

              {errorMsg && (
                <p className="text-xs text-red-600 font-semibold">{errorMsg}</p>
              )}

              {/* Modal Buttons */}
              <div className="grid grid-cols-2 gap-3 w-full pt-3">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="w-full py-2.5 px-4 rounded-xl border border-gray-200 bg-white text-gray-700 text-sm font-semibold hover:bg-gray-50 transition-colors text-center cursor-pointer shadow-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || !isFormValid}
                  className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors shadow-xs flex items-center justify-center gap-2 cursor-pointer"
                >
                  {submitting && (
                    <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  )}
                  <span>{submitting ? "Saving..." : "Save Credential"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <DeleteCredentialModal
        isOpen={Boolean(deleteTarget)}
        credentialName={deleteTarget?.name || ""}
        isDeleting={deleting}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
