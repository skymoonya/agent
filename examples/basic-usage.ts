/**
 * Example usage of the Harness Code Agent
 * Demonstrates the core architecture and usage patterns
 */

import { createAgent, createLocalSandbox, createHarness, getCodeTools } from './index.js';

async function main() {
  console.log('=== Harness Code Agent Demo ===\n');

  // Create an agent
  const agent = createAgent({
    modelId: 'claude-3-5-sonnet',
    maxIterations: 5,
    approvalRequired: false,
    planMode: false,
  });

  // Create a new session
  const session = await agent.createSession({
    metadata: {
      purpose: 'Code assistance',
      projectId: 'example-project',
    },
  });

  console.log(`Session created: ${session.id}\n`);

  // Send a message
  const result = await session.sendMessage('Hello! Can you help me read the contents of package.json?');

  console.log('Response:', result.response);

  // Get session state
  const state = session.getState();
  console.log('\nSession events:', state.events.length);

  // Cleanup
  await agent.destroySession(session.id);
  console.log('\nSession destroyed');
}

main().catch(console.error);
