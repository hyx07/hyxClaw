/**
 * readJsonBody 的 UTF-8 完整性测试。
 *
 * 回归背景：早期实现是 `for await (const chunk of req) body += chunk`，每个 chunk
 * 单独 toString()，chunk 边界落在中文（3 字节 UTF-8）中间时会被劈成 U+FFFD。
 * 文档编辑保存（PUT /api/documents/content）整份提交 Markdown，必然跨多个 chunk，
 * 于是零星乱码被写回磁盘。
 */

import { describe, it, expect } from "vitest";
import http from "node:http";
import { Readable } from "node:stream";
import type { IncomingMessage } from "node:http";
import { readJsonBody } from "./http-types.js";

/** 把 JSON 文本按给定字节位置切成多个 chunk，模拟被劈开的多字节字符 */
function splitAt(buffer: Buffer, positions: number[]): Buffer[] {
  const chunks: Buffer[] = [];
  let start = 0;
  for (const position of [...positions, buffer.length]) {
    if (position <= start) continue;
    chunks.push(buffer.subarray(start, position));
    start = position;
  }
  return chunks;
}

function fakeRequest(chunks: Buffer[]): IncomingMessage {
  return Readable.from(chunks) as unknown as IncomingMessage;
}

describe("readJsonBody", () => {
  it("空 body 返回空对象", async () => {
    await expect(readJsonBody(fakeRequest([]))).resolves.toEqual({});
  });

  it("chunk 边界落在中文字符中间时不产生 U+FFFD", async () => {
    const payload = { path: "knowledge_base/历史规律/主线.md", content: "可见，生产直接是消费，消费直接是生产。".repeat(50) };
    const buffer = Buffer.from(JSON.stringify(payload), "utf-8");

    // 找一个 3 字节中文字符的中间位置切两刀（1+2 与 2+1 两种劈法都会出现）
    const text = "可见，生产直接是消费";
    const byteLength = Buffer.byteLength(text, "utf-8");
    const mid = byteLength - 1; // 最后一个字符的最后一个字节之前
    const chunks = splitAt(buffer, [mid, mid + 1 + byteLength - 2]);

    expect(chunks.length).toBeGreaterThan(1);
    const parsed = await readJsonBody<typeof payload>(fakeRequest(chunks));
    expect(parsed).toEqual(payload);
    expect(JSON.stringify(parsed)).not.toContain("\uFFFD");
  });

  it("真实 HTTP 大请求体（多 chunk）不产生 U+FFFD", async () => {
    const content = "消费直接是生产。每一方直接是它的对方。".repeat(8000);
    const received: string[] = [];
    const server = http.createServer(async (req, res) => {
      const body = await readJsonBody<{ content: string }>(req);
      received.push(body.content);
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ ok: true }));
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      const response = await fetch(`http://127.0.0.1:${port}/api/documents/content`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: "knowledge_base/x.md", content }),
      });
      expect(response.ok).toBe(true);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }

    expect(received).toHaveLength(1);
    expect(received[0]).toBe(content);
    expect(received[0]).not.toContain("\uFFFD");
  });
});
