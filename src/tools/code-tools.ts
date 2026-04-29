/**
 * Built-in Code Tools - Standard tools for code manipulation
 */

import { ToolDefinition } from '../types.js';
import * as fs from 'fs/promises';
import * as path from 'path';

/**
 * Read a file
 */
export const readFileTool: ToolDefinition = {
  name: 'read_file',
  description: 'Read contents of a file',
  inputSchema: {
    path: 'string',
    limit: 'number',
    offset: 'number',
  },
  handler: async (input: unknown) => {
    const { path: filePath, limit = 200, offset = 0 } = input as {
      path: string;
      limit?: number;
      offset?: number;
    };

    try {
      const content = await fs.readFile(filePath, 'utf-8');
      const lines = content.split('\n');
      const selectedLines = lines.slice(offset, offset + limit);

      return {
        success: true,
        data: selectedLines.join('\n'),
        metadata: {
          totalLines: lines.length,
          returnedLines: selectedLines.length,
          offset,
          limit,
        },
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to read file',
      };
    }
  },
};

/**
 * Write to a file
 */
export const writeFileTool: ToolDefinition = {
  name: 'write_file',
  description: 'Write content to a file',
  inputSchema: {
    path: 'string',
    content: 'string',
    append: 'boolean',
  },
  handler: async (input: unknown) => {
    const { path: filePath, content, append = false } = input as {
      path: string;
      content: string;
      append?: boolean;
    };

    try {
      const dir = path.dirname(filePath);
      await fs.mkdir(dir, { recursive: true });

      if (append) {
        await fs.appendFile(filePath, content, 'utf-8');
      } else {
        await fs.writeFile(filePath, content, 'utf-8');
      }

      return {
        success: true,
        data: `Successfully ${append ? 'appended to' : 'wrote'} file: ${filePath}`,
        metadata: {
          path: filePath,
          contentLength: content.length,
        },
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to write file',
      };
    }
  },
};

/**
 * List directory contents
 */
export const listDirectoryTool: ToolDefinition = {
  name: 'list_directory',
  description: 'List contents of a directory',
  inputSchema: {
    path: 'string',
    recursive: 'boolean',
  },
  handler: async (input: unknown) => {
    const { path: dirPath } = input as {
      path: string;
      recursive?: boolean;
    };

    try {
      const entries = await fs.readdir(dirPath, { withFileTypes: true });
      const result = entries.map((entry) => ({
        name: entry.name,
        type: entry.isFile() ? 'file' : entry.isDirectory() ? 'directory' : 'other',
      }));

      return {
        success: true,
        data: result,
        metadata: {
          path: dirPath,
          count: result.length,
        },
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to list directory',
      };
    }
  },
};

/**
 * Execute a shell command (with safety restrictions)
 */
export const executeCommandTool: ToolDefinition = {
  name: 'execute_command',
  description: 'Execute a shell command with safety checks',
  inputSchema: {
    command: 'string',
    cwd: 'string',
    timeout: 'number',
  },
  handler: async (input: unknown) => {
    const { command, cwd, timeout } = input as {
      command: string;
      cwd?: string;
      timeout?: number;
    };

    void cwd; // Mark as used
    void timeout; // Mark as used

    // Safety checks - block dangerous commands
    const blockedPatterns = [
      /^rm\s+-rf?\s+\//,
      /^mkfs/,
      /^dd\s+if=/,
      /^curl.*\|.*sh/,
      /^wget.*\|.*sh/,
    ];

    for (const pattern of blockedPatterns) {
      if (pattern.test(command)) {
        return {
          success: false,
          error: `Command blocked by security guardrail: ${command}`,
        };
      }
    }

    try {
      const { exec } = await import('child_process');
      const { promisify } = await import('util');
      const execAsync = promisify(exec);

      const { stdout, stderr } = await execAsync(command, {
        cwd,
        timeout,
        maxBuffer: 10 * 1024 * 1024, // 10MB
      });

      return {
        success: !stderr,
        data: stdout,
        error: stderr || undefined,
        metadata: {
          command,
          cwd,
        },
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Command execution failed',
      };
    }
  },
};

/**
 * Search for files matching a pattern
 */
export const searchFilesTool: ToolDefinition = {
  name: 'search_files',
  description: 'Search for files matching a glob pattern',
  inputSchema: {
    pattern: 'string',
    cwd: 'string',
  },
  handler: async (input: unknown) => {
    const { pattern, cwd = process.cwd() } = input as {
      pattern: string;
      cwd?: string;
    };

    try {
      const glob = (await import('glob')).glob;
      const files = await glob(pattern, { cwd });

      return {
        success: true,
        data: files,
        metadata: {
          pattern,
          cwd,
          count: files.length,
        },
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Search failed',
      };
    }
  },
};

/**
 * Search text content in files
 */
export const searchContentTool: ToolDefinition = {
  name: 'search_content',
  description: 'Search for text content in files using regex',
  inputSchema: {
    pattern: 'string',
    path: 'string',
    include: 'string',
  },
  handler: async (input: unknown) => {
    const { pattern, path: searchPath = '.', include = '**/*' } = input as {
      pattern: string;
      path?: string;
      include?: string;
    };

    try {
      const { exec } = await import('child_process');
      const { promisify } = await import('util');
      const execAsync = promisify(exec);

      const { stdout } = await execAsync(`grep -r "${pattern}" --include="${include}" "${searchPath}"`, {
        maxBuffer: 10 * 1024 * 1024,
      });

      const results = stdout
        .split('\n')
        .filter(Boolean)
        .map((line) => {
          const [filePath, ...content] = line.split(':');
          return {
            file: filePath,
            content: content.join(':'),
          };
        });

      return {
        success: true,
        data: results,
        metadata: {
          pattern,
          path: searchPath,
          include,
          count: results.length,
        },
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Content search failed',
      };
    }
  },
};

/**
 * Get all built-in code tools
 */
export function getCodeTools(): ToolDefinition[] {
  return [
    readFileTool,
    writeFileTool,
    listDirectoryTool,
    executeCommandTool,
    searchFilesTool,
    searchContentTool,
  ];
}
