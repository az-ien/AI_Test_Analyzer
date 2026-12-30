import type { Analysis, AnalysisMode, AnalysisStatus } from '../../../shared/analysis.js';
import type { Artifact, TestResult } from '../../../shared/report.js';
import { InputError, redact } from '../security.js';
import { collectEvidence } from './evidence.js';
import { mockDiagnose, toAnalysis } from './mock.js';
import { analysisModel, investigate } from './openai.js';

function sanitizeTest(test: TestResult): TestResult {
  return {
    ...test,
    title: redact(test.title, 300),
    file: redact(test.file, 300),
    project: redact(test.project, 100),
    browser: test.browser ? redact(test.browser, 80) : undefined,
    attempts: test.attempts.map((attempt) => ({
      ...attempt,
      error: attempt.error ? redact(attempt.error, 8192) : undefined,
      stack: attempt.stack ? redact(attempt.stack, 16384) : undefined,
      log: attempt.log ? redact(attempt.log, 16384) : undefined,
      references: attempt.references.map((name) => redact(name, 255)),
    })),
  };
}

function sanitizeArtifacts(artifacts: Artifact[]): Artifact[] {
  return artifacts.map((artifact) => ({
    ...artifact,
    name: redact(artifact.name, 255),
    preview: artifact.preview ? redact(artifact.preview, 16384) : undefined,
  }));
}

export function analysisStatus(): AnalysisStatus {
  const requested: AnalysisMode = process.env.ANALYZER_AI_MODE === 'openai' ? 'openai' : 'mock';
  const key = process.env.OPENAI_API_KEY?.trim();
  if (requested === 'openai' && !key) {
    return {
      mode: 'mock',
      requested,
      model: 'mock',
      artifactsSent: false,
      warning: 'OpenAI mode was requested, but OPENAI_API_KEY is not set. Mock analysis is being used.',
    };
  }
  return {
    mode: requested === 'openai' && key ? 'openai' : 'mock',
    requested,
    model: requested === 'openai' && key ? analysisModel() : 'mock',
    artifactsSent: false,
  };
}

export async function analyzeFailure(test: TestResult, artifacts: Artifact[]): Promise<Analysis> {
  if (test.status !== 'failed' && test.status !== 'flaky') {
    throw new InputError('Only failed or flaky tests can be analyzed.', 400);
  }
  const pack = collectEvidence(sanitizeTest(test), sanitizeArtifacts(artifacts));
  const status = analysisStatus();
  if (status.mode === 'mock') {
    return toAnalysis(pack, mockDiagnose(pack), 'mock', 'mock', status.warning ? { warning: status.warning } : {});
  }
  try {
    return toAnalysis(pack, await investigate(pack), 'openai', status.model);
  } catch {
    return toAnalysis(pack, mockDiagnose(pack), 'mock', 'mock', {
      fallback: true,
      warning: 'OpenAI analysis failed or returned an invalid response. Mock analysis is shown instead.',
    });
  }
}
