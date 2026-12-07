"use client";

import {
  ArrowUpRight,
  Check,
  CheckCircle,
  Clock,
  DotsThreeVertical,
  MagnifyingGlass,
  Path,
  Pen,
  Plus,
  Trash,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { saveWorkflow } from "@/api/workflow.api";
import DeleteWorkflowModal from "@/shared/DeleteWorkflowModal";
import { WorkflowListSkeleton } from "@/shared/Skeleton";
import { useWorkflowStore, type WorkflowItem } from "@/zusstore/workflow.store";
import CreateWorkflowModal from "./components/CreateWorkflowModal";

const TABS = [
  { key: "all", label: "All" },
  { key: "draft", label: "Draft" },
  { key: "completed", label: "Completed" },
  { key: "ongoing", label: "Ongoing" },
  { key: "failed", label: "Failed" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

export default function Workflows() {
  const {
    workflows,
    loading,
    hasLoaded,
    fetchWorkflows,
    addWorkflow,
    renameWorkflow,
    deleteWorkflow,
  } = useWorkflowStore();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState<TabKey>("all");
  const [deleteTarget, setDeleteTarget] = useState<WorkflowItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renaming, setRenaming] = useState(false);

  // Sliding tab indicator refs and state
  const tabRefs = useRef<{ [key: string]: HTMLButtonElement | null }>({});
  const [indicatorStyle, setIndicatorStyle] = useState<{
    left: number;
    width: number;
  }>({
    left: 0,
    width: 0,
  });

  useEffect(() => {
    // Always fetch fresh status from backend on mount
    fetchWorkflows(true);
  }, [fetchWorkflows]);

  useEffect(() => {
    if (!openMenuId) return;
    const close = () => setOpenMenuId(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [openMenuId]);

  const commitRename = async (id: string) => {
    const trimmed = renameValue.trim();
    if (!trimmed || renaming) {
      setRenamingId(null);
      return;
    }
    try {
      setRenaming(true);
      await renameWorkflow(id, trimmed);
      setRenamingId(null);
    } catch (err) {
      console.error("Failed to rename workflow:", err);
    } finally {
      setRenaming(false);
    }
  };

  useEffect(() => {
    const activeEl = tabRefs.current[activeTab];
    if (activeEl) {
      setIndicatorStyle({
        left: activeEl.offsetLeft,
        width: activeEl.offsetWidth,
      });
    }
  }, [activeTab]);

  const filteredWorkflows = workflows.filter((w) => {
    const matchesSearch =
      w.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (w.description &&
        w.description.toLowerCase().includes(searchQuery.toLowerCase()));
    if (!matchesSearch) return false;

    if (activeTab === "all") return true;
    return w.status === activeTab;
  });

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      setDeleting(true);
      await deleteWorkflow(deleteTarget.id);
      setDeleteTarget(null);
    } catch (err) {
      console.error("Failed to delete workflow", err);
    } finally {
      setDeleting(false);
    }
  };

  const handleCreate = async (name: string, description: string) => {
    try {
      await addWorkflow(name, description);
      setIsModalOpen(false);
    } catch (err) {
      console.error("Failed to create workflow", err);
    }
  };

  // Status icons
  const getWorkflowIcon = (status: WorkflowItem["status"]) => {
    switch (status) {
      case "ongoing":
        return (
          <div className="w-10 h-10 rounded-full bg-orange-50 flex items-center justify-center text-orange-500 flex-shrink-0">
            <Clock weight="duotone" className="w-5 h-5" />
          </div>
        );
      case "completed":
        return (
          <div className="w-10 h-10 rounded-full bg-green-50 flex items-center justify-center text-green-600 flex-shrink-0">
            <CheckCircle weight="fill" className="w-5 h-5" />
          </div>
        );
      case "failed":
        return (
          <div className="w-10 h-10 rounded-full bg-red-50 flex items-center justify-center text-red-600 flex-shrink-0">
            <WarningCircle weight="duotone" className="w-5 h-5" />
          </div>
        );
      case "draft":
      default:
        return (
          <div className="w-10 h-10 rounded-full bg-blue-50 flex items-center justify-center text-blue-600 flex-shrink-0">
            <Pen weight="duotone" className="w-5 h-5" />
          </div>
        );
    }
  };

  const getStatusBadge = (status: WorkflowItem["status"]) => {
    switch (status) {
      case "completed":
        return (
          <span className="px-2 py-0.5 text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full">
            Completed
          </span>
        );
      case "ongoing":
        return (
          <span className="px-2 py-0.5 text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 rounded-full animate-pulse">
            Ongoing
          </span>
        );
      case "failed":
        return (
          <span className="px-2 py-0.5 text-[10px] font-semibold bg-red-50 text-red-700 border border-red-200 rounded-full">
            Failed
          </span>
        );
      case "draft":
      default:
        return (
          <span className="px-2 py-0.5 text-[10px] font-semibold bg-gray-100 text-gray-600 border border-gray-200 rounded-full">
            Draft
          </span>
        );
    }
  };

  return (
    <div className="w-full h-full flex flex-col">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-6 gap-4 flex-shrink-0">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Workflows</h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Build, run, and monitor end-to-end automation pipelines.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsModalOpen(true)}
          className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors shadow-xs cursor-pointer flex-shrink-0 self-start sm:self-auto"
        >
          <Plus weight="bold" className="w-4 h-4" />
          <span>New Workflow</span>
        </button>
      </div>

      {/* Main Container */}
      <div className="flex-1 border border-gray-200 rounded-2xl bg-white overflow-hidden flex flex-col">
        {/* Controls Bar: Tabs & Search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between p-4 sm:p-6 pb-2 gap-4 flex-shrink-0 border-b border-gray-100">
          {/* Sliding Tabs */}
          <div className="relative inline-flex items-center p-1 bg-gray-100 rounded-xl select-none self-start">
            {/* Sliding Pill Indicator */}
            <div
              className="absolute top-1 bottom-1 bg-white rounded-lg shadow-xs transition-all duration-200 ease-out pointer-events-none"
              style={{
                left: `${indicatorStyle.left}px`,
                width: `${indicatorStyle.width}px`,
              }}
            />

            {TABS.map((tab) => {
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  ref={(el) => {
                    tabRefs.current[tab.key] = el;
                  }}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`relative z-10 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    isActive
                      ? "text-gray-900"
                      : "text-gray-500 hover:text-gray-900"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Search Input: text color strictly black */}
          <div className="relative w-full sm:w-64">
            <MagnifyingGlass className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              placeholder="Search workflows..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-8 py-2 rounded-xl border border-gray-200 text-xs text-black placeholder:text-gray-400 bg-gray-50/50 hover:bg-white focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-0.5 rounded cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto no-scrollbar p-4 sm:p-6">
          {loading && !hasLoaded ? (
            <WorkflowListSkeleton />
          ) : filteredWorkflows.length === 0 ? (
            /* Context-Specific Empty States */
            workflows.length === 0 ? (
              /* Case 1: No workflows created at all -> Show empty state WITH Add New Workflow button */
              <div className="h-full min-h-[300px] flex flex-col items-center justify-center text-center p-6 max-w-sm mx-auto">
                <div className="w-14 h-14 rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 mb-4 shadow-2xs">
                  <Path weight="duotone" className="w-7 h-7" />
                </div>
                <h3 className="text-sm font-bold text-gray-900 mb-1">
                  No workflows yet
                </h3>
                <p className="text-xs text-gray-500 mb-5">
                  Create your first automation workflow to start executing
                  tasks.
                </p>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(true)}
                  className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold px-5 py-2.5 rounded-xl transition-all shadow-xs cursor-pointer"
                >
                  <Plus weight="bold" className="w-4 h-4" />
                  <span>Create Workflow</span>
                </button>
              </div>
            ) : searchQuery ? (
              /* Case 2: Search with no results -> NO Add New Workflow button */
              <div className="h-full min-h-[300px] flex flex-col items-center justify-center text-center p-6 max-w-sm mx-auto">
                <div className="w-14 h-14 rounded-2xl bg-gray-50 border border-gray-200 flex items-center justify-center text-gray-400 mb-4 shadow-2xs">
                  <MagnifyingGlass weight="duotone" className="w-7 h-7" />
                </div>
                <h3 className="text-sm font-bold text-gray-900 mb-1">
                  No workflows found
                </h3>
                <p className="text-xs text-gray-500 mb-4">
                  No workflows match &ldquo;{searchQuery}&rdquo;. Try another
                  search term.
                </p>
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="text-xs font-semibold text-blue-600 hover:text-blue-700 hover:underline cursor-pointer"
                >
                  Clear search
                </button>
              </div>
            ) : (
              /* Case 3: Tab has no items -> Empty state for that tab WITHOUT Add New Workflow button */
              <div className="h-full min-h-[300px] flex flex-col items-center justify-center text-center p-6 max-w-sm mx-auto">
                <div className="w-14 h-14 rounded-2xl bg-gray-50 border border-gray-200 flex items-center justify-center text-gray-400 mb-4 shadow-2xs">
                  <Path weight="duotone" className="w-7 h-7" />
                </div>
                <h3 className="text-sm font-bold text-gray-900 mb-1 capitalize">
                  No {activeTab} workflows
                </h3>
                <p className="text-xs text-gray-500">
                  There are currently no workflows in the {activeTab} status.
                </p>
              </div>
            )
          ) : (
            /* Workflow List */
            <div
              key={`list-${activeTab}`}
              className="flex flex-col gap-3 animate-in fade-in duration-200"
            >
              {filteredWorkflows.map((w) => {
                const isCompleted = w.status === "completed";
                const isOngoing = w.status === "ongoing";

                return (
                  <div
                    key={w.id}
                    className="flex items-center justify-between p-4 sm:p-5 bg-white border border-gray-200 rounded-xl hover:border-gray-300 hover:shadow-xs transition-all group"
                  >
                    <div className="flex items-center gap-4 min-w-0 flex-1">
                      {/* Icon */}
                      {getWorkflowIcon(w.status)}

                      <div className="flex flex-col min-w-0">
                        <div className="flex items-center gap-2">
                          {renamingId === w.id ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="text"
                                autoFocus
                                value={renameValue}
                                disabled={renaming}
                                onChange={(e) => setRenameValue(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") commitRename(w.id);
                                  if (e.key === "Escape") setRenamingId(null);
                                }}
                                aria-label="Rename workflow"
                                className="px-2 py-0.5 text-sm font-semibold text-gray-900 bg-white border border-blue-400 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                              />
                              <button
                                type="button"
                                disabled={renaming}
                                onClick={() => commitRename(w.id)}
                                aria-label="Save name"
                                className="p-1 text-emerald-600 hover:bg-emerald-50 rounded cursor-pointer"
                              >
                                <Check weight="bold" className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={renaming}
                                onClick={() => setRenamingId(null)}
                                aria-label="Cancel rename"
                                className="p-1 text-gray-400 hover:bg-gray-100 rounded cursor-pointer"
                              >
                                <X weight="bold" className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <Link
                              href={`/editor/${w.id}`}
                              className="font-semibold text-gray-900 hover:text-blue-600 transition-colors truncate"
                            >
                              {w.name}
                            </Link>
                          )}
                          {getStatusBadge(w.status)}
                        </div>

                        <span className="text-xs text-gray-500 mt-0.5">
                          {isOngoing
                            ? `Running since: ${w.updatedAt}`
                            : isCompleted
                              ? `Completed: ${w.updatedAt}`
                              : `Last edited: ${w.updatedAt}`}
                        </span>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <Link
                        href={`/editor/${w.id}`}
                        className="flex items-center gap-1.5 text-xs font-semibold text-blue-600 bg-blue-50/50 hover:bg-blue-100 border border-blue-100 px-3.5 py-2 rounded-lg transition-colors cursor-pointer"
                      >
                        <span>Open Editor</span>
                        <ArrowUpRight weight="bold" className="w-3.5 h-3.5" />
                      </Link>

                      <div
                        className="relative"
                        onMouseDown={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenuId((prev) => (prev === w.id ? null : w.id));
                          }}
                          title="Workflow actions"
                          aria-label="Workflow actions"
                          aria-haspopup="menu"
                          aria-expanded={openMenuId === w.id}
                          className="p-2 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer"
                        >
                          <DotsThreeVertical weight="bold" className="w-4 h-4" />
                        </button>

                        {openMenuId === w.id && (
                          <div
                            role="menu"
                            className="absolute right-0 mt-1.5 w-36 bg-white border border-gray-200 rounded-xl shadow-lg py-1 z-30"
                          >
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenMenuId(null);
                                setRenamingId(w.id);
                                setRenameValue(w.name);
                              }}
                              className="w-full px-3 py-1.5 text-left text-xs font-medium text-gray-700 hover:bg-gray-50 flex items-center gap-2 cursor-pointer"
                            >
                              <Pen weight="bold" className="w-3.5 h-3.5 text-gray-500" />
                              <span>Rename</span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              disabled={isOngoing || isCompleted}
                              onClick={() => {
                                setOpenMenuId(null);
                                setDeleteTarget(w);
                              }}
                              className="w-full px-3 py-1.5 text-left text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2 cursor-pointer"
                            >
                              <Trash weight="bold" className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Create Workflow Modal */}
      <CreateWorkflowModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onCreate={handleCreate}
      />

      {/* Delete Confirmation Modal */}
      <DeleteWorkflowModal
        isOpen={Boolean(deleteTarget)}
        workflowName={deleteTarget?.name || ""}
        isDeleting={deleting}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
