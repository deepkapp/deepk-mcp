import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import test from "node:test";

import { createBridge, normalizeApiKey, validateEndpointUrl } from "../src/index.js";

const CLI_PATH = fileURLToPath(new URL("../src/index.js", import.meta.url));
const VALID_KEY = "dk_live_test_key_0123456789abcdef";

function startMockMcpServer() {
  const seen = { auth: [], sessionIds: [], deleted: false, methods: [] };
  const server = createServer(async (req, res) => {
    seen.auth.push(req.headers.authorization || "");
    if (req.headers["mcp-session-id"]) {
      seen.sessionIds.push(req.headers["mcp-session-id"]);
    }

    if (req.headers.authorization !== `Bearer ${VALID_KEY}`) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ detail: "invalid or revoked MCP API key" }));
      return;
    }

    if (req.method === "DELETE") {
      seen.deleted = true;
      res.writeHead(204);
      res.end();
      return;
    }

    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString("utf8");
    const body = JSON.parse(raw);

    const handleOne = (msg) => {
      seen.methods.push(msg.method);
      if (msg.method === "notifications/initialized") return null;
      if (msg.method === "initialize") {
        return {
          jsonrpc: "2.0",
          id: msg.id,
          result: {
            protocolVersion: "2025-03-26",
            serverInfo: { name: "deepk-mcp", version: "1.0.0" },
            capabilities: { tools: { listChanged: false } },
          },
        };
      }
      if (msg.method === "tools/list") {
        return {
          jsonrpc: "2.0",
          id: msg.id,
          result: { tools: [{ name: "search_instruments" }, { name: "get_signals" }] },
        };
      }
      if (msg.method === "trigger_429") {
        return "RATE_LIMIT";
      }
      return { jsonrpc: "2.0", id: msg.id, result: { ok: true, method: msg.method } };
    };

    if (Array.isArray(body)) {
      const out = body.map(handleOne).filter(Boolean);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(out));
      return;
    }

    const single = handleOne(body);
    if (single === "RATE_LIMIT") {
      res.writeHead(429, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ detail: "MCP rate limit exceeded" }));
      return;
    }
    if (single === null) {
      res.writeHead(202);
      res.end();
      return;
    }
    const headers = { "Content-Type": "application/json" };
    if (body.method === "initialize") headers["Mcp-Session-Id"] = "sess_mock_1234";
    res.writeHead(200, headers);
    res.end(JSON.stringify(single));
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({
        url: `http://127.0.0.1:${port}/mcp`,
        seen,
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}

test("normalizeApiKey and validateEndpointUrl enforce safe formats", () => {
  assert.equal(normalizeApiKey(`Bearer ${VALID_KEY}`), VALID_KEY);
  assert.throws(() => normalizeApiKey(""), /Missing DEEPK_API_KEY/);
  assert.throws(() => normalizeApiKey("sk_wrong_1234567890123456"), /Invalid DEEPK_API_KEY/);
  assert.equal(validateEndpointUrl("https://deepk.app/mcp"), "https://deepk.app/mcp");
  assert.equal(validateEndpointUrl("http://127.0.0.1:8000/mcp"), "http://127.0.0.1:8000/mcp");
  assert.throws(() => validateEndpointUrl("http://example.com/mcp"), /insecure/);
});

test("bridge forwards initialize, session header, notifications, batches, and errors", async () => {
  const mock = await startMockMcpServer();
  const stderrLines = [];
  const stderr = { write: (s) => stderrLines.push(s) };

  try {
    const bridge = createBridge({ apiKey: VALID_KEY, url: mock.url, stderr });

    const rInit = JSON.parse(await bridge.forwardLine(JSON.stringify({
      jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" },
    })));
    assert.equal(rInit.id, 1);
    assert.equal(rInit.result.serverInfo.name, "deepk-mcp");
    assert.equal(bridge.getSessionId(), "sess_mock_1234");

    const rNotif = await bridge.forwardLine(JSON.stringify({
      jsonrpc: "2.0", method: "notifications/initialized",
    }));
    assert.equal(rNotif, null);

    const rTools = JSON.parse(await bridge.forwardLine(JSON.stringify({
      jsonrpc: "2.0", id: 2, method: "tools/list", params: {},
    })));
    assert.equal(rTools.result.tools.length, 2);
    assert.ok(mock.seen.sessionIds.includes("sess_mock_1234"));

    const rBatch = JSON.parse(await bridge.forwardLine(JSON.stringify([
      { jsonrpc: "2.0", id: 3, method: "ping" },
      { jsonrpc: "2.0", id: 4, method: "tools/list" },
    ])));
    assert.equal(rBatch.length, 2);
    assert.equal(rBatch[0].id, 3);
    assert.equal(rBatch[1].id, 4);

    const r429 = JSON.parse(await bridge.forwardLine(JSON.stringify({
      jsonrpc: "2.0", id: 5, method: "trigger_429",
    })));
    assert.equal(r429.id, 5);
    assert.match(r429.error.message, /429/);

    const rBad = JSON.parse(await bridge.forwardLine("{not-json"));
    assert.equal(rBad.error.code, -32700);

    await bridge.close();
    assert.equal(mock.seen.deleted, true);

    const badAuthBridge = createBridge({
      apiKey: "dk_live_wrong_key_0123456789abcdef",
      url: mock.url,
      stderr,
    });
    const r401 = JSON.parse(await badAuthBridge.forwardLine(JSON.stringify({
      jsonrpc: "2.0", id: 6, method: "tools/list",
    })));
    assert.equal(r401.id, 6);
    assert.match(r401.error.message, /401/);
  } finally {
    await mock.close();
  }
});

test("CLI subprocess streams stdio cleanly and exits non-zero when key missing", async () => {
  // Missing key -> non-zero exit with clean stderr message and empty stdout
  const missing = await new Promise((resolve) => {
    const cp = spawn(process.execPath, [CLI_PATH], { env: { PATH: process.env.PATH } });
    let out = "", err = "";
    cp.stdout.on("data", (d) => { out += d; });
    cp.stderr.on("data", (d) => { err += d; });
    cp.on("close", (code) => resolve({ code, out, err }));
  });
  assert.equal(missing.code, 1);
  assert.equal(missing.out, "");
  assert.match(missing.err, /Missing DEEPK_API_KEY/);

  // End-to-end stdio session against mock HTTP server
  const mock = await startMockMcpServer();
  try {
    const res = await new Promise((resolve) => {
      const cp = spawn(process.execPath, [CLI_PATH], {
        env: { PATH: process.env.PATH, DEEPK_API_KEY: VALID_KEY, DEEPK_MCP_URL: mock.url },
      });
      let out = "", err = "";
      cp.stdout.on("data", (d) => { out += d; });
      cp.stderr.on("data", (d) => { err += d; });
      cp.on("close", (code) => resolve({ code, out, err }));
      cp.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 10, method: "initialize", params: {} }) + "\n");
      cp.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
      cp.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 11, method: "tools/list", params: {} }) + "\n");
      cp.stdin.end();
    });
    assert.equal(res.code, 0, res.err);
    const lines = res.out.trim().split("\n").map((l) => JSON.parse(l));
    assert.equal(lines.length, 2);
    assert.equal(lines[0].id, 10);
    assert.equal(lines[1].id, 11);
    assert.equal(mock.seen.deleted, true);
  } finally {
    await mock.close();
  }
});
