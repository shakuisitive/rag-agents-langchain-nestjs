import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChatOpenAI } from '@langchain/openai';
import {
  ChatPromptTemplate,
  MessagesPlaceholder,
} from '@langchain/core/prompts';
import { InMemoryChatMessageHistory } from '@langchain/core/chat_history';
import { RunnableWithMessageHistory } from '@langchain/core/runnables';
import type { BaseChatMessageHistory } from '@langchain/core/chat_history';
import { AgentExecutor, createToolCallingAgent } from 'langchain/agents';
import { ToolsService } from '../tools/tools.service';
import { LoggingCallbackHandler } from './logging-callback.handler';

@Injectable()
export class AgentService {
  private readonly logger = new Logger(AgentService.name);

  private readonly histories = new Map<string, InMemoryChatMessageHistory>();

  private agentWithHistory?: RunnableWithMessageHistory<
    Record<string, unknown>,
    unknown
  >;

  constructor(
    private readonly config: ConfigService,
    private readonly toolsService: ToolsService,
  ) {}

  async chat(sessionId: string, message: string): Promise<string> {
    const agent = await this.getAgent();
    const result = (await agent.invoke(
      { input: message },
      { configurable: { sessionId } },
    )) as { output: string };
    return result.output;
  }

  async *streamTokens(
    sessionId: string,
    message: string,
  ): AsyncGenerator<string> {
    const agent = await this.getAgent();
    const stream = agent.streamEvents(
      { input: message },
      { version: 'v2', configurable: { sessionId } },
    );

    for await (const event of stream) {
      if (event.event === 'on_chat_model_stream') {
        const chunk = event.data?.chunk;
        const text =
          typeof chunk?.content === 'string' ? chunk.content : undefined;
        if (text) {
          yield text;
        }
      }
    }
  }

  clearSession(sessionId: string): void {
    this.histories.delete(sessionId);
  }

  private getHistory(sessionId: string): BaseChatMessageHistory {
    let history = this.histories.get(sessionId);
    if (!history) {
      history = new InMemoryChatMessageHistory();
      this.histories.set(sessionId, history);
    }
    return history;
  }

  private async getAgent(): Promise<
    RunnableWithMessageHistory<Record<string, unknown>, unknown>
  > {
    if (this.agentWithHistory) {
      return this.agentWithHistory;
    }

    const openai = this.config.getOrThrow<{
      apiKey: string;
      model: string;
      temperature: number;
    }>('openai');

    if (!openai.apiKey) {
      throw new Error(
        'OPENAI_API_KEY is not set. Copy .env.example to .env and add your key.',
      );
    }

    const llm = new ChatOpenAI({
      apiKey: openai.apiKey,
      model: openai.model,
      temperature: openai.temperature,
    });

    const tables = await this.toolsService.listTables();
    const tools = this.toolsService.getTools();

    const prompt = ChatPromptTemplate.fromMessages([
      [
        'system',
        [
          'You are an AI that has access to a PostgreSQL database.',
          `The database has the following tables:\n${tables}`,
          'Do not make any assumptions about what columns exist.',
          "Instead, use the 'describe_tables' tool to inspect a table's schema",
          'before you query it. When asked for a report, build a complete HTML',
          "document and save it with the 'write_report' tool.",
        ].join('\n'),
      ],
      new MessagesPlaceholder('chat_history'),
      ['human', '{input}'],
      new MessagesPlaceholder('agent_scratchpad'),
    ]);

    const agent = createToolCallingAgent({ llm, tools, prompt });

    const executor = new AgentExecutor({
      agent,
      tools,
      callbacks: this.config.get<boolean>('logLlmMessages', true)
        ? [new LoggingCallbackHandler()]
        : undefined,
    });

    this.agentWithHistory = new RunnableWithMessageHistory({
      runnable: executor,
      getMessageHistory: (sessionId: string) => this.getHistory(sessionId),
      inputMessagesKey: 'input',
      historyMessagesKey: 'chat_history',
      outputMessagesKey: 'output',
    });

    return this.agentWithHistory;
  }
}
