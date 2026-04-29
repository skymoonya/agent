/**
 * Harness - The control loop that orchestrates Model, Tools, and Environment
 * Implements the "Brain" layer with separation from "Hands" (Sandbox)
 */

import { EventEmitter } from 'events';
import {
  Harness as HarnessInterface,
  HarnessConfig,
  ProcessMessageResult,
  ToolCallRequest,
  SessionState,
} from './types.js';
import { SessionManager, sessionManager } from './session-manager.js';
import { BaseSandbox } from './sandbox.js';
import { GuardrailEngine, createSecureGuardrail } from './guardrails.js';

interface PendingApproval {
  toolCall: ToolCallRequest;
  resolved: boolean;
  approved?: boolean;
  resolve?: (result: ProcessMessageResult) => void;
  reject?: (error: Error) => void;
}

/**
 * Harness Implementation - Core control loop
 */
export class Harness extends EventEmitter implements HarnessInterface {
  private config: HarnessConfig;
  private sessionId: string | null = null;
  private sessionManager: SessionManager;
  private sandbox: BaseSandbox;
  private guardrail: GuardrailEngine;
  private pendingApprovals: Map<string, PendingApproval> = new Map();
  private isRunning: boolean = false;
  private iterationCount: number = 0;

  constructor(
    config: HarnessConfig,
    sandbox: BaseSandbox,
    sessionManagerInstance?: SessionManager
  ) {
    super();
    this.config = {
      maxIterations: 10,
      timeoutMs: 30000,
      planMode: false,
      ...config,
    };
    this.sandbox = sandbox;
    this.sessionManager = sessionManagerInstance || sessionManager;
    this.guardrail = createSecureGuardrail();
  }

  /**
   * Start the harness with a session
   */
  async start(sessionId: string): Promise<void> {
    if (this.isRunning) {
      throw new Error('Harness is already running');
    }

    this.sessionId = sessionId;
    this.isRunning = true;
    this.iterationCount = 0;

    // Initialize session
    const session = this.sessionManager.getSession(sessionId);
    if (!session) {
      this.sessionManager.createSession(sessionId);
    }

    this.emit('harness:started', { sessionId });
  }

  /**
   * Process a user message through the control loop
   */
  async processMessage(message: string): Promise<ProcessMessageResult> {
    if (!this.sessionId) {
      throw new Error('Harness not started. Call start() first.');
    }

    try {
      // Append user message to session
      this.sessionManager.appendEvent(this.sessionId, {
        type: 'user_message',
        content: message,
      } as any);

      // Run the control loop
      return await this.runControlLoop(message);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      return {
        success: false,
        error: errorMessage,
      };
    }
  }

  /**
   * Approve a pending tool call
   */
  async approve(toolCallId: string): Promise<ProcessMessageResult> {
    const pending = this.pendingApprovals.get(toolCallId);
    if (!pending) {
      throw new Error(`No pending approval found for ${toolCallId}`);
    }

    pending.approved = true;
    pending.resolved = true;

    if (pending.resolve) {
      // Execute the approved tool call
      void this.executeToolCall(pending.toolCall);
      pending.resolve({ success: true, response: 'Tool call executed' });
    }

    this.pendingApprovals.delete(toolCallId);

    return {
      success: true,
      response: 'Tool call approved and executed',
    };
  }

  /**
   * Reject a pending tool call
   */
  async reject(toolCallId: string): Promise<ProcessMessageResult> {
    const pending = this.pendingApprovals.get(toolCallId);
    if (!pending) {
      throw new Error(`No pending approval found for ${toolCallId}`);
    }

    pending.approved = false;
    pending.resolved = true;

    if (pending.reject) {
      pending.reject(new Error('Tool call rejected by user'));
    }

    this.pendingApprovals.delete(toolCallId);

    return {
      success: true,
      response: 'Tool call rejected',
    };
  }

  /**
   * Get current session state
   */
  getSessionState(): SessionState | undefined {
    if (!this.sessionId) {
      return undefined;
    }
    return this.sessionManager.getSession(this.sessionId);
  }

  /**
   * Stop the harness
   */
  async stop(): Promise<void> {
    this.isRunning = false;
    this.sessionId = null;
    this.pendingApprovals.clear();
    this.emit('harness:stopped');
  }

  /**
   * Main control loop - orchestrates model inference and tool execution
   */
  private async runControlLoop(initialMessage: string): Promise<ProcessMessageResult> {
    let currentMessage = initialMessage;

    while (this.isRunning && this.iterationCount < this.config.maxIterations!) {
      this.iterationCount++;
      this.emit('loop:iteration', { iteration: this.iterationCount });

      try {
        // Call the model (placeholder - integrate with actual LLM)
        const modelResponse = await this.callModel(currentMessage);

        // Append assistant message
        this.sessionManager.appendEvent(this.sessionId!, {
          type: 'assistant_message',
          content: modelResponse.content,
          thought: modelResponse.thought,
          toolCalls: modelResponse.toolCalls,
        } as any);

        // No tool calls - return final response
        if (!modelResponse.toolCalls || modelResponse.toolCalls.length === 0) {
          return {
            success: true,
            response: modelResponse.content,
          };
        }

        // Process tool calls
        const toolResults: string[] = [];
        for (const toolCall of modelResponse.toolCalls) {
          // Evaluate guardrails
          const guardrailResult = this.guardrail.evaluateToolCall(toolCall);
          if (!guardrailResult.passed) {
            this.emit('guardrail:violation', {
              toolCall,
              violations: guardrailResult.violations,
              severity: guardrailResult.severity,
            });

            if (guardrailResult.severity === 'critical') {
              return {
                success: false,
                error: `Tool call blocked by guardrails: ${guardrailResult.violations.join(', ')}`,
                requiresApproval: false,
              };
            }
          }

          // Execute tool call (with optional approval)
          const result = await this.executeToolCall(toolCall);
          toolResults.push(JSON.stringify(result));

          // Append tool events
          this.sessionManager.appendEvent(this.sessionId!, {
            type: 'tool_call',
            toolName: toolCall.name,
            input: toolCall.input,
            callId: toolCall.id,
          } as any);

          this.sessionManager.appendEvent(this.sessionId!, {
            type: 'tool_result',
            toolName: toolCall.name,
            result: result,
            success: true,
            callId: toolCall.id,
          } as any);
        }

        // Prepare next iteration message with tool results
        currentMessage = `Tool execution results:\n${toolResults.join('\n\n')}\n\nContinue with the task.`;
      } catch (error) {
        this.emit('loop:error', { error });

        return {
          success: false,
          error: error instanceof Error ? error.message : String(error),
        };
      }
    }

    if (this.iterationCount >= this.config.maxIterations!) {
      return {
        success: false,
        error: `Maximum iterations (${this.config.maxIterations}) reached`,
      };
    }

    return {
      success: false,
      error: 'Control loop terminated',
    };
  }

  /**
   * Call the LLM model (placeholder for actual integration)
   */
  private async callModel(message: string): Promise<{
    content: string;
    thought?: string;
    toolCalls?: ToolCallRequest[];
  }> {
    this.emit('model:call', { message });

    // TODO: Integrate with actual LLM provider (Anthropic, OpenAI, etc.)
    // This is a placeholder that demonstrates the control flow

    // Build prompt from session history
    const events = this.sessionManager.getLastEvents(this.sessionId!, 10);
    const context = events
      .map((event) => {
        if (event.type === 'user_message') {
          return `User: ${event.content}`;
        }
        if (event.type === 'assistant_message') {
          return `Assistant: ${event.content}`;
        }
        return '';
      })
      .join('\n');

    console.log('Model would process:', context);

    // Placeholder response - in production, this calls the actual LLM
    return {
      content: 'I understand your request. How can I help you further?',
      thought: 'Analyzing the request...',
      toolCalls: [],
    };
  }

  /**
   * Execute a tool call with optional approval flow
   */
  private async executeToolCall(toolCall: ToolCallRequest): Promise<unknown> {
    // Check if tool requires approval
    if (this.config.approvalRequired) {
      const result = await this.requestApproval(toolCall);
      if (!result.approved) {
        throw new Error('Tool call rejected by user');
      }
    }

    // Execute through sandbox (Brain-Hands decoupling)
    const result = await this.sandbox.execute(toolCall.name, toolCall.input);

    if (!result.success) {
      throw new Error(result.error || 'Tool execution failed');
    }

    return result.output;
  }

  /**
   * Request user approval for a tool call
   */
  private async requestApproval(toolCall: ToolCallRequest): Promise<{ approved: boolean }> {
    return new Promise((resolve, reject) => {
      const pending: PendingApproval = {
        toolCall,
        resolved: false,
        resolve: () => {
          resolve({ approved: true });
        },
        reject: () => {
          resolve({ approved: false });
        },
      };

      this.pendingApprovals.set(toolCall.id, pending);
      this.emit('approval:required', { toolCall, pendingApproval: pending });

      // Timeout after configured duration
      const timeoutMs = this.config.timeoutMs || 30000;
      setTimeout(() => {
        if (!pending.resolved) {
          reject(new Error('Approval timeout'));
        }
      }, timeoutMs);
    });
  }
}

/**
 * Create a harness instance
 */
export function createHarness(
  config: HarnessConfig,
  sandbox: BaseSandbox,
  sessionManager?: SessionManager
): Harness {
  return new Harness(config, sandbox, sessionManager);
}
