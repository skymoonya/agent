/**
 * Advanced example demonstrating Brain-Hands decoupling and multiple sessions
 */

import { createAgent, createLocalSandbox, createHarness, getCodeTools } from './index.js';

async function advancedExample() {
  console.log('=== Advanced Multi-Session Example ===\n');

  // Create agent with custom configuration
  const agent = createAgent({
    modelId: 'claude-3-5-sonnet',
    maxIterations: 10,
    timeoutMs: 60000,
  });

  // Create multiple sessions for parallel tasks
  const session1 = await agent.createSession({
    metadata: { task: 'Frontend development' },
  });

  const session2 = await agent.createSession({
    metadata: { task: 'Backend development' },
  });

  console.log(`Created ${agent.getSessions().length} sessions\n`);

  // Simulate parallel conversations
  const [result1, result2] = await Promise.all([
    session1.sendMessage('Help me create a React component'),
    session2.sendMessage('Help me create an API endpoint'),
  ]);

  console.log('Session 1:', result1.response);
  console.log('Session 2:', result2.response);

  // Get session statistics
  const stats = agent.getStats();
  console.log('\nAgent stats:', stats);

  // Get event history from session 1
  const state1 = session1.getState();
  console.log('\nSession 1 events:', state1.events.map(e => e.type));

  // Cleanup all sessions
  await agent.destroyAllSessions();
  console.log('\nAll sessions cleaned up');
}

async function brainHandsDecouplingExample() {
  console.log('\n=== Brain-Hands Decoupling Example ===\n');

  // Create sandbox (Hands) independently
  const sandbox = createLocalSandbox(process.cwd());

  // Register tools
  const codeTools = getCodeTools();
  for (const tool of codeTools) {
    sandbox.registerTool(tool);
  }

  console.log('Available tools:', sandbox.getAvailableTools());

  // Create harness (Brain) with the sandbox
  const harness = createHarness(
    {
      modelId: 'claude-3-5-sonnet',
      allowedTools: ['read_file', 'list_directory'],
    },
    sandbox
  );

  // Start harness with a session
  await harness.start('example-session');

  // Process a message
  const result = await harness.processMessage('List the current directory');
  console.log('Result:', result);

  // Stop harness (Brain can be stopped without affecting Hands)
  await harness.stop();

  // Sandbox can be reused or destroyed independently
  console.log('Sandbox healthy:', await sandbox.isHealthy());
  await sandbox.destroy();
}

async function sessionPersistenceExample() {
  console.log('\n=== Session Persistence Example ===\n');

  const agent = createAgent();

  // Create session
  const session = await agent.createSession();

  // Send messages
  await session.sendMessage('Task 1: Read file A');
  await session.sendMessage('Task 2: Read file B');

  // Get session events
  const state = session.getState();
  console.log('Total events:', state.events.length);

  // Get last 5 events (pagination)
  const recentEvents = state.events.slice(-5);
  console.log('Recent events:', recentEvents.map(e => e.type));

  // Export session for persistence
  const exported = sessionManager.exportSession(session.id);
  console.log('\nExported session:', exported?.id);

  // Cleanup
  await agent.destroySession(session.id);
}

// Run examples
async function runAllExamples() {
  try {
    await advancedExample();
    await brainHandsDecouplingExample();
    await sessionPersistenceExample();
  } catch (error) {
    console.error('Error running examples:', error);
  }
}

runAllExamples().catch(console.error);
