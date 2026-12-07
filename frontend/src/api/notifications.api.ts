import axiosInstance from "./axios";

export interface NotificationDTO {
  id: string;
  title: string;
  description: string;
  category: "workflow" | "system" | "security";
  type: "success" | "warning" | "error" | "info";
  createdAt: string;
  link?: string;
}

export const getNotifications = async () => {
  const response = await axiosInstance.get("/notifications/");
  return response.data as { notifications: NotificationDTO[] };
};
