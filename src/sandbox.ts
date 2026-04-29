/**
 * Sandbox - Abstract execution environment
 * Implements the "Hands" layer with Brain-Hands decoupling
 * All tool execution goes through this interface
 */

import { Sandbox as SandboxInterface, SandboxExecutionResult, ToolDefinition } from './types.js';
import { EventEmitter } from 'events';

export abstract class BaseSandbox extends EventEmitter implements SandboxInterface {
  protected healthy: boolean = true;
  protected executionCount: number = 0;

  abstract getName(): string;
  abstract execute(name: string, input: unknown): Promise<SandboxExecutionResult>;

  /**
   * Check if sandbox is healthy and ready to execute
   */
  async isHealthy(): Promise<boolean> {
    return this.healthy;
  }

  /**
   * Get execution statistics
   */
  getStats(): {
    totalExecutions: number;
    isHealthy: boolean;
  } {
    return {
      totalExecutions: this.executionCount,
      isHealthy: this.healthy,
    };
  }

  /**
   * Mark sandbox as unhealthy
   */
  protected markUnhealthy(reason: string): void {
    console.error(`Sandbox ${this.getName()} marked unhealthy: ${reason}`);
    this.healthy = false;
    this.emit('unhealthy', reason);
  }

  /**
   * Destroy the sandbox and cleanup resources
   */
  abstract destroy(): Promise<void>;

  /**
   * Protected helper to track execution
   */
  protected async trackExecution<T>(
    operation: () => Promise<T>
  ): Promise<{ result: T; executionTimeMs: number }> {
    const startTime = Date.now();
    this.executionCount++;

    try {
      const result = await operation();
      void startTime; // Mark as used
      const executionTimeMs = Date.now() - startTime;
      return { result, executionTimeMs };
    } catch (_error) {
      void startTime; // Mark as used
      throw _error;
    }
  }
}

/**
 * Local Process Sandbox - Executes tools in local subprocesses
 */
export class LocalProcessSandbox extends BaseSandbox {
  private tools: Map<string, ToolDefinition> = new Map();

  constructor() {
    super();
  }

  getName(): string {
    return 'local-process-sandbox';
  }

  /**
   * Register a tool
   */
  registerTool(tool: ToolDefinition): void {
    this.tools.set(tool.name, tool);
    this.emit('tool:registered', tool.name);
  }

  /**
   * Get registered tool names
   */
  getAvailableTools(): string[] {
    return Array.from(this.tools.keys());
  }

  /**
   * Execute a tool by name
   */
  async execute(name: string, input: unknown): Promise<SandboxExecutionResult> {
    const tool = this.tools.get(name);

    if (!tool) {
      return {
        success: false,
        output: '',
        error: `Tool '${name}' not found. Available tools: ${this.getAvailableTools().join(', ')}`,
        executionTimeMs: 0,
      };
    }

    if (!this.healthy) {
      return {
        success: false,
        output: '',
        error: 'Sandbox is unhealthy',
        executionTimeMs: 0,
      };
    }

    try {
      const { result, executionTimeMs } = await this.trackExecution(async () => {
        return await tool.handler(input);
      });

      return {
        success: result.success,
        output: JSON.stringify(result.data, null, 2),
        exitCode: result.success ? 0 : 1,
        error: result.error,
        executionTimeMs,
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      return {
        success: false,
        output: '',
        error: `Execution failed: ${errorMessage}`,
        executionTimeMs: 0,
      };
    }
  }

  /**
   * Destroy the sandbox
   */
  async destroy(): Promise<void> {
    this.tools.clear();
    this.markUnhealthy('Destroyed');
    this.emit('destroyed');
  }
}

/**
 * Create a local process sandbox
 */
export function createLocalSandbox(): LocalProcessSandbox {
  return new LocalProcessSandbox();
}
