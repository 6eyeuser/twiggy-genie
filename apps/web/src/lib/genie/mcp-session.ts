import { createMCPClient } from '@ai-sdk/mcp';

export interface ToolError {
  code: string;
  message: string;
  hint: string;
}

export interface ToolCallResult {
  ok: boolean;
  data?: any;
  error?: ToolError;
  /** true when the failure was a transport/network error (not a typed tool error) */
  transient?: boolean;
}

export interface McpSession {
  callTool(name: string, args?: Record<string, unknown>): Promise<ToolCallResult>;
  tools(): Promise<Record<string, any>>;
  close(): Promise<void>;
}

/** Opens an authenticated MCP client session for one user (Genie reaches commerce only through MCP). */
export async function openMcpSession(url: string, token: string): Promise<McpSession> {
  const client = await createMCPClient({
    transport: {
      type: 'http',
      url,
      headers: { Authorization: `Bearer ${token}` },
    },
    clientName: 'twiggy-genie',
    version: '1.0.0',
    maxRetries: 0,
    protocolVersionDiscovery: false,
  });

  async function callTool(name: string, args: Record<string, unknown> = {}): Promise<ToolCallResult> {
    try {
      const res: any = await client.callTool({ name, arguments: args });
      if (res?.structuredContent && typeof res.structuredContent === 'object') {
        const sc: any = res.structuredContent;
        if (res.isError || sc.ok === false) {
          return {
            ok: false,
            error: sc.error ?? { code: 'TOOL_ERROR', message: 'Tool call failed.', hint: 'Check the arguments.' },
          };
        }
        return { ok: true, data: sc };
      }
      const text = Array.isArray(res?.content) ? res.content.find((c: any) => c?.type === 'text')?.text : undefined;
      let parsed: any = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = null;
      }
      if (res?.isError || (parsed && parsed.ok === false)) {
        return {
          ok: false,
          error: parsed?.error ?? { code: 'TOOL_ERROR', message: text || 'Tool call failed.', hint: 'Check the arguments.' },
        };
      }
      return { ok: true, data: parsed };
    } catch (e) {
      return {
        ok: false,
        transient: true,
        error: { code: 'TRANSPORT_ERROR', message: e instanceof Error ? e.message : String(e), hint: 'The MCP server could not be reached.' },
      };
    }
  }

  return {
    callTool,
    tools: async () => (await client.tools()) as Record<string, any>,
    close: async () => {
      try {
        await client.close();
      } catch {
        /* ignore */
      }
    },
  };
}
