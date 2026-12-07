import { prisma } from "../lib/prisma";

export interface NotificationDTO {
  id: string;
  title: string;
  description: string;
  category: "workflow" | "system" | "security";
  type: "success" | "warning" | "error" | "info";
  createdAt: string;
  link?: string;
}

export const getUserNotifications = async (userId: string): Promise<NotificationDTO[]> => {
  const [user, executions, ledgerEntries, credentials] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, creditBalance: true, createdAt: true },
    }),
    prisma.workflowExecution.findMany({
      where: { userId },
      orderBy: { startedAt: "desc" },
      take: 20,
      include: {
        workflow: { select: { id: true, workflowName: true } },
      },
    }),
    prisma.creditLedger.findMany({
      where: {
        userId,
        type: { in: ["PURCHASE", "REFUND", "MONTHLY_FREE_RESET"] },
      },
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
    prisma.credential.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { id: true, name: true, type: true, createdAt: true },
    }),
  ]);

  const items: NotificationDTO[] = [];

  for (const exec of executions) {
    const wfName = exec.workflow?.workflowName || "Workflow";
    const ts = (exec.completedAt || exec.startedAt).toISOString();
    const link = `/editor/${exec.workflowId}`;

    if (exec.status === "COMPLETED") {
      const duration = exec.durationMs ? ` in ${(exec.durationMs / 1000).toFixed(2)}s` : "";
      const credits = exec.creditsConsumed > 0 ? ` (${exec.creditsConsumed} credits)` : "";
      items.push({
        id: `exec-${exec.id}`,
        title: `Workflow '${wfName}' completed`,
        description: `Execution finished successfully${duration}${credits}.`,
        category: "workflow",
        type: "success",
        createdAt: ts,
        link,
      });
    } else if (exec.status === "FAILED") {
      items.push({
        id: `exec-${exec.id}`,
        title: `Execution Failed: '${wfName}'`,
        description: exec.error || "Workflow execution failed.",
        category: "workflow",
        type: "error",
        createdAt: ts,
        link,
      });
    } else if (exec.status === "ONGOING") {
      items.push({
        id: `exec-${exec.id}`,
        title: `Workflow '${wfName}' running`,
        description: "Execution is currently in progress.",
        category: "workflow",
        type: "info",
        createdAt: ts,
        link,
      });
    }
  }

  for (const entry of ledgerEntries) {
    items.push({
      id: `ledger-${entry.id}`,
      title:
        entry.type === "PURCHASE"
          ? `Credits Purchased (+${entry.amount})`
          : entry.type === "REFUND"
            ? `Credits Refunded (+${entry.amount})`
            : `Monthly Free Credits (+${entry.amount})`,
      description: entry.description || `Current balance: ${entry.balanceAfter} credits.`,
      category: "system",
      type: entry.type === "PURCHASE" ? "success" : "info",
      createdAt: entry.createdAt.toISOString(),
      link: "/billing",
    });
  }

  for (const cred of credentials) {
    items.push({
      id: `cred-${cred.id}`,
      title: `Credential '${cred.name}' connected`,
      description: `${cred.type} credential saved and available for workflow nodes.`,
      category: "security",
      type: "info",
      createdAt: cred.createdAt.toISOString(),
      link: "/credentials",
    });
  }

  if (user) {
    if (user.creditBalance <= 10) {
      items.push({
        id: `low-credits-${user.id}`,
        title: `Low Credit Balance (${user.creditBalance} left)`,
        description: "Top up credits in Billing to avoid interrupted workflow runs.",
        category: "system",
        type: "warning",
        createdAt: new Date().toISOString(),
        link: "/billing",
      });
    }

    items.push({
      id: `welcome-${user.id}`,
      title: "Welcome to Kairo!",
      description: "Build automated workflows on the canvas or start from a quick template.",
      category: "system",
      type: "info",
      createdAt: user.createdAt.toISOString(),
      link: "/workflows",
    });
  }

  return items.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
};
