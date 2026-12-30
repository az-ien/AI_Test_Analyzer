import type { Category, DefectType } from '../../../shared/analysis.js';
import type { TestResult } from '../../../shared/report.js';

export interface Classification {
  category: Category;
  defectType: DefectType;
  confidence: number;
  signals: string[];
}

const patterns: { category: Category; signal: string; test: RegExp }[] = [
  {
    category: 'network',
    signal: 'connection or DNS error',
    test: /ECONNREFUSED|ENOTFOUND|ECONNRESET|ETIMEDOUT|EAI_AGAIN|net::ERR_|NS_ERROR|fetch failed|socket hang up|getaddrinfo/i,
  },
  {
    category: 'environment',
    signal: 'missing browser, dependency or runtime configuration',
    test: /browserType\.launch|Executable doesn't exist|Please run the following command to download new browsers|EADDRINUSE|ENOSPC|JavaScript heap out of memory|Cannot find module|Missing required environment/i,
  },
  {
    category: 'locator',
    signal: 'locator or accessible element mismatch',
    test: /locator|getByRole|getByText|getByLabel|getByTestId|element\(s\) not found|strict mode violation|waiting for (locator|selector)|resolved to \d+ elements/i,
  },
  {
    category: 'api',
    signal: 'HTTP status or API response mismatch',
    test: /Expected:\s*\d{3}|Received:\s*[1-5]\d{2}|\b(POST|GET|PUT|PATCH|DELETE)\s+\/\S+.*\b[45]\d{2}\b|\bstatus(?: code)?[:\s]+[45]\d{2}\b/i,
  },
  {
    category: 'timeout',
    signal: 'wait or navigation timeout',
    test: /\btimedOut\b|TimeoutError|Timeout \d+ms|exceeded \d+m?s|waiting for/i,
  },
  {
    category: 'assertion',
    signal: 'expected and received values differ',
    test: /expect\(|Expected:|Received:|Expected count|toHaveCount|toBeVisible|toHaveText|toEqual|toContainText|\btoBe\(/i,
  },
  {
    category: 'application',
    signal: 'application exception or server error',
    test: /Application error|Internal Server Error|Unhandled|TypeError:|ReferenceError:|Cannot read propert|\bstatus(?: code)?[:\s]+5\d{2}\b/i,
  },
];

export function failedAttempts(test: TestResult) {
  const failed = test.attempts.filter((attempt) => attempt.status !== 'passed' && attempt.status !== 'skipped');
  return failed.length ? failed : test.attempts;
}

export function evidenceText(test: TestResult): string {
  return failedAttempts(test)
    .map((attempt) => [attempt.status, attempt.error, attempt.stack, attempt.log].filter(Boolean).join('\n'))
    .join('\n');
}

function defectFor(category: Category, text: string): DefectType {
  if (category === 'unknown' || !text.trim()) return 'insufficient';
  if (category === 'locator' || category === 'assertion' || category === 'flaky') return 'automation';
  if (category === 'api' || category === 'application') return 'application';
  if (category === 'network' || category === 'environment') return 'environment';
  if (category === 'timeout') {
    return /waitForResponse|\/api\/|shipping|service/i.test(text) ? 'environment' : 'automation';
  }
  return 'insufficient';
}

function confidenceFor(category: Category, text: string): number {
  if (!text.trim()) return 22;
  if (category === 'unknown') return 32;
  if (category === 'locator' && /not found|strict mode/i.test(text)) return 80;
  if (category === 'api' && /Received:\s*[45]\d{2}|[45]\d{2}/i.test(text)) return 82;
  if (category === 'assertion' && /Expected|Received|count/i.test(text)) return 76;
  if (category === 'timeout') return 68;
  if (category === 'flaky') return 70;
  if (category === 'network' || category === 'environment') return 74;
  return 64;
}

export function classify(test: TestResult): Classification {
  const text = evidenceText(test);
  const signals: string[] = [];
  if (test.status === 'flaky') {
    signals.push('later attempt passed after an earlier failure');
    return {
      category: 'flaky',
      defectType: 'automation',
      confidence: confidenceFor('flaky', text),
      signals,
    };
  }
  for (const pattern of patterns) {
    if (
      pattern.test.test(text) ||
      (pattern.category === 'timeout' && failedAttempts(test).some((attempt) => attempt.status === 'timedOut'))
    ) {
      signals.push(pattern.signal);
      return {
        category: pattern.category,
        defectType: defectFor(pattern.category, text),
        confidence: confidenceFor(pattern.category, text),
        signals,
      };
    }
  }
  if (!text.trim()) signals.push('no error, stack or log was recorded');
  else signals.push('no known failure pattern matched');
  return {
    category: 'unknown',
    defectType: 'insufficient',
    confidence: confidenceFor('unknown', text),
    signals,
  };
}
