"use client";

import { Eye, EyeClosed, Key, Plus, Trash, X } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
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
    label: "PostgreSQL (Connection JSON)",
    placeholder: '{"host":"localhost","port":5432,"database":"app","username":"postgres","password":"pwd"}',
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
  const [showModalSecret, setShowModalSecret] = useState(false);

  const isEmailProvider = provider === "Email";
  const isFormValid =
    Boolean(name.trim()) &&
    (isEmailProvider
      ? Boolean(
          smtpHost.trim() &&
            smtpPort.trim() &&
            smtpUsername.trim() &&
            smtpPassword,
        )
      : Boolean(secretKey.trim()));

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
      : secretKey.trim();

    try {
      setSubmitting(true);
      setErrorMsg("");
      await addCredential({
        type: provider,
        name: name.trim(),
        value: credentialValue,
      });

      setName("");
      setSecretKey("");
      setSmtpHost("");
      setSmtpPort("587");
      setSmtpUsername("");
      setSmtpPassword("");
      setShowModalSecret(false);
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
            setName("");
            setSecretKey("");
            setProvider("OpenAI");
            setErrorMsg("");
            setShowModalSecret(false);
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
                setName("");
                setSecretKey("");
                setProvider("OpenAI");
                setErrorMsg("");
                setShowModalSecret(false);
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
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between p-4 rounded-xl border border-gray-200/80 bg-white hover:border-gray-300 transition-colors shadow-xs gap-4"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center flex-shrink-0">
                      <Key weight="bold" className="w-5 h-5" />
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

                      {/* API Key Plain Text */}
                      <div className="mt-1">
                        <span className="font-mono text-xs text-gray-500 truncate max-w-[200px] sm:max-w-sm block select-none">
                          {isRevealed ? item.value : maskKey(item.value)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 sm:gap-2 shrink-0">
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
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg p-6 sm:p-8 flex flex-col gap-6 border border-gray-100 animate-in zoom-in-95 duration-200">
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

              {/* Email SMTP Fixed Fields or Secret Value */}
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
