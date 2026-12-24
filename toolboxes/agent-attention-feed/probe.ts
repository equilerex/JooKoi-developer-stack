// Checks whether waiting Copilot CLI and Antigravity CLI (agy) sessions are visible in
// the files those tools already write. Plan: _architecture/plans/2026-12-24-agent-attention-feed.md
//
//   node probe.ts              sessions touched in the last 2 hours
//   node probe.ts --hours=24
//
// Needs Node 22.18 or newer. No packages, no network calls.
// It changes nothing in the tools' folders. SQLite files are copied to a temp folder, read there,
// and the copies are deleted, because opening a live database can create files next to it.
// Output has event names, status codes, column names, counts and ages. It has no messages,
// commands, titles, paths, session ids or tool names other than the two that ask questions.

import { copyFileSync, createReadStream, existsSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { homedir, platform, tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

type Row = Record<string, unknown>;
type PendingRequest = { kind: string; at: number };

const QUESTION_TOOLS = new Set(['ask_user', 'ask_permission']);
const MAX_DATABASE_BYTES = 300 * 1024 * 1024;
const MAX_SESSIONS = 15;
const FINISHED_STEP_CODES = new Set([3, 4, 5, 6, 7, 12]);
const WAITING_STEP_CODE = 9;

const hoursArgument = process.argv.find((argument) => argument.startsWith('--hours='));
const hours = hoursArgument ? Number(hoursArgument.slice('--hours='.length)) : 2;
if (!Number.isFinite(hours) || hours <= 0) {
  console.error('--hours needs a positive number, for example --hours=24');
  process.exit(1);
}
const oldestAllowed = Date.now() - hours * 3_600_000;

const age = (at: number): string => {
  if (!Number.isFinite(at)) return 'unknown age';
  const seconds = Math.max(0, Math.round((Date.now() - at) / 1000));
  if (seconds < 120) return `${seconds}s ago`;
  if (seconds < 7200) return `${Math.round(seconds / 60)}m ago`;
  return `${Math.round(seconds / 3600)}h ago`;
};

/** Prints a value only if it looks like a code name, never free text. */
const codeName = (value: unknown): string => {
  if (typeof value === 'number' || value === null) return String(value);
  return typeof value === 'string' && /^[A-Za-z][A-Za-z_.]{0,60}$/.test(value) ? value : '(hidden)';
};

const errorCode = (error: unknown): string => {
  const code = (error as { code?: unknown })?.code;
  return typeof code === 'string' ? code : error instanceof Error ? error.name : 'unknown error';
};

const modifiedAt = (path: string): number => {
  try {
    return statSync(path).mtimeMs;
  } catch {
    return Number.NaN;
  }
};

/** Newest first, limited to the time window. */
function recent<T extends { at: number }>(entries: T[]): T[] {
  return entries
    .filter((entry) => entry.at >= oldestAllowed)
    .sort((first, second) => second.at - first.at)
    .slice(0, MAX_SESSIONS);
}

const countsText = (counts: Map<string, number>): string =>
  [...counts].map(([name, count]) => `${name} x${count}`).join(', ') || 'none';

const increment = (counts: Map<string, number>, name: string): void => {
  counts.set(name, (counts.get(name) ?? 0) + 1);
};

// ---------------------------------------------------------------- Copilot CLI

async function probeCopilotSession(eventsFile: string): Promise<string> {
  const pending = new Map<string, PendingRequest>();
  const interestingCounts = new Map<string, number>();
  const lastTypes: string[] = [];
  let unreadableLines = 0;
  let turnOpen = false;

  const lines = createInterface({ input: createReadStream(eventsFile, 'utf8'), crlfDelay: Infinity });
  for await (const line of lines) {
    if (!line.trim()) continue;
    let event: { type?: unknown; timestamp?: unknown; data?: Row };
    try {
      event = JSON.parse(line);
    } catch {
      unreadableLines += 1; // The last line can be half written.
      continue;
    }
    const type = codeName(event?.type);
    const data = event?.data ?? {};
    const at = Date.parse(String(event?.timestamp));
    lastTypes.push(type);
    if (lastTypes.length > 5) lastTypes.shift();
    if (/permission|user_input|elicitation|exit_plan/.test(type)) increment(interestingCounts, type);

    if (type === 'permission.requested') {
      pending.set(`permission:${data.requestId}`, { kind: 'APPROVAL', at });
    } else if (type === 'permission.completed') {
      pending.delete(`permission:${data.requestId}`);
    } else if (type === 'tool.execution_start') {
      const asksQuestion = QUESTION_TOOLS.has(String(data.toolName));
      if (asksQuestion) increment(interestingCounts, `tool ${data.toolName}`);
      pending.set(`tool:${data.toolCallId}`, { kind: asksQuestion ? 'QUESTION' : 'tool running', at });
    } else if (type === 'tool.execution_complete') {
      pending.delete(`tool:${data.toolCallId}`);
    } else if (type === 'assistant.turn_start') {
      turnOpen = true;
    } else if (type === 'assistant.turn_end') {
      turnOpen = false;
    } else if (type === 'session.shutdown') {
      pending.clear();
      turnOpen = false;
    }
  }

  const pendingText = [...pending.values()].map((request) => `${request.kind} (${age(request.at)})`).join(', ');
  return [
    `    looks like:     ${pendingText || (turnOpen ? 'working' : 'turn finished')}`,
    `    asking events:  ${countsText(interestingCounts)}`,
    `    last events:    ${lastTypes.join(' > ') || 'none'}`,
    ...(unreadableLines ? [`    unreadable lines: ${unreadableLines}`] : []),
  ].join('\n');
}

async function probeCopilot(): Promise<void> {
  console.log('\n== Copilot CLI');
  const sessionsFolder = join(process.env.COPILOT_HOME?.trim() || join(homedir(), '.copilot'), 'session-state');
  if (!existsSync(sessionsFolder)) return console.log('  session-state folder: not found');

  const sessions = readdirSync(sessionsFolder).map((name) => {
    const eventsFile = join(sessionsFolder, name, 'events.jsonl');
    return { eventsFile, at: modifiedAt(eventsFile) };
  });
  const recentSessions = recent(sessions);
  const withEvents = sessions.filter((session) => Number.isFinite(session.at)).length;
  console.log(`  session folders: ${sessions.length}, with events.jsonl: ${withEvents}, recent: ${recentSessions.length}`);

  for (const [index, session] of recentSessions.entries()) {
    console.log(`  session ${index + 1}, file changed ${age(session.at)}`);
    try {
      console.log(await probeCopilotSession(session.eventsFile));
    } catch (error) {
      console.log(`    could not read: ${errorCode(error)}`);
    }
  }
}

// ------------------------------------------------------ Antigravity CLI (agy)

/** Runs the reader on a temp copy, so the live database is never opened. */
async function withDatabaseCopy(path: string, read: (query: (sql: string) => Row[]) => void): Promise<void> {
  const { DatabaseSync } = await import('node:sqlite');
  if (statSync(path).size > MAX_DATABASE_BYTES) throw Object.assign(new Error(), { code: 'TOO_LARGE' });
  const folder = mkdtempSync(join(tmpdir(), 'attention-probe-'));
  try {
    const copy = join(folder, 'copy.db');
    copyFileSync(path, copy);
    if (existsSync(`${path}-wal`)) copyFileSync(`${path}-wal`, `${copy}-wal`);
    const database = new DatabaseSync(copy);
    try {
      read((sql) => database.prepare(sql).all() as Row[]);
    } finally {
      database.close();
    }
  } finally {
    rmSync(folder, { recursive: true, force: true, maxRetries: 3 });
  }
}

const columnsText = (query: (sql: string) => Row[], table: string): string =>
  query(`SELECT name FROM pragma_table_info('${table}')`).map((column) => codeName(column.name)).join(', ') || 'table missing';

async function probeAntigravity(): Promise<void> {
  console.log('\n== Antigravity CLI (agy)');
  const home = join(homedir(), '.gemini', 'antigravity-cli');
  if (!existsSync(home)) return console.log('  antigravity-cli folder: not found');

  const summariesFile = join(home, 'conversation_summaries.db');
  const conversationsFolder = join(home, 'conversations');
  console.log(`  conversation_summaries.db: ${existsSync(summariesFile) ? 'found' : 'missing'}`);
  console.log(`  presence folder: ${existsSync(join(home, 'presence')) ? 'found' : 'missing'}`);

  if (existsSync(summariesFile)) {
    try {
      await withDatabaseCopy(summariesFile, (query) => {
        console.log(`  summary columns: ${columnsText(query, 'conversation_summaries')}`);
        const statuses = query('SELECT status, COUNT(*) AS amount FROM conversation_summaries GROUP BY status');
        console.log(`  summary statuses: ${statuses.map((row) => `${codeName(row.status)} x${row.amount}`).join(', ') || 'none'}`);
      });
    } catch (error) {
      console.log(`  could not read summaries: ${errorCode(error)}`);
    }
  }

  if (!existsSync(conversationsFolder)) return console.log('  conversations folder: not found');
  const conversations = readdirSync(conversationsFolder)
    .filter((name) => name.endsWith('.db'))
    .map((name) => {
      const path = join(conversationsFolder, name);
      const walChangedAt = modifiedAt(`${path}-wal`);
      return { path, at: Math.max(modifiedAt(path), Number.isFinite(walChangedAt) ? walChangedAt : 0) };
    });
  const recentConversations = recent(conversations);
  console.log(`  conversations: ${conversations.length}, recent: ${recentConversations.length}`);

  for (const [index, conversation] of recentConversations.entries()) {
    console.log(`  conversation ${index + 1}, file changed ${age(conversation.at)}`);
    try {
      await withDatabaseCopy(conversation.path, (query) => {
        if (index === 0) console.log(`    step columns:   ${columnsText(query, 'steps')}`);
        const lastSteps = query('SELECT step_type, status FROM steps ORDER BY idx DESC LIMIT 5').reverse();
        const openSteps = query('SELECT step_type, status FROM steps').filter((step) => !FINISHED_STEP_CODES.has(Number(step.status)));
        const stepText = (step: Row): string => `type ${codeName(step.step_type)} status ${codeName(step.status)}`;
        const waiting = openSteps.some((step) => Number(step.status) === WAITING_STEP_CODE);
        console.log(`    looks like:     ${waiting ? 'WAITING' : openSteps.length ? 'working' : 'turn finished'}`);
        console.log(`    open steps:     ${openSteps.slice(-5).map(stepText).join(', ') || 'none'}`);
        console.log(`    last steps:     ${lastSteps.map(stepText).join(' > ') || 'none'}`);
      });
    } catch (error) {
      console.log(`    could not read: ${errorCode(error)}`);
    }
  }
}

console.log(`attention probe, node ${process.version}, ${platform()}, last ${hours} hours`);
await probeCopilot();
await probeAntigravity();
