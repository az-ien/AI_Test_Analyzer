import { mkdirSync, unlinkSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Analysis } from '../../../shared/analysis.js';
import type {
  FrequentFailure,
  HistoryOverview,
  PreviousIssue,
  RecurringCategory,
  RunChange,
  RunComparison,
  RunSummary,
} from '../../../shared/history.js';
import type { Report, Status } from '../../../shared/report.js';
import { InputError } from '../security.js';

interface RunRow {
  id: number;
  name: string;
  started_at: string | null;
  created_at: string;
  duration: number;
  total: number;
  passed: number;
  failed: number;
  skipped: number;
  flaky: number;
  report_json: string;
}

function dbPath() {
  return process.env.ANALYZER_DB?.trim() || resolve('data/analyzer.sqlite');
}

function open() {
  const path = dbPath();
  if (path !== ':memory:') {
    mkdirSync(dirname(path), { recursive: true });
    if (process.env.ANALYZER_RESET === '1') {
      for (const file of [path, `${path}-wal`, `${path}-shm`]) {
        if (existsSync(file)) unlinkSync(file);
      }
    }
  }
  const db = new DatabaseSync(path);
  db.exec(`
    CREATE TABLE IF NOT EXISTS runs (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      started_at TEXT,
      created_at TEXT NOT NULL,
      duration INTEGER NOT NULL,
      total INTEGER NOT NULL,
      passed INTEGER NOT NULL,
      failed INTEGER NOT NULL,
      skipped INTEGER NOT NULL,
      flaky INTEGER NOT NULL,
      report_json TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS analyses (
      run_id INTEGER NOT NULL,
      test_id INTEGER NOT NULL,
      payload TEXT NOT NULL,
      PRIMARY KEY (run_id, test_id)
    );
  `);
  return db;
}

const db = open();

function counts(report: Report) {
  const result = { total: report.tests.length, passed: 0, failed: 0, skipped: 0, flaky: 0 };
  for (const test of report.tests) result[test.status]++;
  return result;
}

function summary(row: RunRow): RunSummary {
  return {
    id: row.id,
    name: row.name,
    startedAt: row.started_at ?? undefined,
    createdAt: row.created_at,
    duration: row.duration,
    total: row.total,
    passed: row.passed,
    failed: row.failed,
    skipped: row.skipped,
    flaky: row.flaky,
    passRate: row.total ? Math.round((row.passed / row.total) * 1000) / 10 : 0,
  };
}

function requireRun(id: number): RunRow {
  const row = db.prepare('SELECT * FROM runs WHERE id = ?').get(id) as unknown as RunRow | undefined;
  if (!row) throw new InputError('That saved run was not found.', 404);
  return row;
}

export function saveRun(report: Report): number {
  const tally = counts(report);
  const result = db
    .prepare(
      `INSERT INTO runs (name, started_at, created_at, duration, total, passed, failed, skipped, flaky, report_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      report.name,
      report.startedAt ?? null,
      new Date().toISOString(),
      Math.round(report.duration),
      tally.total,
      tally.passed,
      tally.failed,
      tally.skipped,
      tally.flaky,
      JSON.stringify(report),
    );
  return Number(result.lastInsertRowid);
}

export function listRuns(): RunSummary[] {
  return (db.prepare('SELECT * FROM runs ORDER BY id DESC').all() as unknown as RunRow[]).map(summary);
}

export function getRun(id: number): { summary: RunSummary; report: Report; analyses: Record<number, Analysis> } {
  const row = requireRun(id);
  const analyses: Record<number, Analysis> = {};
  for (const item of db.prepare('SELECT test_id, payload FROM analyses WHERE run_id = ?').all(id) as unknown as {
    test_id: number;
    payload: string;
  }[]) {
    analyses[item.test_id] = JSON.parse(item.payload) as Analysis;
  }
  return { summary: summary(row), report: JSON.parse(row.report_json) as Report, analyses };
}

export function saveAnalysis(runId: number, analysis: Analysis) {
  requireRun(runId);
  db.prepare(
    `INSERT INTO analyses (run_id, test_id, payload) VALUES (?, ?, ?)
     ON CONFLICT(run_id, test_id) DO UPDATE SET payload = excluded.payload`,
  ).run(runId, analysis.testId, JSON.stringify(analysis));
}

export function historyOverview(): HistoryOverview {
  const runs = listRuns();
  const failures = new Map<string, FrequentFailure>();
  const categories = new Map<string, RecurringCategory>();
  const previousIssues: PreviousIssue[] = [];
  for (const run of runs) {
    const stored = getRun(run.id);
    for (const test of stored.report.tests) {
      if (test.status !== 'failed' && test.status !== 'flaky') continue;
      const key = `${test.title}\0${test.file}\0${test.project}`;
      const current = failures.get(key) ?? {
        title: test.title,
        file: test.file,
        project: test.project,
        count: 0,
      };
      current.count++;
      failures.set(key, current);
    }
    for (const analysis of Object.values(stored.analyses)) {
      const current = categories.get(analysis.category) ?? { category: analysis.category, count: 0 };
      current.count++;
      categories.set(analysis.category, current);
      const test = stored.report.tests.find((item) => item.id === analysis.testId);
      previousIssues.push({
        runId: run.id,
        testId: analysis.testId,
        title: test?.title ?? `Test ${analysis.testId}`,
        category: analysis.category,
        rootCause: analysis.rootCause,
        createdAt: run.createdAt,
      });
    }
  }
  return {
    runs,
    frequentFailures: [...failures.values()].sort((a, b) => b.count - a.count).slice(0, 8),
    recurringCategories: [...categories.values()].sort((a, b) => b.count - a.count),
    previousIssues: previousIssues.slice(0, 12),
  };
}

function keyOf(test: { title: string; file: string; project: string }) {
  return `${test.title}\0${test.file}\0${test.project}`;
}

export function compareRuns(leftId: number, rightId: number): RunComparison {
  const left = getRun(leftId);
  const right = getRun(rightId);
  const leftTests = new Map(left.report.tests.map((test) => [keyOf(test), test]));
  const rightTests = new Map(right.report.tests.map((test) => [keyOf(test), test]));
  const changes: RunChange[] = [];
  for (const key of new Set([...leftTests.keys(), ...rightTests.keys()])) {
    const before = leftTests.get(key);
    const after = rightTests.get(key);
    const sample = after ?? before!;
    if (before?.status !== after?.status) {
      changes.push({
        title: sample.title,
        file: sample.file,
        project: sample.project,
        left: before?.status as Status | undefined,
        right: after?.status as Status | undefined,
      });
    }
  }
  return {
    left: left.summary,
    right: right.summary,
    passRateDelta: Math.round((right.summary.passRate - left.summary.passRate) * 10) / 10,
    changes,
  };
}
