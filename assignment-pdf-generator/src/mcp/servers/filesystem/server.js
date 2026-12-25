import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  listInputFiles,
  listOutputPdfs,
  getOutputPdf,
} from "./storage.service.js";

const server = new McpServer({
  name: "filesystem-server",
  version: "1.0.0",
});

/**
 * Registers an MCP tool with consistent JSON text output and MCP error formatting.
 */
function registerStorageTool(name, config, handler) {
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

registerStorageTool(
  "list_input_files",
  {
    title: "List Input Files",
    description: "Lists all assignment files available inside storage/input/.",
  },
  async () => listInputFiles()
);

registerStorageTool(
  "list_output_pdfs",
  {
    title: "List Output PDFs",
    description: "Lists previously generated PDFs inside storage/output/.",
    inputSchema: {
      userId: z
        .string()
        .optional()
        .describe("Optional user or session folder name (defaults to 'default')"),
    },
  },
  async ({ userId }) => listOutputPdfs({ userId })
);

registerStorageTool(
  "get_output_pdf",
  {
    title: "Get Output PDF",
    description:
      "Looks up a specific generated PDF in storage/output/ and returns its file path and metadata.",
    inputSchema: {
      fileName: z
        .string()
        .describe("PDF file name inside the user's output folder"),
      userId: z
        .string()
        .optional()
        .describe("Optional user or session folder name (defaults to 'default')"),
    },
  },
  async ({ fileName, userId }) => getOutputPdf({ fileName, userId })
);

const transport = new StdioServerTransport();
await server.connect(transport);
console.error("Filesystem MCP server running on stdio");
