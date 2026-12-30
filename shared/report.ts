export const limits = {
  report: 10 * 1024 * 1024,
  artifact: 16 * 1024 * 1024,
  request: 48 * 1024 * 1024,
  files: 30,
  tests: 5000,
};
export const statuses = ['passed', 'failed', 'flaky', 'skipped'] as const;
export type Status = (typeof statuses)[number];

export interface Attempt {
  status: string;
  duration: number;
  retry: number;
  error?: string;
  stack?: string;
  log?: string;
  references: string[];
}

export interface TestResult {
  id: number;
  title: string;
  file: string;
  project: string;
  browser?: string;
  status: Status;
  duration: number;
  attempts: Attempt[];
}

export interface Artifact {
  name: string;
  kind: 'image' | 'log' | 'trace';
  size: number;
  preview?: string;
  testId?: number;
}

export interface Report {
  name: string;
  startedAt?: string;
  duration: number;
  tests: TestResult[];
  artifacts: Artifact[];
  warnings: string[];
}
