/**
 * Core types for Harness Engineering-based Code Agent
 * Based on Anthropic's Managed Agents architecture: Session/Harness/Sandbox separation
 */

/**
 * Session State - Represents the persistent memory of an agent interaction
 */
export interface SessionState {
  id: string;
  createdAt: Date;
  updatedAt: Date;
  events: SessionEvent[];
  metadata: Record<string, unknown>;
}

/**
 * Session Event - Immutable event log entry
 */
export type SessionEvent =
  | UserMessageEvent
  | AssistantMessageEvent
  | ToolCallEvent
  | ToolResultEvent
  | SystemEvent;

export interface BaseEvent {
  id: string;
  timestamp: Date;
  type: string;
}

export interface UserMessageEvent extends BaseEvent {
  type: 'user_message';
  content: string;
  metadata?: Record<string, unknown>;
}

export interface AssistantMessageEvent extends BaseEvent {
  type: 'assistant_message';
  content: string;
  thought?: string;
  toolCalls?: ToolCallRequest[];
}

export interface ToolCallEvent extends BaseEvent {
  type: 'tool_call';
  toolName: string;
  input: unknown;
  callId: string;
}

export interface ToolResultEvent extends BaseEvent {
  type: 'tool_result';
  toolName: string;
  result: unknown;
  success: boolean;
  error?: string;
  callId: string;
}

export interface SystemEvent extends BaseEvent {
  type: 'system';
  message: string;
  level: 'info' | 'warn' | 'error';
}

/**
 * Tool Definition - Declarative tool schema
 */
export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: unknown; // Zod schema or JSON Schema
  handler: (input: unknown) => Promise<ToolResult>;
}

/**
 * Tool Result - Standardized tool output
 */
export interface ToolResult {
  success: boolean;
  data?: unknown;
  error?: string;
  metadata?: Record<string, unknown>;
}

/**
 * Tool Call Request - Model's request to invoke a tool
 */
export interface ToolCallRequest {
  id: string;
  name: string;
  input: unknown;
}

/**
 * Harness Configuration - Controls the agent's behavior
 */
export interface HarnessConfig {
  modelId: string;
  systemPrompt?: string;
  maxIterations?: number;
  timeoutMs?: number;
  allowedTools: string[];
  approvalRequired?: boolean;
  planMode?: boolean;
  guardrails?: GuardrailConfig;
}

/**
 * Guardrail Configuration - Hard constraints for safety
 */
export interface GuardrailConfig {
  blockPatterns?: string[];
  allowPatterns?: string[];
  maxCodeLength?: number;
  allowedFilePatterns?: string[];
  blockedCommands?: string[];
}

/**
 * Sandbox Execution Result
 */
export interface SandboxExecutionResult {
  success: boolean;
  output: string;
  exitCode?: number;
  error?: string;
  executionTimeMs: number;
}

/**
 * Sandbox Interface - Abstract execution environment
 * Brain-Hands decoupling: Harness calls Sandbox via this interface
 */
export interface Sandbox {
  execute(name: string, input: unknown): Promise<SandboxExecutionResult>;
  getName(): string;
  isHealthy(): Promise<boolean>;
  destroy(): Promise<void>;
}

/**
 * Harness Interface - The control loop
 */
export interface Harness {
  start(sessionId: string): Promise<void>;
  processMessage(message: string): Promise<ProcessMessageResult>;
  stop(): Promise<void>;
  getSessionState(): SessionState | undefined;
}

/**
 * Process Message Result
 */
export interface ProcessMessageResult {
  success: boolean;
  response?: string;
  toolCalls?: ToolCallRequest[];
  requiresApproval?: boolean;
  error?: string;
}

/**
 * Agent Orchestrator - High-level agent interface
 */
export interface Agent {
  createSession(config?: Partial<SessionConfig>): Promise<Session>;
  getSessions(): string[];
  destroySession(sessionId: string): Promise<void>;
}

export interface SessionConfig {
  harnessConfig: HarnessConfig;
  sandboxType: string;
  metadata?: Record<string, unknown>;
}

/**
 * Session Interface - User-facing session control
 */
export interface Session {
  id: string;
  sendMessage(message: string): Promise<ProcessMessageResult>;
  getState(): SessionState;
  approve(toolCallId: string): Promise<ProcessMessageResult>;
  reject(toolCallId: string): Promise<ProcessMessageResult>;
}
