/**
 * Agent - High-level orchestrator that manages Sessions and Harness instances
 * User-facing interface for creating and controlling agent sessions
 */

import { EventEmitter } from 'events';
import {
  Agent,
  Session,
  SessionConfig,
  ProcessMessageResult,
  SessionState,
  HarnessConfig,
} from './types.js';
import { Harness, createHarness } from './harness.js';
import { createLocalSandbox } from './sandbox.js';
import { sessionManager } from './session-manager.js';
import { getCodeTools } from './tools/code-tools.js';

export class AgentImpl extends EventEmitter implements Agent {
  private sessions: Map<string, SessionImpl> = new Map();
  private defaultHarnessConfig: Partial<HarnessConfig>;

  constructor(defaultConfig?: Partial<HarnessConfig>) {
    super();
    this.defaultHarnessConfig = defaultConfig || {};
  }

  /**
   * Create a new session
   */
  async createSession(config?: Partial<SessionConfig>): Promise<Session> {
    const sessionId = this.generateSessionId();
    const sessionConfig: SessionConfig = {
      harnessConfig: {
        modelId: 'claude-3-5-sonnet',
        allowedTools: getAllowedToolNames(),
        ...this.defaultHarnessConfig,
        ...config?.harnessConfig,
      },
      sandboxType: config?.sandboxType || 'local',
      metadata: config?.metadata || {},
    };

    // Create sandbox
    const sandbox = createLocalSandbox();

    // Register code tools
    const codeTools = getCodeTools();
    for (const tool of codeTools) {
      sandbox.registerTool(tool);
    }

    // Create harness
    const harness = createHarness(sessionConfig.harnessConfig, sandbox);

    // Create session wrapper
    const session = new SessionImpl(sessionId, harness, sessionConfig);

    // Start harness
    await harness.start(sessionId);

    this.sessions.set(sessionId, session);
    this.emit('session:created', { sessionId, session });

    return session;
  }

  /**
   * Get all session IDs
   */
  getSessions(): string[] {
    return Array.from(this.sessions.keys());
  }

  /**
   * Get a session by ID
   */
  getSession(sessionId: string): SessionImpl | undefined {
    return this.sessions.get(sessionId);
  }

  /**
   * Destroy a session and cleanup resources
   */
  async destroySession(sessionId: string): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (!session) {
      return;
    }

    await session.destroy();
    this.sessions.delete(sessionId);
    this.emit('session:destroyed', { sessionId });
  }

  /**
   * Destroy all sessions
   */
  async destroyAllSessions(): Promise<void> {
    for (const sessionId of this.sessions.keys()) {
      await this.destroySession(sessionId);
    }
  }

  /**
   * Get session statistics
   */
  getStats(): {
    activeSessions: number;
    totalSessions: number;
  } {
    return {
      activeSessions: this.sessions.size,
      totalSessions: sessionManager.getStats().totalSessions,
    };
  }

  private generateSessionId(): string {
    return `sess_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  }
}

/**
 * Session Implementation - User-facing session interface
 */
class SessionImpl implements Session {
  constructor(
    public id: string,
    private harness: Harness,
    private config: SessionConfig
  ) {}

  /**
   * Send a message to the session
   */
  async sendMessage(message: string): Promise<ProcessMessageResult> {
    return await this.harness.processMessage(message);
  }

  /**
   * Get current session state
   */
  getState(): SessionState {
    const state = this.harness.getSessionState();
    if (!state) {
      throw new Error('Session state not found');
    }
    return state;
  }

  /**
   * Approve a pending tool call
   */
  async approve(toolCallId: string): Promise<ProcessMessageResult> {
    return await this.harness.approve(toolCallId);
  }

  /**
   * Reject a pending tool call
   */
  async reject(toolCallId: string): Promise<ProcessMessageResult> {
    return await this.harness.reject(toolCallId);
  }

  /**
   * Destroy the session
   */
  async destroy(): Promise<void> {
    await this.harness.stop();
  }

  /**
   * Get session info
   */
  getInfo(): {
    id: string;
    createdAt: Date;
    eventCount: number;
    config: SessionConfig;
  } {
    const state = this.getState();
    return {
      id: this.id,
      createdAt: state.createdAt,
      eventCount: state.events.length,
      config: this.config,
    };
  }
}

function getAllowedToolNames(): string[] {
  return [
    'read_file',
    'write_file',
    'list_directory',
    'execute_command',
    'search_files',
    'search_content',
  ];
}

/**
 * Create an agent instance
 */
export function createAgent(defaultConfig?: Partial<HarnessConfig>): AgentImpl {
  return new AgentImpl(defaultConfig);
}

export const agent = createAgent();
