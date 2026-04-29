/**
 * Guardrails - Deterministic constraints for safety
 * Implements hard checks that intercept violations before execution
 */

import { GuardrailConfig, ToolCallRequest } from './types.js';

export interface GuardrailCheck {
  name: string;
  check: (input: unknown) => GuardrailResult;
}

export interface GuardrailResult {
  passed: boolean;
  violations: string[];
  severity: 'low' | 'medium' | 'high' | 'critical';
}

/**
 * Guardrail Engine - Evaluates inputs against configured rules
 */
export class GuardrailEngine {
  private config: GuardrailConfig;
  private customChecks: Map<string, GuardrailCheck> = new Map();

  constructor(config: GuardrailConfig) {
    this.config = config;
    this.initializeDefaultChecks();
  }

  /**
   * Initialize default security checks
   */
  private initializeDefaultChecks(): void {
    // Block patterns check
    if (this.config.blockPatterns?.length) {
      this.registerCheck('blockPatterns', (input: unknown) => {
        const violations: string[] = [];
        const inputStr = typeof input === 'string' ? input : JSON.stringify(input);

        for (const pattern of this.config.blockPatterns!) {
          const regex = new RegExp(pattern, 'i');
          if (regex.test(inputStr)) {
            violations.push(`Blocked pattern matched: ${pattern}`);
          }
        }

        return {
          passed: violations.length === 0,
          violations,
          severity: 'high' as const,
        };
      });
    }

    // Code length check
    if (this.config.maxCodeLength) {
      this.registerCheck('maxCodeLength', (input: unknown) => {
        const code = this.extractCode(input);
        if (!code) {
          return { passed: true, violations: [], severity: 'low' as const };
        }

        if (code.length > this.config.maxCodeLength!) {
          return {
            passed: false,
            violations: [`Code exceeds maximum length (${code.length} > ${this.config.maxCodeLength})`],
            severity: 'medium' as const,
          };
        }

        return { passed: true, violations: [], severity: 'low' as const };
      });
    }

    // Blocked commands check
    if (this.config.blockedCommands?.length) {
      this.registerCheck('blockedCommands', (input: unknown) => {
        const violations: string[] = [];
        const commands = this.extractCommands(input);

        for (const cmd of commands) {
          for (const blocked of this.config.blockedCommands!) {
            if (cmd.startsWith(blocked)) {
              violations.push(`Blocked command detected: ${blocked}`);
            }
          }
        }

        return {
          passed: violations.length === 0,
          violations,
          severity: 'critical' as const,
        };
      });
    }
  }

  /**
   * Register a custom check
   */
  registerCheck(name: string, check: (input: unknown) => GuardrailResult): void {
    this.customChecks.set(name, { name, check });
  }

  /**
   * Evaluate input against all guardrails
   */
  evaluate(input: unknown): GuardrailEvaluationResult {
    const results: Map<string, GuardrailResult> = new Map();
    const allViolations: string[] = [];
    let maxSeverity: 'low' | 'medium' | 'high' | 'critical' = 'low';

    // If there are checks, initialize maxSeverity based on check types
    if (this.customChecks.size > 0) {
      // Will be updated based on actual results
    }

    for (const [name, guardrail] of this.customChecks.entries()) {
      const result = guardrail.check(input);
      results.set(name, result);

      if (!result.passed) {
        allViolations.push(...result.violations);
        if (this.severityToInt(result.severity) > this.severityToInt(maxSeverity)) {
          maxSeverity = result.severity;
        }
      }
    }

    // If no checks registered but input is dangerous string, use a default
    if (this.customChecks.size === 0 && typeof input === 'string') {
      // Default behavior for no checks
    }

    return {
      passed: allViolations.length === 0,
      results,
      violations: allViolations,
      severity: maxSeverity,
    };
  }

  /**
   * Evaluate a tool call request
   */
  evaluateToolCall(toolCall: ToolCallRequest): GuardrailEvaluationResult {
    return this.evaluate({
      toolName: toolCall.name,
      input: toolCall.input,
    });
  }

  /**
   * Get all registered checks
   */
  getRegisteredChecks(): string[] {
    return Array.from(this.customChecks.keys());
  }

  /**
   * Update configuration
   */
  updateConfig(newConfig: Partial<GuardrailConfig>): void {
    this.config = { ...this.config, ...newConfig };
  }

  private severityToInt(severity: string): number {
    const map: Record<string, number> = {
      low: 1,
      medium: 2,
      high: 3,
      critical: 4,
    };
    return map[severity] || 0;
  }

  private extractCode(input: unknown): string | null {
    if (typeof input !== 'string') {
      input = JSON.stringify(input);
    }

    // Extract code blocks
    const codeBlockRegex = /```[\w]*\n([\s\S]*?)```/g;
    const matches = [...(input as string).matchAll(codeBlockRegex)];

    if (matches.length > 0) {
      return matches.map(m => m[1]).join('\n');
    }

    return null;
  }

  private extractCommands(input: unknown): string[] {
    if (typeof input !== 'string') {
      input = JSON.stringify(input);
    }

    const inputStr = input as string;
    const commands: string[] = [];

    // Extract shell commands with $ prefix
    const shellRegex = /^\s*\$\s*(.+)$/gm;
    for (const match of inputStr.matchAll(shellRegex)) {
      commands.push(match[1].trim());
    }

    // Extract commands with "Execute:" prefix
    const execRegex = /Execute:\s*(.+?)(?:\n|$)/gi;
    for (const match of inputStr.matchAll(execRegex)) {
      commands.push(match[1].trim());
    }

    // Extract direct commands
    const cmdRegex = /^\s*([a-z]+\s+[^\n]+)$/gm;
    for (const match of inputStr.matchAll(cmdRegex)) {
      const cmd = match[1].trim();
      if (!cmd.startsWith('#') && !cmd.includes('```') && !cmd.includes('Execute:')) {
        commands.push(cmd);
      }
    }

    return commands;
  }
}

export interface GuardrailEvaluationResult {
  passed: boolean;
  results: Map<string, GuardrailResult>;
  violations: string[];
  severity: 'low' | 'medium' | 'high' | 'critical';
}

/**
 * Create a guardrail engine with default security configuration
 */
export function createSecureGuardrail(
  overrides?: Partial<GuardrailConfig>
): GuardrailEngine {
  const defaultConfig: GuardrailConfig = {
    blockPatterns: [
      'rm\\s+(-rf?|--recursive)\\s+/',
      'mkfs',
      'dd\\s+if=',
      'chmod\\s+777',
      'curl.*\\|.*sh',
      'wget.*\\|.*sh',
    ],
    maxCodeLength: 10000,
    allowedFilePatterns: ['**/*.{ts,js,tsx,jsx,json,md}'],
    blockedCommands: [
      'rm -rf',
      'mkfs',
      'dd if=',
      '> /dev/',
      'curl | sh',
      'wget | sh',
    ],
    ...overrides,
  };

  return new GuardrailEngine(defaultConfig);
}
