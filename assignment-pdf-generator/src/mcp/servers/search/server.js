import "dotenv/config";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { read_webpages } from "./search.service.js";

const server = new McpServer({
  name: "search-server",
  version: "1.0.0",
});

/**
 * Registers an MCP tool with consistent JSON text output and MCP error formatting.
 */
function registerSearchTool(name, config, handler) {
  server.registerTool(name, config, async (args) => {
    try {
      const result = await handler(args);
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    } catch (err) {
      return {
        isError: true,
        content: [{ type: "text", text: `Error: ${err.message}` }],
      };
    }
  });
}

registerSearchTool(
  "read_webpages",
  {
    title: "Reads webpages from Google search results",
    description:
      "Fetches Google search results via SerpAPI and extracts readable markdown from up to 2 pages via Jina Reader.",
    inputSchema: {
      query: z
        .string()
        .describe("Search query to fetch and read webpages for."),
    },
  },
  async ({ query }) => read_webpages(query)
);

const transport = new StdioServerTransport();
await server.connect(transport);
console.error("Search MCP server running on stdio");
