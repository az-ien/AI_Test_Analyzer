import type { Artifact, TestResult } from '../../../shared/report.js';
import { redact } from '../security.js';
import { classify, failedAttempts, type Classification } from './classify.js';

export interface EvidencePack {
  testId: number;
  title: string;
  file: string;
  project: string;
  browser?: string;
  status: TestResult['status'];
  duration: number;
  classification: Classification;
  attempts: {
    retry: number;
    status: string;
    duration: number;
    error?: string;
    stack?: string;
    log?: string;
  }[];
  artifacts: { name: string; kind: Artifact['kind']; preview?: string }[];
  omitted: string[];
}

const omitted = [
  'Screenshot pixels are not sent to the analysis model.',
  'Trace archives are not opened or sent.',
  'Application and test source code are not sent.',
];

export function collectEvidence(test: TestResult, artifacts: Artifact[]): EvidencePack {
  const related = artifacts.filter((artifact) => artifact.testId === test.id);
  return {
    testId: test.id,
    title: redact(test.title, 300),
    file: redact(test.file, 300),
    project: redact(test.project, 100),
    browser: test.browser ? redact(test.browser, 80) : undefined,
    status: test.status,
    duration: test.duration,
    classification: classify(test),
    attempts: failedAttempts(test).map((attempt) => ({
      retry: attempt.retry,
      status: attempt.status,
      duration: attempt.duration,
      error: attempt.error ? redact(attempt.error, 2048) : undefined,
      stack: attempt.stack ? redact(attempt.stack, 4096) : undefined,
      log: attempt.log ? redact(attempt.log, 2048) : undefined,
    })),
    artifacts: related.map((artifact) => ({
      name: redact(artifact.name, 255),
      kind: artifact.kind,
      preview: artifact.kind === 'log' && artifact.preview ? redact(artifact.preview, 2048) : undefined,
    })),
    omitted,
  };
}
