import type { IncomingMessage, ServerResponse } from "node:http";
import type { Config } from "../config/index.js";
import type { getLogger } from "../logger/index.js";
import type { Session } from "../types/index.js";
import type { ServerMessage } from "./protocol.js";

export type HttpContext = {
  req: IncomingMessage;
  res: ServerResponse;
  url: URL;
  config: Config;
  gitSyncEnabled: boolean;
  logger: ReturnType<typeof getLogger>;
  broadcast: (message: ServerMessage) => void;
};

export type RouteHandler = (context: HttpContext) => Promise<boolean>;

export function sendJson(res: ServerResponse, data: unknown, statusCode = 200): void {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(data));
}

export async function readJsonBody<T extends object = Record<string, unknown>>(req: IncomingMessage): Promise<T> {
  // 必须先拼接 Buffer 再一次性解码：逐块 `body += chunk` 会对每个 chunk 单独
  // toString()，一旦 chunk 边界落在多字节 UTF-8 字符（中文）中间，被劈开的两半
  // 都会变成 U+FFFD。文档编辑保存（PUT /api/documents/content）会整份提交 Markdown，
  // 几十 KB 的正文必然跨多个 chunk，于是随机出现零星乱码并被写回磁盘。
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk, "utf-8") : (chunk as Buffer));
  }
  const body = Buffer.concat(chunks).toString("utf-8");
  return (body ? JSON.parse(body) : {}) as T;
}

export function toSessionMessage(session: Session): Extract<ServerMessage, { type: "sessionLoaded" }> {
  return {
    type: "sessionLoaded",
    session: {
      id: session.id,
      title: session.title,
      messages: session.messages,
      lastProvider: session.lastProvider,
      lastModel: session.lastModel,
      lastThinkingEffort: session.lastThinkingEffort,
    },
  };
}
