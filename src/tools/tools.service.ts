import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { tool } from '@langchain/core/tools';
import type { StructuredToolInterface } from '@langchain/core/tools';
import { z } from 'zod';
import { DatabaseService } from '../database/database.service';

const asSchema = (schema: z.ZodTypeAny): any => schema;

@Injectable()
export class ToolsService {
  private readonly logger = new Logger(ToolsService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly config: ConfigService,
  ) {}

  async listTables(): Promise<string> {
    const { rows } = await this.db.query<{ table_name: string }>(
      `SELECT table_name
         FROM information_schema.tables
        WHERE table_schema = 'public'
        ORDER BY table_name`,
    );
    return rows.map((r) => r.table_name).join('\n');
  }

  getTools(): StructuredToolInterface[] {
    return [
      this.runQueryTool(),
      this.describeTablesTool(),
      this.writeReportTool(),
    ];
  }

  private runQueryTool(): StructuredToolInterface {
    return tool(
      async ({ query }: { query: string }): Promise<string> => {
        this.logger.debug(`run_sql_query: ${query}`);
        try {
          const result = await this.db.query(query);
          return JSON.stringify(result.rows);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          return `The following error occurred: ${message}`;
        }
      },
      {
        name: 'run_sql_query',
        description:
          'Run a PostgreSQL query and return the resulting rows as JSON. ' +
          'Only use column and table names you have confirmed with describe_tables.',
        schema: asSchema(
          z.object({
            query: z.string().describe('A valid PostgreSQL SELECT query.'),
          }),
        ),
      },
    ) as StructuredToolInterface;
  }

  private describeTablesTool(): StructuredToolInterface {
    return tool(
      async ({ tables }: { tables: string[] }): Promise<string> => {
        this.logger.debug(`describe_tables: ${tables.join(', ')}`);
        const { rows } = await this.db.query<{
          table_name: string;
          column_name: string;
          data_type: string;
          is_nullable: string;
        }>(
          `SELECT table_name, column_name, data_type, is_nullable
             FROM information_schema.columns
            WHERE table_schema = 'public'
              AND table_name = ANY($1::text[])
            ORDER BY table_name, ordinal_position`,
          [tables],
        );

        if (rows.length === 0) {
          return `No tables found matching: ${tables.join(', ')}`;
        }

        const byTable = new Map<string, string[]>();
        for (const row of rows) {
          const nullable = row.is_nullable === 'YES' ? '' : ' NOT NULL';
          const line = `  ${row.column_name} ${row.data_type}${nullable}`;
          const cols = byTable.get(row.table_name) ?? [];
          cols.push(line);
          byTable.set(row.table_name, cols);
        }

        return [...byTable.entries()]
          .map(([table, cols]) => `TABLE ${table} (\n${cols.join(',\n')}\n)`)
          .join('\n\n');
      },
      {
        name: 'describe_tables',
        description:
          'Given a list of table names, return their columns and data types. ' +
          'Always call this before writing a query so you use real column names.',
        schema: asSchema(
          z.object({
            tables: z
              .array(z.string())
              .describe('The names of the tables to describe.'),
          }),
        ),
      },
    ) as StructuredToolInterface;
  }

  private writeReportTool(): StructuredToolInterface {
    return tool(
      async ({
        filename,
        html,
      }: {
        filename: string;
        html: string;
      }): Promise<string> => {
        const reportsDir = this.config.get<string>('reportsDir', 'reports');
        await fs.mkdir(reportsDir, { recursive: true });

        const safeName = path.basename(filename);
        const target = path.join(reportsDir, safeName);
        await fs.writeFile(target, html, 'utf-8');

        this.logger.debug(`write_report -> ${target}`);
        return `Report written to ${target}`;
      },
      {
        name: 'write_report',
        description:
          'Write an HTML file to disk. Use this whenever the user asks for a report. ' +
          'Provide a filename ending in .html and the full HTML document.',
        schema: asSchema(
          z.object({
            filename: z
              .string()
              .describe('The output file name, e.g. "orders-report.html".'),
            html: z
              .string()
              .describe('A complete, self-contained HTML document.'),
          }),
        ),
      },
    ) as StructuredToolInterface;
  }
}
