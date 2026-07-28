import { randomUUID } from 'node:crypto';
import {
  Body,
  Controller,
  Delete,
  Param,
  Post,
  Query,
  Sse,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { AgentService } from './agent.service';
import { ChatDto } from './dto/chat.dto';

interface MessageEvent {
  data: string | object;
}

@Controller('agent')
export class AgentController {
  constructor(private readonly agentService: AgentService) {}

  @Post('chat')
  async chat(
    @Body() body: ChatDto,
  ): Promise<{ sessionId: string; output: string }> {
    const sessionId = body.sessionId ?? randomUUID();
    const output = await this.agentService.chat(sessionId, body.message);
    return { sessionId, output };
  }

  @Sse('stream')
  stream(
    @Query('message') message: string,
    @Query('sessionId') sessionId?: string,
  ): Observable<MessageEvent> {
    const id = sessionId ?? randomUUID();

    return new Observable<MessageEvent>((subscriber) => {
      subscriber.next({ data: { event: 'session', sessionId: id } });

      void (async () => {
        try {
          for await (const token of this.agentService.streamTokens(
            id,
            message,
          )) {
            subscriber.next({ data: { event: 'token', token } });
          }
          subscriber.next({ data: { event: 'done' } });
          subscriber.complete();
        } catch (err) {
          subscriber.error(err);
        }
      })();
    });
  }

  @Delete('sessions/:sessionId')
  clear(@Param('sessionId') sessionId: string): { cleared: boolean } {
    this.agentService.clearSession(sessionId);
    return { cleared: true };
  }
}
