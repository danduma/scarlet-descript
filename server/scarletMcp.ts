import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { readScarletSession, resolveScarletEngineBinary } from "./scarletSession.js";

export interface McpToolResult {
  rawText: string;
  parsed: unknown;
  isError: boolean;
}

class ScarletMcpBridge {
  private client: Client | null = null;
  private transport: StdioClientTransport | null = null;
  private connectedKey: string | null = null;
  private connecting: Promise<Client> | null = null;
  private currentProjectId: string | null = null;

  private async ensureConnected(projectId?: string): Promise<Client> {
    const session = readScarletSession();
    const targetProject = projectId ?? this.currentProjectId ?? "latest";
    const key = `${session.url}|${session.token.slice(0, 12)}`;

    if (this.client && this.connectedKey === key) {
      if (projectId && projectId !== this.currentProjectId) {
        await this.selectProjectInternal(this.client, projectId);
      }
      return this.client;
    }

    if (this.connecting) {
      const c = await this.connecting;
      if (projectId && projectId !== this.currentProjectId) {
        await this.selectProjectInternal(c, projectId);
      }
      return c;
    }

    this.connecting = this.connectFresh(session.url, session.token, session.dataDir, targetProject, key);
    try {
      return await this.connecting;
    } finally {
      this.connecting = null;
    }
  }

  private async connectFresh(
    url: string,
    token: string,
    dataDir: string,
    projectId: string,
    key: string
  ): Promise<Client> {
    await this.close();

    const engineBin = resolveScarletEngineBinary();
    const transport = new StdioClientTransport({
      command: engineBin,
      args: ["mcp", "--server", url, "--data", dataDir, "--project", projectId],
      env: {
        ...process.env,
        SCARLET_SERVER: url,
        SCARLET_TOKEN: token,
        SCARLET_DATA: dataDir,
      },
      stderr: "pipe",
    });

    const client = new Client(
      { name: "scarlet-descript", version: "0.1.0" },
      { capabilities: {} }
    );

    transport.onclose = () => {
      if (this.client === client) {
        this.client = null;
        this.transport = null;
        this.connectedKey = null;
        this.currentProjectId = null;
      }
    };

    await client.connect(transport);
    this.client = client;
    this.transport = transport;
    this.connectedKey = key;
    this.currentProjectId = projectId === "latest" ? null : projectId;
    return client;
  }

  private async selectProjectInternal(client: Client, projectId: string): Promise<void> {
    await client.callTool({
      name: "project_select",
      arguments: { projectId },
    });
    this.currentProjectId = projectId;
  }

  async callTool(name: string, args: Record<string, unknown>, projectId?: string): Promise<McpToolResult> {
    const client = await this.ensureConnected(projectId);
    const result = await client.callTool({
      name,
      arguments: args,
    });

    const content = Array.isArray(result.content) ? result.content : [];
    const texts = content
      .filter((item): item is { type: "text"; text: string } => item.type === "text" && typeof item.text === "string")
      .map((item) => item.text);
    const rawText = texts.join("\n").trim();

    let parsed: unknown = rawText;
    if (rawText) {
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = rawText;
      }
    }

    const isError = Boolean(result.isError);
    if (isError) {
      const msg =
        typeof parsed === "object" && parsed && "error" in parsed
          ? String((parsed as { error: unknown }).error)
          : rawText || `MCP tool ${name} failed`;
      throw new Error(msg);
    }

    return { rawText, parsed, isError };
  }

  async close(): Promise<void> {
    const c = this.client;
    const t = this.transport;
    this.client = null;
    this.transport = null;
    this.connectedKey = null;
    this.currentProjectId = null;
    await Promise.allSettled([c?.close(), t?.close()]);
  }
}

export const scarletMcp = new ScarletMcpBridge();
