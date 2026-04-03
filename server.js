import express from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";

// ── MCP Server Definition ──────────────────────────────────────────────────

const server = new McpServer({
  name: "emailable-mcp",
  version: "1.0.0",
});

// Tool: verify_email
server.tool(
  "verify_email",
  "Verify whether an email address is deliverable using the Emailable.com API. Returns state (deliverable/undeliverable/risky/unknown), a confidence score, and a reason code.",
  {
    email: z.string().email().describe("The email address to verify"),
  },
  async ({ email }) => {
    const apiKey = process.env.EMAILABLE_API_KEY;

    if (!apiKey) {
      return {
        content: [{
          type: "text",
          text: JSON.stringify({ error: "EMAILABLE_API_KEY environment variable is not set on the server." }),
        }],
        isError: true,
      };
    }

    try {
      const url = `https://api.emailable.com/v1/verify?email=${encodeURIComponent(email)}&api_key=${apiKey}`;
      const response = await fetch(url);

      if (!response.ok) {
        return {
          content: [{
            type: "text",
            text: JSON.stringify({ error: `Emailable API returned HTTP ${response.status}` }),
          }],
          isError: true,
        };
      }

      const data = await response.json();

      return {
        content: [{
          type: "text",
          text: JSON.stringify(data, null, 2),
        }],
      };
    } catch (err) {
      return {
        content: [{
          type: "text",
          text: JSON.stringify({ error: `Request failed: ${err.message}` }),
        }],
        isError: true,
      };
    }
  }
);

// ── Express HTTP Server ────────────────────────────────────────────────────

const app = express();
app.use(express.json());

// Health check — lets Railway (and you) confirm the server is alive
app.get("/", (req, res) => {
  res.json({ status: "ok", name: "emailable-mcp", version: "1.0.0" });
});

// MCP endpoint — Claude Cowork connects here
app.all("/mcp", async (req, res) => {
  try {
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined, // stateless — no session needed
    });

    res.on("close", () => transport.close());
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error("MCP handler error:", err);
    if (!res.headersSent) {
      res.status(500).json({ error: "Internal server error" });
    }
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`✅ Emailable MCP server running on port ${PORT}`);
  console.log(`   Health check: http://localhost:${PORT}/`);
  console.log(`   MCP endpoint: http://localhost:${PORT}/mcp`);
});
