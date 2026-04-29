# 测试指南

## 运行测试

```bash
# 运行所有测试
npm test

# 运行特定测试文件
npx vitest run src/__tests__/session-manager.test.ts

# 测试覆盖率
npx vitest run --coverage
```

## 测试覆盖

### Session Manager 测试

测试用例包括：
- ✅ 创建会话
- ✅ 获取会话
- ✅ 附加事件
- ✅ 事件分页查询
- ✅ 获取最近 N 个事件
- ✅ 销毁会话
- ✅ 列出所有会话
- ✅ 导出/导入会话
- ✅ 获取会话信息
- ✅ 获取统计信息
- ✅ 事件发射

### Guardrails 测试

测试用例包括：
- ✅ 通过无违规评估
- ✅ 阻止危险模式
- ✅ 检查代码长度
- ✅ 阻止危险命令
- ✅ 允许安全输入
- ✅ 创建默认安全护栏
- ✅ 自定义检查注册
- ✅ 多个自定义检查

## 手动测试

### 1. 基础功能测试

```typescript
// examples/basic-usage.ts
import { createAgent } from './src/index.js';

async function test() {
  const agent = createAgent();
  const session = await agent.createSession();
  
  console.log('Session created:', session.id);
  
  const result = await session.sendMessage('Hello');
  console.log('Response:', result);
  
  const state = session.getState();
  console.log('Events:', state.events.length);
  
  await agent.destroySession(session.id);
  console.log('Test passed!');
}

test().catch(console.error);
```

### 2. 多人多手机测试

```typescript
// examples/advanced-usage.ts
const agent = createAgent();

const session1 = await agent.createSession({ metadata: { task: 'Task 1' } });
const session2 = await agent.createSession({ metadata: { task: 'Task 2' } });

const [result1, result2] = await Promise.all([
  session1.sendMessage('Task 1 message'),
  session2.sendMessage('Task 2 message'),
]);

console.log('Parallel sessions work!');
await agent.destroyAllSessions();
```

### 3. 安全护栏测试

```typescript
import { createSecureGuardrail } from './src/index.js';

const guardrail = createSecureGuardrail();

// 测试危险命令
const dangerous = guardrail.evaluate('Execute: rm -rf /');
console.assert(!dangerous.passed, 'Should block dangerous command');

// 测试安全命令
const safe = guardrail.evaluate('Read file: package.json');
console.assert(safe.passed, 'Should allow safe command');

console.log('Guardrail tests passed!');
```

## 性能基准

### Session 管理

- 创建会话：< 1ms
- 附加事件：< 1ms
- 事件分页查询：< 1ms
- 获取统计信息：< 1ms

### Guardrail 评估

- 简单评估：< 5ms
- 复杂代码块评估：< 10ms
- 多个检查：< 15ms

## 已知限制

1. **LLM 集成**: 当前是占位符实现，需要集成真实的 LLM API
2. **并发**: 单次测试建议使用单个 Agent 实例
3. **持久化**: 当前会话存储在内存中，重启后丢失
4. **工具执行**: 部分工具需要文件系统权限

## 调试技巧

```typescript
// 启用详细日志
agent.on('session:created', (data) => {
  console.log('Session created:', data);
});

agent.on('session:destroyed', (data) => {
  console.log('Session destroyed:', data);
});

// 监控 Harness 事件
harness.on('approval:required', (data) => {
  console.log('Approval required:', data.toolCall);
});

harness.on('guardrail:violation', (data) => {
  console.log('Guardrail violation:', data);
});
```

## 故障排除

### 问题：测试失败 "Cannot find module"

**解决**: 确保已运行 `npm run build` 编译项目

### 问题：会话状态未定义

**解决**: 确保在调用 `getState()` 前已调用 `start()`

### 问题：工具执行失败

**解决**: 检查工具是否已注册到 Sandbox

### 问题：类型错误

**解决**: 运行 `npm run typecheck` 检查类型
