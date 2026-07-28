export interface AppConfig {
  port: number;
  openai: {
    apiKey: string;
    model: string;
    temperature: number;
  };
  database: {
    host: string;
    port: number;
    user: string;
    password: string;
    name: string;
  };
  reportsDir: string;
  logLlmMessages: boolean;
}

export default (): AppConfig => ({
  port: parseInt(process.env.PORT ?? '3000', 10),
  openai: {
    apiKey: process.env.OPENAI_API_KEY ?? '',
    model: process.env.OPENAI_MODEL ?? 'gpt-4o-mini',
    temperature: parseFloat(process.env.OPENAI_TEMPERATURE ?? '0'),
  },
  database: {
    host: process.env.DATABASE_HOST ?? 'localhost',
    port: parseInt(process.env.DATABASE_PORT ?? '5432', 10),
    user: process.env.DATABASE_USER ?? 'agent',
    password: process.env.DATABASE_PASSWORD ?? 'agent',
    name: process.env.DATABASE_NAME ?? 'agentdb',
  },
  reportsDir: process.env.REPORTS_DIR ?? 'reports',
  logLlmMessages: (process.env.LOG_LLM_MESSAGES ?? 'true') === 'true',
});
