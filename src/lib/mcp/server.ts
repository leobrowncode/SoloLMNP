import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { authConfig } from "@/lib/auth/session";
import type { Database } from "@/lib/db/client";
import { SERVER_INSTRUCTIONS } from "./guide";
import { verifyAccessToken, withCors } from "./oauth";
import { ToolError, TOOLS } from "./tools";

export { CORS_HEADERS } from "./oauth";

export function createMcpServer(db: Database, onWrite?: () => void): McpServer {
  const server = new McpServer({ name: "sololmnp", title: "SoloLMNP", version: "2.0.0" }, { instructions: SERVER_INSTRUCTIONS });
  for (const tool of TOOLS) {
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: tool.input,
        annotations: { title: tool.title, readOnlyHint: !tool.write, destructiveHint: tool.destructive ?? false, openWorldHint: false },
      },
      async (args: Record<string, unknown>) => {
        try {
          const output = await tool.run(db, args);
          if (tool.write) onWrite?.();
          return { content: [{ type: "text" as const, text: typeof output === "string" ? output : JSON.stringify(output, null, 2) }] };
        } catch (error) {
          if (error instanceof ToolError) return { isError: true, content: [{ type: "text" as const, text: error.message }] };
          if (error instanceof z.ZodError) return { isError: true, content: [{ type: "text" as const, text: error.issues.map((issue) => `${issue.path.join(".")} : ${issue.message}`).join("\n") }] };
          console.error(error);
          return { isError: true, content: [{ type: "text" as const, text: "Erreur interne, rien n'a été enregistré." }] };
        }
      },
    );
  }
  return server;
}

function unauthorized(origin: string, message: string): Response {
  return Response.json(
    { error: "invalid_token", error_description: message },
    { status: 401, headers: { "www-authenticate": `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource", error="invalid_token"` } },
  );
}

/** Point MCP en HTTP « streamable », sans session : un serveur par requête, réponses JSON. */
export async function handleMcp(request: Request, origin: string, db: () => Promise<Database>, onWrite?: () => void): Promise<Response> {
  const config = authConfig();
  if (config.mode === "misconfigured") return withCors(new Response(`Configuration incomplète : ${config.missing.join(", ")}.`, { status: 503 }));
  if (config.mode === "enforced" && !(await verifyAccessToken(request.headers.get("authorization"), origin, config))) {
    return withCors(unauthorized(origin, "Jeton absent ou expiré."));
  }
  if (request.method !== "POST") return withCors(new Response(null, { status: 405, headers: { allow: "POST, OPTIONS" } }));
  const server = createMcpServer(await db(), onWrite);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try {
    return withCors(await transport.handleRequest(request));
  } finally {
    await server.close();
  }
}
