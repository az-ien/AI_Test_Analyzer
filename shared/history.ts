import type { Category } from './analysis.js';
import type { Status } from './report.js';

export interface RunSummary {
  id: number;
  name: string;
  startedAt?: string;
  createdAt: string;
  duration: number;
  total: number;
  passed: number;
  failed: number;
  skipped: number;
  flaky: number;
  passRate: number;
}

export interface FrequentFailure {
  title: string;
  file: string;
  project: string;
  count: number;
}

export interface RecurringCategory {
  category: Category;
  count: number;
}

export interface PreviousIssue {
  runId: number;
  testId: number;
  title: string;
  category: Category;
  rootCause: string;
  createdAt: string;
}

export interface HistoryOverview {
  runs: RunSummary[];
  frequentFailures: FrequentFailure[];
  recurringCategories: RecurringCategory[];
  previousIssues: PreviousIssue[];
}

export interface RunChange {
  title: string;
  file: string;
  project: string;
  left?: Status;
  right?: Status;
}

export interface RunComparison {
  left: RunSummary;
  right: RunSummary;
  passRateDelta: number;
  changes: RunChange[];
}
