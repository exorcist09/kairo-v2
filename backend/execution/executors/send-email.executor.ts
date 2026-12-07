import nodemailer from "nodemailer";
import {
  extractUpstreamText,
  getUpstreamResults,
  type NodeExecutor,
} from "./node_context.schema";
import type { EmailNodeData } from "./node-data.types";
import { prisma } from "../../lib/prisma";

export const executeEmail: NodeExecutor = async (node, context) => {
  const data = node.data as EmailNodeData;

  if (!data.credentialId) {
    throw new Error("Email credential is required");
  }

  if (!data.to) {
    throw new Error("Recipient email is required");
  }

  const upstreamResults = getUpstreamResults(node.id, context);
  let subject = data.subject?.trim();

  if (!subject) {
    const upstreamWithSubject = upstreamResults.find(
      (res) => typeof res?.subject === "string" && res.subject.trim(),
    );
    if (upstreamWithSubject) {
      subject = upstreamWithSubject.subject.trim();
    }
  }

  if (!subject) {
    throw new Error("Email subject is required");
  }

  let body = "";
  const useManualBody = data.bodyMode === "manual";

  if (useManualBody) {
    body = typeof data.body === "string" ? data.body : "";
  } else {
    const firstUpstream = upstreamResults[0];
    if (typeof firstUpstream?.body === "string" && firstUpstream.body.trim()) {
      body = firstUpstream.body;
    } else {
      body = extractUpstreamText(node.id, context);
    }
    if (!body && data.bodyMode !== "auto" && typeof data.body === "string") {
      body = data.body;
    }
  }

  if (!body || !body.trim()) {
    throw new Error(
      useManualBody
        ? "Email body is required"
        : "Previous node did not return any content for email body",
    );
  }

  // Get user's SMTP credentials
  const credential = await prisma.credential.findUnique({
    where: {
      id: data.credentialId,
    },
  });

  if (!credential) {
    throw new Error("Email credential not found");
  }

  let smtp: Record<string, any>;
  try {
    smtp = JSON.parse(credential.value);
  } catch {
    throw new Error(
      "Invalid Email credential format. Expected JSON with host, port, username, password.",
    );
  }

  const host = smtp.host;
  const port = Number(smtp.port) || 587;
  const secure =
    typeof smtp.secure === "boolean" ? smtp.secure : port === 465;
  const user = smtp.username || smtp.user || smtp.email;
  const pass = smtp.password || smtp.pass;
  const fromAddress = smtp.from || user || data.from;

  if (!host || !user || !pass) {
    throw new Error(
      "Email credential must include host, username, and password",
    );
  }

  if (!fromAddress) {
    throw new Error("Sender email address is missing in Email credential");
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: {
      user,
      pass,
    },
  });

  const info = await transporter.sendMail({
    from: fromAddress,
    to: data.to,
    subject,
    text: body,
  });

  return {
    messageId: info.messageId,
    from: fromAddress,
    to: data.to,
    accepted: info.accepted,
    rejected: info.rejected,
  };
};
