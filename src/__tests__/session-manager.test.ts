/**
 * Session Manager Tests
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { SessionManager } from '../session-manager.js';

describe('SessionManager', () => {
  let manager: SessionManager;

  beforeEach(() => {
    manager = new SessionManager();
  });

  it('should create a session', () => {
    const session = manager.createSession('test-id');

    expect(session.id).toBe('test-id');
    expect(session.events).toHaveLength(0);
    expect(session.createdAt).toBeDefined();
    expect(session.updatedAt).toBeDefined();
  });

  it('should get a session by ID', () => {
    manager.createSession('test-id');
    const session = manager.getSession('test-id');

    expect(session).toBeDefined();
    expect(session?.id).toBe('test-id');
  });

  it('should return undefined for non-existent session', () => {
    const session = manager.getSession('non-existent');
    expect(session).toBeUndefined();
  });

  it('should append events to session', () => {
    manager.createSession('test-id');

    const event = manager.appendEvent('test-id', {
      type: 'user_message',
      content: 'Hello',
    });

    expect(event.id).toBeDefined();
    expect(event.timestamp).toBeDefined();
    expect(event.type).toBe('user_message');

    const session = manager.getSession('test-id');
    expect(session?.events).toHaveLength(1);
  });

  it('should get events with pagination', () => {
    manager.createSession('test-id');

    // Add 10 events
    for (let i = 0; i < 10; i++) {
      manager.appendEvent('test-id', {
        type: 'user_message',
        content: `Message ${i}`,
      });
    }

    const allEvents = manager.getEvents('test-id');
    expect(allEvents).toHaveLength(10);

    const slicedEvents = manager.getEvents('test-id', 0, 5);
    expect(slicedEvents).toHaveLength(5);

    const lastThree = manager.getEvents('test-id', 7, 10);
    expect(lastThree).toHaveLength(3);
  });

  it('should get last N events', () => {
    manager.createSession('test-id');

    for (let i = 0; i < 10; i++) {
      manager.appendEvent('test-id', {
        type: 'user_message',
        content: `Message ${i}`,
      });
    }

    const last3 = manager.getLastEvents('test-id', 3);
    expect(last3).toHaveLength(3);
    expect(last3[2].type).toBe('user_message');
  });

  it('should destroy a session', () => {
    manager.createSession('test-id');
    const destroyed = manager.destroySession('test-id');

    expect(destroyed).toBe(true);
    expect(manager.getSession('test-id')).toBeUndefined();
  });

  it('should list all sessions', () => {
    manager.createSession('session-1');
    manager.createSession('session-2');
    manager.createSession('session-3');

    const sessions = manager.listSessions();
    expect(sessions).toHaveLength(3);
    expect(sessions).toContain('session-1');
    expect(sessions).toContain('session-2');
    expect(sessions).toContain('session-3');
  });

  it('should export and import session', () => {
    manager.createSession('test-id');
    manager.appendEvent('test-id', {
      type: 'user_message',
      content: 'Hello',
    });

    const exported = manager.exportSession('test-id');
    expect(exported).toBeDefined();
    expect(exported?.events).toHaveLength(1);

    manager.destroySession('test-id');
    manager.importSession(exported!);

    const reimported = manager.getSession('test-id');
    expect(reimported).toBeDefined();
    expect(reimported?.events).toHaveLength(1);
  });

  it('should get session info', () => {
    manager.createSession('test-id');

    for (let i = 0; i < 5; i++) {
      manager.appendEvent('test-id', {
        type: 'user_message',
        content: `Message ${i}`,
      });
    }

    const info = manager.getSessionInfo('test-id');
    expect(info).toBeDefined();
    expect(info?.id).toBe('test-id');
    expect(info?.eventCount).toBe(5);
  });

  it('should get statistics', () => {
    manager.createSession('session-1');
    manager.createSession('session-2');

    manager.appendEvent('session-1', { type: 'user_message', content: 'test' });
    manager.appendEvent('session-1', { type: 'user_message', content: 'test' });
    manager.appendEvent('session-2', { type: 'user_message', content: 'test' });

    const stats = manager.getStats();
    expect(stats.totalSessions).toBe(2);
    expect(stats.totalEvents).toBe(3);
    expect(stats.averageEventsPerSession).toBe(1.5);
  });

  it('should emit events', () => {
    const events: string[] = [];

    manager.on('session:created', (session) => {
      events.push(`created:${session.id}`);
    });

    manager.on('event:appended', ({ sessionId }) => {
      events.push(`appended:${sessionId}`);
    });

    manager.createSession('test-id');
    manager.appendEvent('test-id', { type: 'user_message', content: 'test' });

    expect(events).toContain('created:test-id');
    expect(events).toContain('appended:test-id');
  });
});
