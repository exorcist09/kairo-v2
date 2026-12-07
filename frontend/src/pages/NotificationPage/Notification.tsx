"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Bell,
  CheckCircle,
  Warning,
  XCircle,
  Info,
  Checks,
  Trash,
  Funnel,
  Path,
  Gear,
  Clock,
  Check,
} from "@phosphor-icons/react";
import { useNotificationStore, type NotificationItem } from "@/zusstore/notification.store";

function formatRelativeTime(isoDate: string): string {
  const ts = new Date(isoDate).getTime();
  if (Number.isNaN(ts)) return isoDate;
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay === 1) return "Yesterday";
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(ts).toLocaleDateString();
}

export default function NotificationPage() {
  const {
    notifications,
    isLoading,
    error,
    fetchNotifications,
    toggleRead,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    clearAll,
  } = useNotificationStore();

  const [filter, setFilter] = useState<"all" | "unread" | "workflow" | "system">("all");

  useEffect(() => {
    fetchNotifications(true);
  }, [fetchNotifications]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const workflowCount = notifications.filter((n) => n.category === "workflow").length;
  const systemCount = notifications.filter(
    (n) => n.category === "system" || n.category === "security",
  ).length;

  const filteredNotifications = notifications.filter((n) => {
    if (filter === "unread") return !n.isRead;
    if (filter === "workflow") return n.category === "workflow";
    if (filter === "system") return n.category === "system" || n.category === "security";
    return true;
  });

  const getStatusIcon = (type: NotificationItem["type"]) => {
    switch (type) {
      case "success":
        return <CheckCircle weight="fill" className="w-5 h-5 text-emerald-500" />;
      case "warning":
        return <Warning weight="fill" className="w-5 h-5 text-amber-500" />;
      case "error":
        return <XCircle weight="fill" className="w-5 h-5 text-red-500" />;
      case "info":
      default:
        return <Info weight="fill" className="w-5 h-5 text-blue-500" />;
    }
  };

  const getCategoryBadge = (category: NotificationItem["category"]) => {
    switch (category) {
      case "workflow":
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md">
            <Path weight="bold" className="w-3 h-3" /> Workflow
          </span>
        );
      case "security":
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md">
            <Gear weight="bold" className="w-3 h-3" /> Security
          </span>
        );
      case "system":
      default:
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-gray-700 bg-gray-100 px-2 py-0.5 rounded-md">
            <Bell weight="bold" className="w-3 h-3" /> System
          </span>
        );
    }
  };

  return (
    <div className="w-full h-full flex flex-col">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-6 gap-4 flex-shrink-0">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold text-gray-900">Notifications</h1>
        </div>

        {/* Global Action Buttons */}
        <div className="flex items-center gap-3">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={markAllAsRead}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 transition-colors shadow-xs cursor-pointer"
            >
              <Checks weight="bold" className="w-4 h-4 text-blue-600" />
              <span>Mark all as read</span>
            </button>
          )}
          {notifications.length > 0 && (
            <button
              type="button"
              onClick={clearAll}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-gray-200 bg-white hover:bg-red-50 hover:border-red-200 text-gray-600 hover:text-red-600 transition-colors shadow-xs cursor-pointer"
            >
              <Trash weight="bold" className="w-4 h-4" />
              <span>Clear all</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Container */}
      <div className="flex-1 border border-gray-200 rounded-2xl bg-white overflow-hidden flex flex-col">
        {/* Filters Bar */}
        <div className="border-b border-gray-200 px-6 py-4 flex items-center justify-between bg-gray-50/50 flex-shrink-0">
          <div className="flex items-center gap-1 sm:gap-2">
            {[
              { key: "all", label: "All", count: notifications.length },
              { key: "unread", label: "Unread", count: unreadCount },
              { key: "workflow", label: "Workflows", count: workflowCount },
              { key: "system", label: "System", count: systemCount },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilter(tab.key as any)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
                  filter === tab.key
                    ? "bg-white text-blue-600 shadow-xs border border-gray-200"
                    : "text-gray-600 hover:text-gray-900 hover:bg-gray-100/60"
                }`}
              >
                <span>{tab.label}</span>
                <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-gray-100 text-gray-600">
                  {tab.count}
                </span>
              </button>
            ))}
          </div>

          <div className="hidden sm:flex items-center gap-1 text-xs text-gray-400">
            <Funnel className="w-3.5 h-3.5" />
            <span>Showing {filteredNotifications.length} items</span>
          </div>
        </div>

        {/* Notifications List */}
        <div className="flex-1 overflow-y-auto no-scrollbar p-4 sm:p-6 flex flex-col gap-3">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
              {error}
            </div>
          )}

          {isLoading && notifications.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-16 text-center">
              <div className="w-8 h-8 rounded-full border-2 border-blue-600/20 border-t-blue-600 animate-spin mb-3" />
              <p className="text-xs text-gray-500">Loading notifications...</p>
            </div>
          ) : filteredNotifications.length === 0 ? (
            /* Empty State */
            <div className="flex-1 flex flex-col items-center justify-center py-16 text-center">
              <div className="w-16 h-16 rounded-2xl bg-gray-50 border border-gray-200 flex items-center justify-center text-gray-400 mb-4 shadow-xs">
                <Bell weight="thin" className="w-8 h-8" />
              </div>
              <h3 className="text-base font-bold text-gray-900 mb-1">
                {filter === "unread" ? "No unread notifications" : "All caught up!"}
              </h3>
              <p className="text-xs text-gray-500 max-w-sm">
                {filter === "unread"
                  ? "You have reviewed all your pending alerts and workflow events."
                  : "There are no notifications to display in this view."}
              </p>
            </div>
          ) : (
            filteredNotifications.map((item) => (
              <div
                key={item.id}
                onClick={() => toggleRead(item.id)}
                className={`relative flex items-start justify-between gap-4 p-4 rounded-xl border transition-all cursor-pointer group ${
                  item.isRead
                    ? "bg-white border-gray-200/70 hover:border-gray-300 hover:bg-gray-50/50"
                    : "bg-blue-50/30 border-blue-200/70 hover:border-blue-300 shadow-xs"
                }`}
              >
                {/* Left side: Icon & Details */}
                <div className="flex items-start gap-3.5 min-w-0 flex-1">
                  <div className="mt-0.5 flex-shrink-0">{getStatusIcon(item.type)}</div>
                  <div className="flex flex-col gap-1 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4
                        className={`text-sm tracking-tight ${
                          item.isRead ? "font-semibold text-gray-800" : "font-bold text-gray-900"
                        }`}
                      >
                        {item.title}
                      </h4>
                      {getCategoryBadge(item.category)}
                      {!item.isRead && (
                        <span className="w-2 h-2 rounded-full bg-blue-600 flex-shrink-0" />
                      )}
                    </div>
                    <p className="text-xs text-gray-600 leading-relaxed pr-2">
                      {item.description}
                    </p>
                    <div className="flex items-center gap-3 mt-1 text-[11px] text-gray-400">
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3" /> {formatRelativeTime(item.createdAt)}
                      </span>
                      {item.link && (
                        <Link
                          href={item.link}
                          onClick={(e) => {
                            e.stopPropagation();
                            markAsRead(item.id);
                          }}
                          className="text-blue-600 font-medium hover:underline"
                        >
                          View details →
                        </Link>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right side Actions */}
                <div className="flex items-center gap-1 opacity-70 group-hover:opacity-100 transition-opacity flex-shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleRead(item.id);
                    }}
                    title={item.isRead ? "Mark as unread" : "Mark as read"}
                    className="p-1.5 rounded-lg text-gray-400 hover:text-blue-600 hover:bg-gray-100 transition-colors cursor-pointer"
                  >
                    <Check weight="bold" className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteNotification(item.id);
                    }}
                    title="Delete notification"
                    className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                  >
                    <Trash weight="bold" className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
