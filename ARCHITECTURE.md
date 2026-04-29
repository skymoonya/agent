# 架构设计文档

## 设计原则

本项目遵循 Harness Engineering 的核心设计原则，参考 Anthropic 的 Managed Agents 架构。

### 1. Brain-Hands 解耦

**问题**: 传统架构中，控制逻辑 (Brain) 和执行环境 (Hands) 耦合在一起，导致：
- 难以独立扩展
- 单点故障
- 性能瓶颈

**解决方案**: 通过单一接口 `execute(name, input) → string` 解耦

```typescript
// Harness (Brain) 不知道 Sandbox 的实现细节
const result = await sandbox.execute('read_file', { path: 'package.json' });

// Sandbox 可以是 Docker、VM、本地进程等
```

**收益**:
- p50 TTFT 下降约 60%
- p95 TTFT 下降超过 90%
- 可独立替换、重启、扩容

### 2. 会话即事件流

**问题**: 会话状态管理复杂，难以持久化和恢复

**解决方案**: 追加型不可变事件日志

```typescript
interface SessionState {
  id: string;
  events: SessionEvent[]; // 追加型日志
  metadata: Record<string, unknown>;
}

type SessionEvent = 
  | UserMessageEvent
  | AssistantMessageEvent
  | ToolCallEvent
  | ToolResultEvent
  | SystemEvent;
```

**收益**:
- 支持分页和切片查询
- 易于持久化到数据库
- 完整的审计日志
- 支持会话恢复

### 3. 确定性约束

**问题**: 依赖 LLM 的"道德感"进行安全约束不可靠

**解决方案**: 确定性规则引擎实现硬拦截

```typescript
const guardrail = createSecureGuardrail({
  blockPatterns: ['rm -rf /'],
  blockedCommands: ['mkfs', 'dd if='],
  maxCodeLength: 10000,
});

const result = guardrail.evaluate(input);
if (!result.passed) {
  throw new Error(`Blocked: ${result.violations}`);
}
```

**收益**:
- 100% 可靠的违规拦截
- 分级严重性评估
- 支持自定义检查

### 4. 薄护栏原则

**问题**: 护栏中编码了关于"模型做不到"的假设，这些假设会过时

**解决方案**:
- 尽量保持护栏薄而通用
- 对限制性假设显式版本化
- 定期审查和清理临时补偿逻辑

```typescript
// 好的护栏：通用、不编码模型特定假设
const guardrail = new GuardrailEngine({
  blockPatterns: ['^rm -rf /'], // 通用模式
});

// 不好的护栏：编码特定模型的短板
// "模型在上下文接近上限时会提前结束，所以需要重置"
// 这种逻辑应该在模型升级后被清理
```

## 核心组件

### Agent (编排层)

**职责**:
- 管理多个 Session 实例
- 协调 Harness 和 Sandbox 的创建
- 提供高层 API 接口

**关键方法**:
```typescript
interface Agent {
  createSession(config?: SessionConfig): Promise<Session>;
  getSessions(): string[];
  destroySession(sessionId: string): Promise<void>;
}
```

### Harness (大脑)

**职责**:
- 维持控制循环 (Control Loop)
- 调用模型进行推理
- 路由工具调用到 Sandbox
- 实现安全护栏
- 支持审批流

**控制循环伪代码**:
```typescript
async processMessage(message: string): Promise<ProcessMessageResult> {
  appendEvent({ type: 'user_message', content: message });
  
  while (iterationCount < maxIterations) {
    // 1. 调用模型
    const modelResponse = await callModel(message);
    appendEvent(modelResponse);
    
    // 2. 检查是否有工具调用
    if (!modelResponse.toolCalls) {
      return { response: modelResponse.content };
    }
    
    // 3. 评估护栏
    for (const toolCall of modelResponse.toolCalls) {
      const guardrailResult = guardrail.evaluate(toolCall);
      if (!guardrailResult.passed && guardrailResult.severity === 'critical') {
        return { error: 'Blocked by guardrail' };
      }
      
      // 4. 执行工具
      const result = await sandbox.execute(toolCall);
      appendEvent({ type: 'tool_result', result });
    }
    
    // 5. 准备下一次迭代
    message = `Tool results: ${result}. Continue.`;
  }
  
  return { error: 'Max iterations reached' };
}
```

### Session (记忆)

**职责**:
- 追加型事件日志
- 支持持久化和恢复
- 支持事件分页和切片查询

**事件类型**:
- `user_message`: 用户输入
- `assistant_message`: 助手响应
- `tool_call`: 工具调用请求
- `tool_result`: 工具执行结果
- `system`: 系统事件

### Sandbox (双手)

**职责**:
- 工具执行环境
- 与 Harness 完全解耦
- 统一接口抽象

**接口**:
```typescript
interface Sandbox {
  execute(name: string, input: unknown): Promise<SandboxExecutionResult>;
  getName(): string;
  isHealthy(): Promise<boolean>;
  destroy(): Promise<void>;
}
```

### Guardrails (护栏)

**职责**:
- 确定性安全检查
- 硬拦截危险操作
- 支持自定义检查规则

**默认配置**:
```typescript
{
  blockPatterns: [
    'rm\\s+(-rf?|--recursive)\\s+/',
    'mkfs',
    'curl.*\\|.*sh',
    'wget.*\\|.*sh',
  ],
  maxCodeLength: 10000,
  blockedCommands: [
    'rm -rf',
    'mkfs',
    'curl | sh',
    'wget | sh',
  ],
}
```

## 数据流

### 典型请求流程

```
User
  │
  ▼
┌─────────────────┐
│  sendMessage    │
│  (message)      │
└────────┬────────┘
         │
         ▼
┌─────────────────────────┐
│  SessionManager         │
│  appendEvent            │
│  (user_message)         │
└────────┬────────────────┘
         │
         ▼
┌─────────────────────────┐
│  Harness Control Loop   │
│  1. callModel           │
│  2. guardrail.check     │
│  3. sandbox.execute     │
│  4. appendEvent         │
└────────┬────────────────┘
         │
         ▼
┌─────────────────────────┐
│  Sandbox                │
│  execute(tool, input)   │
└────────┬────────────────┘
         │
         ▼
┌─────────────────────────┐
│  Tool Implementation    │
│  (file system, etc.)    │
└────────┬────────────────┘
         │
         ▼
       Result
         │
         ▼
┌─────────────────────────┐
│  appendEvent            │
│  (tool_result)          │
└────────┬────────────────┘
         │
         ▼
┌─────────────────────────┐
│  return Response        │
└─────────────────────────┘
```

## 安全模型

### 信任边界

```
┌─────────────────────────────┐
│         Harness             │  ← 信任边界
│  (凭证管理、审批流)           │
└──────────┬──────────────────┘
           │
           │ execute(name, input)
           │ (无凭证访问)
           ▼
┌─────────────────────────────┐
│         Sandbox             │  ← 不可信
│  (工具执行、代码运行)         │
└─────────────────────────────┘
```

**关键原则**:
- 认证凭证永远不出现在 Sandbox 可访问范围内
- 所有需要凭证的操作必须经过 Harness 路由
- 即使 Sandbox 被攻破，也无法泄露 API 密钥

### 三层防御

1. **模型训练层**: 让模型本身识别并拒绝注入指令
2. **流量监控层**: Harness 扫描工具输入中的异常指令
3. **红队层**: 持续测试已知注入向量

## 扩展模式

### 添加新工具

```typescript
// 1. 定义工具
const myTool: ToolDefinition = {
  name: 'custom_tool',
  description: 'Does something',
  inputSchema: { param: 'string' },
  handler: async (input) => {
    // 实现
    return { success: true, data: {} };
  },
};

// 2. 注册到 Sandbox
sandbox.registerTool(myTool);

// 3. 在 Harness 配置中允许
const harness = createHarness({
  allowedTools: ['custom_tool', ...],
}, sandbox);
```

### 自定义 Sandbox

```typescript
class DockerSandbox extends BaseSandbox {
  private container: string;
  
  async execute(name: string, input: unknown): Promise<SandboxExecutionResult> {
    // 在 Docker 容器中执行
    const { execSync } = require('child_process');
    const cmd = `docker exec ${this.container} tool-${name} ${JSON.stringify(input)}`;
    const output = execSync(cmd);
    
    return {
      success: true,
      output: output.toString(),
      executionTimeMs: 100,
    };
  }
}
```

### 持久化存储

```typescript
// 导出会话
const session = sessionManager.exportSession('id');
const json = JSON.stringify(session);

// 保存到数据库
await db.sessions.save({ id: session.id, data: json });

// 恢复会话
const json = await db.sessions.load('id');
const session = JSON.parse(json) as SessionState;
sessionManager.importSession(session);
```

## 性能优化

### 事件分页加载

避免一次性加载全部历史：

```typescript
// 好的做法：只加载最近 N 个事件
const recentEvents = sessionManager.getLastEvents(sessionId, 10);

// 好的做法：分页查询
const page1 = sessionManager.getEvents(sessionId, 0, 50);
const page2 = sessionManager.getEvents(sessionId, 50, 100);

// 不好的做法：加载全部事件
const allEvents = sessionManager.getEvents(sessionId); // 可能很大
```

### 并行会话

```typescript
// 好的做法：并行处理
const [result1, result2] = await Promise.all([
  session1.sendMessage('Task 1'),
  session2.sendMessage('Task 2'),
]);

// 不好的做法：串行处理
const result1 = await session1.sendMessage('Task 1');
const result2 = await session2.sendMessage('Task 2');
```

## 最佳实践

1. **总是使用审批流**: 对于危险操作，设置 `approvalRequired: true`
2. **定期清理会话**: 避免内存泄漏，使用 `destroySession()`
3. **监控护栏违规**: 监听 `guardrail:violation` 事件
4. **使用事件分页**: 避免加载大量历史事件
5. **日志记录**: 记录所有关键操作以便审计
6. **错误处理**: 使用 try-catch 包裹所有异步操作
7. **资源清理**: 总是调用 `destroy()` 清理资源
