import { BaseCallbackHandler } from '@langchain/core/callbacks/base';
import { AIMessage, BaseMessage } from '@langchain/core/messages';

const COLORS = {
  reset: '\x1b[0m',
  yellow: '\x1b[33m',
  green: '\x1b[32m',
  cyan: '\x1b[36m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  gray: '\x1b[90m',
} as const;

export class LoggingCallbackHandler extends BaseCallbackHandler {
  name = 'LoggingCallbackHandler';

  handleChatModelStart(_llm: unknown, messages: BaseMessage[][]): void {
    console.log('\n\n========= Sending Messages =========\n');

    for (const message of messages[0]) {
      const type = message.getType();

      if (type === 'system') {
        this.box(String(message.content), 'system', COLORS.yellow);
      } else if (type === 'human') {
        this.box(String(message.content), 'human', COLORS.green);
      } else if (type === 'ai') {
        const toolCalls = (message as AIMessage).tool_calls ?? [];
        if (toolCalls.length > 0) {
          const summary = toolCalls
            .map((c) => `${c.name}(${JSON.stringify(c.args)})`)
            .join('\n');
          this.box(`Calling tools:\n${summary}`, 'ai (tool call)', COLORS.cyan);
        } else {
          this.box(String(message.content), 'ai', COLORS.blue);
        }
      } else if (type === 'tool') {
        this.box(String(message.content), 'tool result', COLORS.magenta);
      } else {
        this.box(String(message.content), type, COLORS.gray);
      }
    }
  }

  private box(content: string, title: string, color: string): void {
    const lines = content.split('\n');
    const width = Math.min(
      100,
      Math.max(title.length + 4, ...lines.map((l) => l.length)),
    );
    const top = `┌─ ${title} ${'─'.repeat(Math.max(0, width - title.length - 2))}┐`;
    const bottom = `└${'─'.repeat(width + 2)}┘`;
    console.log(color + top);
    for (const line of lines) {
      console.log(`│ ${line.padEnd(width)} │`);
    }
    console.log(bottom + COLORS.reset);
  }
}
