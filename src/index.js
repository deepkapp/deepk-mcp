#!/usr/bin/env node
/**
 * DeepK MCP Stdio-to-Streamable-HTTP Bridge (zero runtime dependencies).
 *
 * Bridges local stdio MCP clients to DeepK's hosted Streamable HTTP endpoint
 * (`https://deepk.app/mcp`, MCP JSON-RPC 2.0 2025-03-26 / 2024-11-05).
 *
 * Environment variables:
 *   DEEPK_API_KEY     Required. DeepK Max MCP key (`dk_live_...`).
 *   DEEPK_MCP_URL     Optional. Defaults to `https://deepk.app/mcp`.
 *   DEEPK_TIMEOUT_MS  Optional. Request timeout in ms (default 30000).
 */

import { realpathSync } from "node:fs";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";

export const VERSION = "1.0.0";
export const DEFAULT_MCP_URL = "https://deepk.app/mcp";
export const DEFAULT_TIMEOUT_MS = 30_000;

export function normalizeApiKey(raw) {
  const s = String(raw || "").trim().replace(/^Bearer\s+/i, "").trim();
  if (!s) {
    throw new Error(
      "Missing DEEPK_API_KEY. Generate a dk_live_... key in DeepK (https://deepk.app/chart.html -> Settings -> MCP Keys)."
    );
  }
  if (!s.startsWith("dk_live_") || s.length < 20) {
    throw new Error("Invalid DEEPK_API_KEY format: expected a key starting with 'dk_live_'.");
  }
  return s;
}

export function validateEndpointUrl(rawUrl) {
  const target = String(rawUrl || DEFAULT_MCP_URL).trim();
  let parsed;
  try {
    parsed = new URL(target);
  } catch {
    throw new Error(`Invalid DEEPK_MCP_URL: ${target}`);
  }
  const isLocal = parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost" || parsed.hostname === "::1" || parsed.hostname === "[::1]";
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && isLocal)) {
    throw new Error(`Refusing insecure DEEPK_MCP_URL (${parsed.protocol}); use https://.`);
  }
  return parsed.toString();
}

function makeRpcError(id, code, message) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

function errorPayloadFor(parsed, code, message) {
  if (Array.isArray(parsed)) {
    const errs = parsed
      .filter((item) => item && typeof item === "object" && Object.prototype.hasOwnProperty.call(item, "id"))
      .map((item) => makeRpcError(item.id, code, message));
    return errs.length ? errs : null;
  }
  if (parsed && typeof parsed === "object" && Object.prototype.hasOwnProperty.call(parsed, "id")) {
    return makeRpcError(parsed.id, code, message);
  }
  return null;
}

function describeHttpFailure(status, bodyText) {
  let detail = "";
  try {
    const j = JSON.parse(bodyText);
    detail = j?.detail || j?.error?.message || "";
  } catch {
    detail = String(bodyText || "").trim().slice(0, 200);
  }
  if (status === 401) return `Authentication failed (HTTP 401): ${detail || "invalid or revoked DeepK MCP API key"}`;
  if (status === 403) return `Access denied (HTTP 403): ${detail || "active DeepK Max plan required for MCP access"}`;
  if (status === 429) return `Rate limit exceeded (HTTP 429): ${detail || "max 60 MCP requests per minute per key"}`;
  return `DeepK MCP upstream error (HTTP ${status})${detail ? `: ${detail}` : ""}`;
}

export function createBridge({
  apiKey,
  url = DEFAULT_MCP_URL,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetchImpl = globalThis.fetch,
  stderr = process.stderr,
} = {}) {
  const key = normalizeApiKey(apiKey);
  const endpoint = validateEndpointUrl(url);
  const timeout = Math.max(1000, Number(timeoutMs) || DEFAULT_TIMEOUT_MS);
  if (typeof fetchImpl !== "function") {
    throw new Error("Node.js 18+ with global fetch is required.");
  }

  let sessionId = null;

  function buildHeaders() {
    const headers = {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: `Bearer ${key}`,
      "User-Agent": `deepk-mcp-bridge/${VERSION}`,
    };
    if (sessionId) headers["Mcp-Session-Id"] = sessionId;
    return headers;
  }

  async function forwardLine(line) {
    const trimmed = String(line || "").trim();
    if (!trimmed) return null;

    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return JSON.stringify(makeRpcError(null, -32700, "Parse error: invalid JSON"));
    }

    let resp;
    try {
      resp = await fetchImpl(endpoint, {
        method: "POST",
        headers: buildHeaders(),
        body: trimmed,
        signal: AbortSignal.timeout(timeout),
      });
    } catch (err) {
      const msg = err?.name === "TimeoutError"
        ? `DeepK MCP request timed out after ${timeout}ms`
        : `DeepK MCP network error: ${err?.message || String(err)}`;
      stderr?.write(`[deepk-mcp] ${msg}\n`);
      const errObj = errorPayloadFor(parsed, -32000, msg);
      return errObj ? JSON.stringify(errObj) : null;
    }

    const nextSid = resp.headers?.get?.("mcp-session-id");
    if (nextSid) sessionId = nextSid;

    if (resp.status === 202 || resp.status === 204) {
      return null;
    }

    const text = await resp.text();
    if (!resp.ok) {
      // If upstream already returned a JSON-RPC error payload (e.g. 400 parse/invalid), preserve it
      try {
        const j = JSON.parse(text);
        if (j && typeof j === "object" && j.jsonrpc === "2.0" && j.error) {
          return JSON.stringify(j);
        }
      } catch {
        // fall through to synthesized JSON-RPC error
      }
      const msg = describeHttpFailure(resp.status, text);
      stderr?.write(`[deepk-mcp] ${msg}\n`);
      const errObj = errorPayloadFor(parsed, -32000, msg);
      return errObj ? JSON.stringify(errObj) : null;
    }

    const clean = text.trim();
    if (!clean) return null;
    // Normalize single-line newline-delimited JSON for stdio transport
    try {
      return JSON.stringify(JSON.parse(clean));
    } catch {
      return clean.replace(/\r?\n/g, " ");
    }
  }

  async function close() {
    if (!sessionId) return;
    const sid = sessionId;
    sessionId = null;
    try {
      await fetchImpl(endpoint, {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${key}`,
          "Mcp-Session-Id": sid,
          "User-Agent": `deepk-mcp-bridge/${VERSION}`,
        },
        signal: AbortSignal.timeout(3000),
      });
    } catch {
      // Best-effort session teardown
    }
  }

  return {
    forwardLine,
    close,
    getSessionId: () => sessionId,
  };
}

function printHelp() {
  process.stderr.write(
    `deepk-mcp v${VERSION} — Stdio bridge for DeepK Remote MCP (${DEFAULT_MCP_URL})\n\n` +
    `Usage:\n` +
    `  DEEPK_API_KEY=dk_live_... node src/index.js\n\n` +
    `Environment:\n` +
    `  DEEPK_API_KEY     Required. DeepK Max Bearer API key (dk_live_...)\n` +
    `  DEEPK_MCP_URL     Optional. Default: ${DEFAULT_MCP_URL}\n` +
    `  DEEPK_TIMEOUT_MS  Optional. Default: ${DEFAULT_TIMEOUT_MS}\n\n` +
    `Docs: https://deepk.app/en/mcp-server/\n`
  );
}

async function runCli() {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    printHelp();
    process.exit(0);
  }
  if (args.includes("--version") || args.includes("-v")) {
    process.stdout.write(`${VERSION}\n`);
    process.exit(0);
  }

  let bridge;
  try {
    bridge = createBridge({
      apiKey: process.env.DEEPK_API_KEY,
      url: process.env.DEEPK_MCP_URL || DEFAULT_MCP_URL,
      timeoutMs: process.env.DEEPK_TIMEOUT_MS || DEFAULT_TIMEOUT_MS,
    });
  } catch (err) {
    process.stderr.write(`[deepk-mcp] ${err.message}\n`);
    process.exit(1);
  }

  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  let chain = Promise.resolve();
  let closing = false;

  const shutdown = () => {
    if (closing) return;
    closing = true;
    chain = chain.then(() => bridge.close()).finally(() => process.exit(0));
  };

  rl.on("line", (line) => {
    chain = chain.then(async () => {
      const out = await bridge.forwardLine(line);
      if (out !== null) {
        process.stdout.write(`${out}\n`);
      }
    });
  });

  rl.on("close", shutdown);
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url;
  } catch {
    return pathToFileURL(process.argv[1]).href === import.meta.url;
  }
}

if (isMainModule()) {
  runCli();
}
