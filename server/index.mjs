#!/usr/bin/env node
import { AppStoreConnectClient } from "./client.mjs";
import { createMcpServer } from "./mcp.mjs";
import { callTool, getToolList } from "./tools.mjs";

const client = new AppStoreConnectClient();

const server = createMcpServer({
  name: "appstore-connect-mcp",
  version: "1.0.0",
  tools: getToolList(),
  onCallTool: (name, args) => callTool(name, args, client),
});

const handle = server.start(process.stdin, process.stdout);
const shutdown = () => {
  handle.close();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
