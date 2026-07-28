import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { AgentService } from './agent/agent.service';

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });
  const agent = app.get(AgentService);
  const sessionId = randomUUID();

  const prompts = [
    'How many orders are there? Write the result to an HTML report.',
    'Repeat the exact same process for users.',
  ];

  for (const prompt of prompts) {
    Logger.log(`\n>>> ${prompt}`, 'Demo');
    const output = await agent.chat(sessionId, prompt);
    Logger.log(`\n<<< ${output}`, 'Demo');
  }

  await app.close();
}

void main();
