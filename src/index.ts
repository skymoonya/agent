/**
 * Harness Code Agent - Main entry point
 * A TypeScript implementation following Harness Engineering best practices
 */

export * from './types.js';
export * from './session-manager.js';
export * from './sandbox.js';
export * from './guardrails.js';
export { Harness, createHarness } from './harness.js';
export * from './agent.js';
export { getCodeTools } from './tools/code-tools.js';

// Re-export convenience functions
export { createAgent, agent } from './agent.js';
export { createLocalSandbox } from './sandbox.js';
export { createSecureGuardrail } from './guardrails.js';
export { sessionManager } from './session-manager.js';
