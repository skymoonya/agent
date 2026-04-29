# Harness Code Agent

基于 Harness Engineering 最佳实践的 TypeScript AI 代码 Agent 实现。

## 架构设计

本项目遵循 Anthropic 提出的 **Managed Agents 架构**，实现了 Brain-Hands 解耦的设计模式：

```
┌─────────────────────────────────────────────────┐
│                    Agent                         │
│              (High-level Orchestration)         │
└─────────────────────────────────────────────────┘
                          │
         ┌────────────────┴────────────────┐
         │                                 │
┌────────▼────────┐              ┌────────▼────────┐
│    Harness      │              │     Session     │
│      (Brain)    │              │     (Memory)    │
│  Control Loop   │              │  Persistent Log │
└────────┬────────┘              └─────────────────┘
         │
         │ execute(name, input) → string
         │
┌────────▼────────┐
│    Sandbox      │
│     (Hands)     │
│ Tool Execution  │
└─────────────────┘
```

### 核心组件

#### 1. Agent (编排层)
- 管理多个 Session 实例
- 提供高层 API 接口
- 协调 Harness 和 Sandbox 的创建

#### 2. Harness (大脑)
- 维持控制循环 (Control Loop)
- 调用模型进行推理
- 路由工具调用到 Sandbox
- 实现安全护栏 (Guardrails)
- 支持审批流 (Approval Flow)

#### 3. Session (记忆)
- 追加型事件日志 (Append-only Event Log)
- 支持持久化和恢复
- 支持事件分页和切片查询
- 维护会话状态元数据

#### 4. Sandbox (双手)
- 工具执行环境
- 与 Harness 完全解耦
- 支持独立替换、重启、扩容
- 提供统一的 execute 接口

#### 5. Guardrails (护栏)
- 确定性安全检查
- 硬拦截危险操作
- 支持自定义检查规则
- 分级严重性评估

## 安装

```bash
# 安装依赖
npm install

# 构建项目
npm run build

# 开发模式
npm run dev

# 运行测试
npm test

# 类型检查
npm run typecheck

# 运行示例
npm start
```

## 快速开始

### 基础用法

```typescript
import { createAgent } from './src/index.js';

// 创建 Agent
const agent = createAgent({
  modelId: 'claude-3-5-sonnet',
  maxIterations: 5,
  approvalRequired: false,
});

// 创建 Session
const session = await agent.createSession({
  metadata: {
    purpose: 'Code assistance',
  },
});

// 发送消息
const result = await session.sendMessage(
  'Help me read the contents of package.json'
);

console.log('Response:', result.response);

// 获取会话状态
const state = session.getState();
console.log('Events:', state.events);

// 清理
await agent.destroySession(session.id);
```

### 高级用法：多人多手机

```typescript
import { createAgent, createLocalSandbox, createHarness } from './src/index.js';

// 创建多个并行的 Session
const agent = createAgent();

const session1 = await agent.createSession({
  metadata: { task: 'Frontend development' },
});

const session2 = await agent.createSession({
  metadata: { task: 'Backend development' },
});

// 并行处理任务
const [result1, result2] = await Promise.all([
  session1.sendMessage('Create a React component'),
  session2.sendMessage('Create an API endpoint'),
]);
```

### Brain-Hands 解耦示例

```typescript
import { createLocalSandbox, createHarness, getCodeTools } from './src/index.js';

// 独立创建 Sandbox (Hands)
const sandbox = createLocalSandbox(process.cwd());

// 注册工具
const codeTools = getCodeTools();
for (const tool of codeTools) {
  sandbox.registerTool(tool);
}

// 创建 Harness (Brain) 并关联 Sandbox
const harness = createHarness(
  {
    modelId: 'claude-3-5-sonnet',
    allowedTools: ['read_file', 'list_directory'],
  },
  sandbox
);

// 启动 Harness
await harness.start('example-session');

// 处理消息
const result = await harness.processMessage('List the current directory');

// Harness 可以独立停止，不影响 Sandbox
await harness.stop();

// Sandbox 可以重用或独立销毁
await sandbox.destroy();
```

## 内置工具

### 代码操作工具

| 工具名 | 描述 |
|--------|------|
| `read_file` | 读取文件内容 (支持分页) |
| `write_file` | 写入文件 (支持追加模式) |
| `list_directory` | 列出目录内容 |
| `execute_command` | 执行 shell 命令 (带安全检查) |
| `search_files` | 搜索匹配的文件 |
| `search_content` | 搜索文件内容 (支持正则) |

### 添加工具

```typescript
import { ToolDefinition } from './src/types.js';

const myTool: ToolDefinition = {
  name: 'my_custom_tool',
  description: 'Custom tool description',
  inputSchema: {
    param1: 'string',
    param2: 'number',
  },
  handler: async (input) => {
    // Tool implementation
    return {
      success: true,
      data: { result: 'success' },
    };
  },
};

// 注册到 Sandbox
sandbox.registerTool(myTool);
```

## 安全护栏 (Guardrails)

### 默认安全配置

```typescript
import { createSecureGuardrail } from './src/index.js';

const guardrail = createSecureGuardrail();

// 评估输入
const result = guardrail.evaluate('rm -rf /');

if (!result.passed) {
  console.log('Violations:', result.violations);
  console.log('Severity:', result.severity);
}
```

### 被阻止的危险操作

- `rm -rf /` - 危险删除命令
- `mkfs` - 格式化命令
- `dd if=` - 磁盘写入
- `curl | sh` - 管道执行远程脚本
- `wget | sh` - 管道执行远程脚本
- `chmod 777` - 危险权限修改

### 自定义护栏

```typescript
const customGuardrail = new GuardrailEngine({
  blockPatterns: ['dangerous-pattern'],
  maxCodeLength: 10000,
  blockedCommands: ['dangerous-command'],
});

// 注册自定义检查
customGuardrail.registerCheck('custom', (input) => {
  return {
    passed: !String(input).includes('forbidden'),
    violations: [],
    severity: 'medium',
  };
});
```

## 会话管理

### 事件类型

- `user_message` - 用户消息
- `assistant_message` - 助手消息
- `tool_call` - 工具调用
- `tool_result` - 工具结果
- `system` - 系统事件

### 事件分页

```typescript
// 获取所有事件
const allEvents = sessionManager.getEvents('session-id');

// 获取前 10 个事件
const first10 = sessionManager.getEvents('session-id', 0, 10);

// 获取最后 5 个事件
const last5 = sessionManager.getLastEvents('session-id', 5);
```

### 会话持久化

```typescript
// 导出会话
const exported = sessionManager.exportSession('session-id');

// 导入会话
sessionManager.importSession(exported);

// 唤醒会话
const session = sessionManager.wakeSession('session-id');
```

## 审批流

```typescript
import { createAgent } from './src/index.js';

// 创建需要审批的 Agent
const agent = createAgent({
  approvalRequired: true,
});

const session = await agent.createSession();

// 监听审批请求
session.harness.on('approval:required', ({ toolCall, pendingApproval }) => {
  console.log('Tool call requires approval:', toolCall);

  // 用户审批
  if (userApproves) {
    session.approve(toolCall.id);
  } else {
    session.reject(toolCall.id);
  }
});

await session.sendMessage('Execute a potentially dangerous command');
```

## 测试

```bash
# 运行所有测试
npm test

# 运行特定测试文件
npx vitest src/__tests__/session-manager.test.ts

# 测试覆盖率
npx vitest --coverage
```

## 项目结构

```
code-agent/
├── src/
│   ├── index.ts              # 主入口
│   ├── types.ts              # 类型定义
│   ├── agent.ts              # Agent 编排层
│   ├── harness.ts            # Harness 控制循环
│   ├── session-manager.ts    # Session 管理
│   ├── sandbox.ts            # Sandbox 执行环境
│   ├── guardrails.ts         # 安全护栏
│   └── tools/
│       └── code-tools.ts     # 内置代码工具
├── src/__tests__/
│   ├── session-manager.test.ts
│   └── guardrails.test.ts
├── examples/
│   ├── basic-usage.ts        # 基础示例
│   └── advanced-usage.ts     # 高级示例
├── package.json
├── tsconfig.json
└── README.md
```

## 架构原则

### 1. Brain-Hands 解耦
- Harness (Brain) 和 Sandbox (Hands) 通过单一接口通信
- Sandbox 可以独立替换、重启、扩容
- 性能提升：p95 TTFT 下降 90%+

### 2. 会话即事件流
- 追加型不可变事件日志
- 支持持久化和恢复
- 支持事件切片和分页

### 3. 确定性约束
- 放弃 LLM"道德感"软约束
- 通过确定性规则引擎实现硬管控
- 违规直接拦截

### 4. 薄护栏原则
- 避免编码关于"模型做不到"的假设
- 对模型能力的限制性假设显式版本化
- 随模型迭代定期审查护栏逻辑

## 扩展开发

### 自定义 Sandbox

```typescript
import { BaseSandbox, SandboxExecutionResult } from './src/sandbox.js';

class MyCustomSandbox extends BaseSandbox {
  getName(): string {
    return 'my-custom-sandbox';
  }

  async execute(name: string, input: unknown): Promise<SandboxExecutionResult> {
    // Custom execution logic
    return {
      success: true,
      output: 'result',
      executionTimeMs: 100,
    };
  }

  async destroy(): Promise<void> {
    // Cleanup
  }
}
```

### 自定义 Harness 逻辑

```typescript
import { Harness } from './src/harness.js';

class MyCustomHarness extends Harness {
  protected async callModel(message: string): Promise<{
    content: string;
    thought?: string;
    toolCalls?: ToolCallRequest[];
  }> {
    // Custom model integration
    // Integrate with your preferred LLM provider
  }
}
```

## 许可证

MIT

## 参考

- [Anthropic - Building trustworthy AI agents](https://anthropic.com/research/trustworthy-agents)
- [Anthropic Engineering - Managed Agents](https://anthropic.com/engineering/managed-agents)
- [Harness Engineering 最佳实践](https://juejin.cn/post/7631425034262790198)
