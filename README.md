# NestJS + LangChain.js SQL Agent

A **tool-calling AI agent** that answers questions about a PostgreSQL database and
writes HTML reports — built with **NestJS** and **LangChain.js**.

> [!NOTE]
> **This is not a RAG agent.** There's no vector database, embeddings, or
> document retrieval here. It's a **function/tool-calling agent** over a SQL
> database. See [Agents vs. RAG](#agents-vs-rag-know-the-difference) below —
> understanding the difference is one of the main learnings of this project.

---

## What it does

You ask a natural-language question. The agent decides which **tools** to call,
in what order, using the results to plan its next step:

```
You: "How many completed orders are there? Write the result to an HTML report."

Agent →  describe_tables(["orders"])        # inspect the real schema first
      →  run_sql_query("SELECT count(*) ...")# run a real query
      →  write_report("orders.html", "<...>")# save an HTML file
      →  "There are 8 completed orders. I saved the report to reports/orders.html."
```

The three tools are:

| Tool             | What it does                                                   |
| ---------------- | ------------------------------------------------------------- |
| `describe_tables`| Returns columns + types for the given tables                  |
| `run_sql_query`  | Executes a SQL query and returns rows as JSON                 |
| `write_report`   | Writes a full HTML document to `reports/`                     |

---

## Architecture

```
                HTTP / SSE
  client  ─────────────────▶  AgentController
                                    │
                                    ▼
                              AgentService  ──────────────┐
                          (LangChain agent loop)          │ callbacks
                                    │                      ▼
        ChatOpenAI  ◀──── prompt ───┤              LoggingCallbackHandler
        (tool calling)              │                (pretty-prints msgs)
                                    ▼
                              ToolsService
                       run_sql_query / describe_tables / write_report
                                    │
                                    ▼
                             DatabaseService  ──▶  PostgreSQL (Docker)
```

Every concern is its own NestJS module, wired together with dependency injection:

```
src/
├─ main.ts                     # HTTP bootstrap (+ validation, shutdown hooks)
├─ demo.ts                     # runs two sample prompts (no HTTP server)
├─ app.module.ts               # root module, loads config + feature modules
├─ health.controller.ts        # GET /health (checks DB connectivity)
├─ config/
│  └─ configuration.ts         # typed env config in one place
├─ database/
│  ├─ database.module.ts       # @Global so the pool is shared everywhere
│  └─ database.service.ts      # pg Pool wrapper w/ lifecycle hooks
├─ tools/
│  ├─ tools.module.ts
│  └─ tools.service.ts         # builds the LangChain tools (tool() + Zod)
└─ agent/
   ├─ agent.module.ts
   ├─ agent.controller.ts      # POST /agent/chat, SSE /agent/stream, DELETE session
   ├─ agent.service.ts         # createToolCallingAgent + AgentExecutor + memory
   ├─ logging-callback.handler.ts
   └─ dto/chat.dto.ts          # request validation
```

---

## Quick start

### Prerequisites

- Node.js 20+ and npm
- Docker Desktop (for PostgreSQL)
- An OpenAI API key

### 1. Configure

```bash
cp .env.example .env
# then edit .env and set OPENAI_API_KEY=sk-...
```

### 2. Start PostgreSQL (seeds itself on first run)

```bash
npm run db:up
```

The schema + seed data in `db/init/` are executed automatically the first time
the database volume is created.

### 3. Run the agent

Run the two-prompt demo:

```bash
npm run demo
```

…or start the HTTP API:

```bash
npm run start:dev
```

Then:

```bash
# Chat (memory is keyed by sessionId; omit it and the server generates one)
curl -X POST http://localhost:3000/agent/chat \
  -H "Content-Type: application/json" \
  -d '{"message":"How many orders are there? Write the result to an HTML report."}'

# Stream tokens over Server-Sent Events
curl -N "http://localhost:3000/agent/stream?message=List%20all%20users"

# Health check
curl http://localhost:3000/health
```

Generated reports land in `reports/`.

### Run the whole stack in Docker

```bash
# builds the app image and starts app + postgres together
OPENAI_API_KEY=sk-... npm run stack:up
```

---

## The main learnings

This project is deliberately small but touches the ideas that matter.

### Agents vs. RAG (know the difference)

Both "ground" an LLM in outside data, but differently:

- **RAG (Retrieval-Augmented Generation):** you *embed* documents into a vector
  store, retrieve the most similar chunks for a question, and stuff them into
  the prompt as context. Good for unstructured text (docs, PDFs, tickets).
- **Tool-calling agent (this project):** you give the model *functions* it can
  call. The model reasons about which function to call, calls it, reads the
  result, and loops until it can answer. Good for structured actions —
  querying a DB, hitting an API, writing a file.

Here the model never sees the whole database; it *acts* on it through tools.

### The agent loop

An agent is a loop, not a single call:

```
prompt → model → (tool call?) → run tool → feed result back → model → … → final answer
```

`AgentExecutor` runs that loop for you. Turn on the logging callback
(`LOG_LLM_MESSAGES=true`) to watch every message that gets sent to the model on
each turn — it makes the loop concrete.

### Tools as a typed contract (Zod)

A tool is a function + a **schema** + a **description**. The description is
effectively the API docs the model reads to decide when/how to call the tool, so
wording matters. The Zod schema is used twice: to generate the JSON schema the
model sees, and to validate arguments at runtime.

```ts
tool(
  async ({ query }) => runSql(query),
  {
    name: 'run_sql_query',
    description: 'Run a PostgreSQL query and return rows as JSON.',
    schema: z.object({ query: z.string() }),
  },
);
```

### Per-session memory

History lives **outside** the agent and is wired in with
`RunnableWithMessageHistory`, keyed by a `sessionId`. That's a good fit for a web
server handling many concurrent conversations. Swap the in-memory `Map` for
Redis/Postgres and you have durable, multi-instance memory.

### Let tools fail *softly*

`run_sql_query` returns the database error text instead of throwing. This lets
the agent *read* its mistake ("column X does not exist") and correct itself on
the next turn — a core reason agents feel robust.

### Streaming

`streamEvents({ version: 'v2' })` emits fine-grained events during a run. We
forward `on_chat_model_stream` chunks over SSE so a UI can render tokens live.

### NestJS patterns worth stealing

- **Dependency injection & modules** keep the LLM, tools, and DB decoupled and
  independently testable.
- **Typed config** via `@nestjs/config` — parse env once, inject everywhere.
- **Lifecycle hooks** (`OnModuleInit` / `OnModuleDestroy`) open and *drain* the
  DB pool cleanly.
- **DTOs + `ValidationPipe`** validate/sanitize input at the edge.

### Build tooling: SWC vs. tsc

LangChain has very large TypeScript types, and type-checking them with `tsc`
under Nest's default builder can exhaust Node's heap. This project uses the
**SWC** builder for fast, memory-safe transpilation (`npm run build`,
`npm run start:dev`) and keeps a separate **`npm run typecheck`** as the source
of truth for type safety. This "transpile fast, type-check separately" split is
a common, recommended setup.

---

## Configuration reference

All configuration is via environment variables (see `.env.example`):

| Variable             | Default        | Description                                   |
| -------------------- | -------------- | --------------------------------------------- |
| `OPENAI_API_KEY`     | —              | **Required.** Your OpenAI key.                |
| `OPENAI_MODEL`       | `gpt-4o-mini`  | Any chat model that supports tool calling.    |
| `OPENAI_TEMPERATURE` | `0`            | Keep at 0 so the agent doesn't invent SQL.    |
| `PORT`               | `3000`         | HTTP port.                                    |
| `LOG_LLM_MESSAGES`   | `true`         | Pretty-print each message sent to the model.  |
| `REPORTS_DIR`        | `reports`      | Where `write_report` saves HTML.              |
| `DATABASE_*`         | see `.env.example` | Postgres connection settings.             |

---

## API

| Method & path                     | Body / query                     | Description                            |
| --------------------------------- | -------------------------------- | -------------------------------------- |
| `POST /agent/chat`                | `{ message, sessionId? }`        | Ask the agent; returns `{ sessionId, output }`. |
| `GET  /agent/stream`              | `?message=...&sessionId=...`     | SSE stream of model tokens.            |
| `DELETE /agent/sessions/:id`      | —                                | Clear a conversation's memory.         |
| `GET  /health`                    | —                                | Liveness + DB connectivity.            |

---

## Scripts

| Script               | Purpose                                             |
| -------------------- | --------------------------------------------------- |
| `npm run start:dev`  | Start the API in watch mode (SWC).                  |
| `npm run demo`       | Run two sample prompts once, then exit.             |
| `npm run build`      | Compile to `dist/` with SWC.                        |
| `npm run typecheck`  | Full TypeScript type-check (no emit).               |
| `npm run db:up`      | Start only Postgres.                                |
| `npm run stack:up`   | Build + start app and Postgres together.            |
| `npm run stack:down` | Stop the stack.                                     |
| `npm run lint`       | ESLint + Prettier.                                  |

---

## Security notes

- **Never commit real secrets.** `.env` is git-ignored; only `.env.example` is
  committed. Rotate any key that is ever exposed.
- `run_sql_query` executes arbitrary SQL against the database. That's fine for a
  local learning project, but in production you'd run the agent against a
  **read-only** database role and/or allow-list statements.
- `write_report` writes only inside `REPORTS_DIR` and strips path components to
  prevent path traversal.

---

## License

MIT
