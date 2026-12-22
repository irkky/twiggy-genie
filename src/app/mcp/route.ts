import { WebStandardStreamableHTTPServerTransport as Transport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { server } from "@/backend/interfaces/mcp/server";
import {
  identify,
  origin,
  limit,
} from "@/backend/infrastructure/authentication/auth";
import { errorResponse, readJSON } from "@/backend/errors/error-handler";
async function handle(req: Request) {
  try {
    origin(req);
    const uid = await identify(req, true);
    await limit(req, "mcp" + uid, 300);
    const parsedBody = req.method === "POST" ? await readJSON(req) : undefined;
    const transport = new Transport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    const mcp = server(uid);
    await mcp.connect(transport);
    try {
      return await transport.handleRequest(req, { parsedBody });
    } finally {
      await mcp.close();
    }
  } catch (e) {
    return errorResponse(e, "mcp.transport");
  }
}
export { handle as POST, handle as GET, handle as DELETE };
