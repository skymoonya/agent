# 快速开始指南

## 项目概述

本项目实现了一个基于 **Harness Engineering 最佳实践**的 TypeScript AI 代码 Agent。架构参考了 Anthropic 的 Managed Agents 设计，实现了 Brain-Hands 解耦、会话持久化、安全护栏等核心功能。

## 核心架构

```
┌─────────────────────────────────────┐
│              Agent                   │
│        (高层编排器)                   │
└─────────────────────────────────────┘
                  │
    ┌─────────────┴─────────────┐
    │                           │
┌───▼──────┐            ┌──────▼──────┐
│ Harness  │            │   Session   │
│  (大脑)   │            │   (记忆)     │
│ 控制循环  │            │  事件日志     │
└───┬──────┘            └─────────────┘
    │
    │ execute(name, input)
    │
┌───▼──────┐
│ Sandbox  │
│  (双手)   │
│ 工具执行   │
└──────────┘
```

## 安装步骤

```bash
# 进入项目目录
cd code-agent

# 编译项目
npm run build

# 运行测试
npm test
```

## 基础使用

### 1. 创建 Agent 并发送消息

```typescript
import { createAgent } from './src/index.js';

// 创建 Agent
const agent = createAgent({
  modelId: 'claude-3-5-sonnet',
  maxIterations: 5,
});

// 创建 Session
const session = await agent.createSession({
  metadata: {
    purpose: '代码辅助',
  },
});

// 发送消息
const result = await session.sendMessage('帮我读取 package.json 的内容');
console.log('响应:', result.response);

// 获取会话状态
const state = session.getState();
console.log('事件数:', state.events.length);

// 清理
await agent.destroySession(session.id);
```

### 2. 使用内置工具

```typescript
import { createAgent, getCodeTools } from './src/index.js';

const agent = createAgent();
const session = await agent.createSession();

// 注册代码工具
const sandbox = session as any; // 内部访问
const tools = getCodeTools();
tools.forEach(tool => sandbox.harness.sandbox.registerTool(tool));

// 现在可以使用文件读写、目录列表等工具
await session.sendMessage('列出当前目录的文件');
```

### 3. 多人多手机 (并行会话)

```typescript
import { createAgent } from './src/index.js';

const agent = createAgent();

// 创建多个并行会话
const session1 = await agent.createSession({
  metadata: { task: '前端开发' },
});

const session2 = await agent.createSession({
  metadata: { task: '后端开发' },
});

// 并行处理任务
const [result1, result2] = await Promise.all([
  session1.sendMessage('创建一个 React 组件'),
  session2.sendMessage('创建一个 API 端点'),
]);
```

### 4. Brain-Hands 解耦

```typescript
import { createLocalSandbox, createHarness, getCodeTools } from './src/index.js';

// 独立创建 Sandbox (双手)
const sandbox = createLocalSandbox();

// 注册工具
const tools = getCodeTools();
tools.forEach(tool => sandbox.registerTool(tool));

// 创建 Harness (大脑)
const harness = createHarness(
  {
    modelId: 'claude-3-5-sonnet',
    allowedTools: ['read_file', 'list_directory'],
  },
  sandbox
);

// 启动并处理消息
await harness.start('example-session');
const result = await harness.processMessage('列出当前目录');

// Harness 可以独立停止，Sandbox 可以重用
await harness.stop();
await sandbox.destroy();
```

## 安全护栏

```typescript
import { createSecureGuardrail } from './src/index.js';

const guardrail = createSecureGuardrail();

// 评估输入
const result = guardrail.evaluate('rm -rf /');

if (!result.passed) {
  console.log('违规:', result.violations);
  console.log('严重性:', result.severity);
}
```

### 默认阻止的危险操作

- `rm -rf /` - 危险删除
- `mkfs` - 格式化
- `dd if=` - 磁盘写入
- `curl | sh` - 远程脚本执行
- `wget | sh` - 远程脚本执行

## 会话管理

### 事件分页

```typescript
import { sessionManager } from './src/index.js';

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

## 扩展开发

### 自定义工具

```typescript
import { ToolDefinition } from './src/types.js';

const myTool: ToolDefinition = {
  name: 'my_custom_tool',
  description: '自定义工具描述',
  inputSchema: {
    param1: 'string',
    param2: 'number',
  },
  handler: async (input) => {
    const { param1, param2 } = input as any;
    // 工具实现
    return {
      success: true,
      data: { result: '成功' },
    };
  },
};

// 注册到 Sandbox
sandbox.registerTool(myTool);
```

### 自定义护栏

```typescript
import { GuardrailEngine } from './src/guardrails.js';

const engine = new GuardrailEngine({
  blockPatterns: ['危险模式'],
  maxCodeLength: 10000,
});

// 注册自定义检查
engine.registerCheck('自定义检查', (input) => {
  return {
    passed: !String(input).includes('禁止'),
    violations: [],
    severity: 'medium',
  };
});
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
└── README.md
```

## 下一步

1. **集成 LLM 提供商**: 在 `src/harness.ts` 的 `callModel` 方法中集成真实的 LLM API
2. **添加更多工具**: 根据需求扩展 `src/tools/` 目录
3. **配置审批流**: 设置 `approvalRequired: true` 启用工具调用审批
4. **持久化存储**: 实现 Session 的数据库存储
5. **部署**: 使用 `npm run build` 编译后部署到生产环境

## 参考资源

- [Anthropic - Building trustworthy AI agents](https://anthropic.com/research/trustworthy-agents)
- [Anthropic Engineering - Managed Agents](https://anthropic.com/engineering/managed-agents)
- [Harness Engineering 最佳实践](https://juejin.cn/post/7631425034262790198)
