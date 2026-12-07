import { create } from "zustand";
import { getNotifications, type NotificationDTO } from "@/api/notifications.api";

export interface NotificationItem extends NotificationDTO {
  isRead: boolean;
}

const READ_KEY = "kairo_notifications_read";
const DISMISSED_KEY = "kairo_notifications_dismissed";

const loadIdSet = (key: string): Set<string> => {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = localStorage.getItem(key);
    return new Set(raw ? JSON.parse(raw) : []);
  } catch {
    return new Set();
  }
};

const saveIdSet = (key: string, set: Set<string>) => {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(key, JSON.stringify([...set]));
  } catch {
    // Ignore storage quota errors
  }
};

interface NotificationStore {
  notifications: NotificationItem[];
  isLoading: boolean;
  error: string | null;
  fetchNotifications: (force?: boolean) => Promise<void>;
  toggleRead: (id: string) => void;
  markAsRead: (id: string) => void;
  markAllAsRead: () => void;
  deleteNotification: (id: string) => void;
  clearAll: () => void;
}

export const useNotificationStore = create<NotificationStore>((set, get) => ({
  notifications: [],
  isLoading: false,
  error: null,

  fetchNotifications: async (force = false) => {
    if (get().isLoading && !force) return;
    set({ isLoading: true, error: null });
    try {
      const res = await getNotifications();
      const readSet = loadIdSet(READ_KEY);
      const dismissedSet = loadIdSet(DISMISSED_KEY);

      const items: NotificationItem[] = (res?.notifications || [])
        .filter((n) => !dismissedSet.has(n.id))
        .map((n) => ({
          ...n,
          isRead: readSet.has(n.id),
        }));

      set({ notifications: items, isLoading: false });
    } catch (err: any) {
      set({
        isLoading: false,
        error: err?.response?.data?.message || err?.message || "Failed to load notifications",
      });
    }
  },

  toggleRead: (id) => {
    const readSet = loadIdSet(READ_KEY);
    set((state) => ({
      notifications: state.notifications.map((n) => {
        if (n.id !== id) return n;
        const nextRead = !n.isRead;
        if (nextRead) readSet.add(id);
        else readSet.delete(id);
        return { ...n, isRead: nextRead };
      }),
    }));
    saveIdSet(READ_KEY, readSet);
  },

  markAsRead: (id) => {
    const readSet = loadIdSet(READ_KEY);
    readSet.add(id);
    saveIdSet(READ_KEY, readSet);
    set((state) => ({
      notifications: state.notifications.map((n) => (n.id === id ? { ...n, isRead: true } : n)),
    }));
  },

  markAllAsRead: () => {
    const readSet = loadIdSet(READ_KEY);
    set((state) => {
      state.notifications.forEach((n) => readSet.add(n.id));
      saveIdSet(READ_KEY, readSet);
      return {
        notifications: state.notifications.map((n) => ({ ...n, isRead: true })),
      };
    });
  },

  deleteNotification: (id) => {
    const dismissedSet = loadIdSet(DISMISSED_KEY);
    dismissedSet.add(id);
    saveIdSet(DISMISSED_KEY, dismissedSet);
    set((state) => ({
      notifications: state.notifications.filter((n) => n.id !== id),
    }));
  },

  clearAll: () => {
    const dismissedSet = loadIdSet(DISMISSED_KEY);
    set((state) => {
      state.notifications.forEach((n) => dismissedSet.add(n.id));
      saveIdSet(DISMISSED_KEY, dismissedSet);
      return { notifications: [] };
    });
  },
}));
