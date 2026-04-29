/**
 * Session Manager - Manages persistent session state
 * Implements the "Session" layer from Anthropic's Managed Agents architecture
 */

import { SessionState, SessionEvent } from './types.js';
import { EventEmitter } from 'events';

export class SessionManager extends EventEmitter {
  private sessions: Map<string, SessionState> = new Map();

  /**
   * Create a new session
   */
  createSession(sessionId: string, metadata: Record<string, unknown> = {}): SessionState {
    const now = new Date();
    const session: SessionState = {
      id: sessionId,
      createdAt: now,
      updatedAt: now,
      events: [],
      metadata,
    };

    this.sessions.set(sessionId, session);
    this.emit('session:created', session);

    return session;
  }

  /**
   * Get session by ID
   */
  getSession(sessionId: string): SessionState | undefined {
    return this.sessions.get(sessionId);
  }

  /**
   * Wake a session from persistence
   */
  wakeSession(sessionId: string): SessionState | undefined {
    const session = this.sessions.get(sessionId);
    if (session) {
      this.emit('session:woken', session);
    }
    return session;
  }

  /**
   * Append an event to the session (immutable append-only log)
   */
  appendEvent(sessionId: string, event: Omit<SessionEvent, 'id' | 'timestamp'>): SessionEvent {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error(`Session ${sessionId} not found`);
    }

    const fullEvent: SessionEvent = {
      ...event,
      id: this.generateEventId(),
      timestamp: new Date(),
    } as SessionEvent;

    session.events.push(fullEvent);
    session.updatedAt = new Date();

    this.emit('event:appended', { sessionId, event: fullEvent });

    return fullEvent;
  }

  /**
   * Get events from a session with pagination support
   * Supports position slicing to avoid loading full context
   */
  getEvents(
    sessionId: string,
    start?: number,
    end?: number
  ): SessionEvent[] {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error(`Session ${sessionId} not found`);
    }

    if (start === undefined && end === undefined) {
      return [...session.events];
    }

    const startIndex = start ?? 0;
    const endIndex = end ?? session.events.length;

    return session.events.slice(startIndex, endIndex);
  }

  /**
   * Get last N events (useful for context window management)
   */
  getLastEvents(sessionId: string, count: number): SessionEvent[] {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error(`Session ${sessionId} not found`);
    }

    return session.events.slice(-count);
  }

  /**
   * Get session metadata
   */
  getSessionInfo(sessionId: string): { id: string; createdAt: Date; updatedAt: Date; eventCount: number } | undefined {
    const session = this.sessions.get(sessionId);
    if (!session) {
      return undefined;
    }

    return {
      id: session.id,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
      eventCount: session.events.length,
    };
  }

  /**
   * List all active sessions
   */
  listSessions(): string[] {
    return Array.from(this.sessions.keys());
  }

  /**
   * Destroy a session
   */
  destroySession(sessionId: string): boolean {
    const session = this.sessions.get(sessionId);
    if (!session) {
      return false;
    }

    this.sessions.delete(sessionId);
    this.emit('session:destroyed', session);

    return true;
  }

  /**
   * Export session for persistence
   */
  exportSession(sessionId: string): SessionState | undefined {
    return this.sessions.get(sessionId);
  }

  /**
   * Import session from persistence
   */
  importSession(session: SessionState): void {
    this.sessions.set(session.id, session);
    this.emit('session:imported', session);
  }

  /**
   * Clear all sessions
   */
  clear(): void {
    this.sessions.clear();
    this.emit('sessions:cleared');
  }

  private generateEventId(): string {
    return `evt_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  }

  /**
   * Get session statistics
   */
  getStats(): {
    totalSessions: number;
    totalEvents: number;
    averageEventsPerSession: number;
  } {
    const totalSessions = this.sessions.size;
    const totalEvents = Array.from(this.sessions.values()).reduce(
      (sum, session) => sum + session.events.length,
      0
    );

    return {
      totalSessions,
      totalEvents,
      averageEventsPerSession: totalSessions > 0 ? totalEvents / totalSessions : 0,
    };
  }
}

export const sessionManager = new SessionManager();
