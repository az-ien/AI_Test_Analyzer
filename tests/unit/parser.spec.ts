import { test, expect } from '@playwright/test';
import { parseReport } from '../../backend/src/ingestion/report';
import { redact, safeName } from '../../backend/src/security';

test('nested suites preserve projects, expected failures, skipped and flaky outcomes', () => {
  const tests = [
    {
      projectName: 'Desktop',
      results: [
        { status: 'failed', duration: 14 },
        { status: 'passed', duration: 11 },
      ],
    },
    { status: 'skipped' },
    { status: 'expected', expectedStatus: 'failed', results: [{ status: 'failed' }] },
    { status: 'unexpected', expectedStatus: 'failed', results: [{ status: 'passed' }] },
    { results: [{ status: 'interrupted' }] },
  ];
  const report = parseReport(
    'external.json',
    Buffer.from(
      JSON.stringify({
        suites: [{ file: 'auth.spec.ts', suites: [{ specs: [{ tests }] }] }],
      }),
    ),
  );
  expect(report.tests.map((t) => t.status)).toEqual(['flaky', 'skipped', 'passed', 'failed', 'failed']);
  expect(report.tests[0]).toMatchObject({
    file: 'auth.spec.ts',
    title: 'Unnamed test 1',
    project: 'Desktop',
    duration: 25,
  });
  expect(report.tests[0]?.attempts[1]?.retry).toBe(1);
});

test('rejects missing outcomes, path names and excessively nested data', () => {
  expect(() => parseReport('invalid.json', Buffer.from('{"suites":[{"specs":[{"tests":[{}]}]}]}'))).toThrow(
    /outcome/,
  );
  expect(() => safeName('../report.json')).toThrow(/paths/);
  expect(() => parseReport('invalid.json', Buffer.from('['.repeat(90)))).toThrow(/complex/);
});

test('sanitizes terminal formatting, credentials, cookies and common token forms', () => {
  const input =
    '\x1b[31mFailed\x1b[0m\nAuthorization: Bearer private1\nSet-Cookie: session=private2; HttpOnly\n{"password":"private3 words"}\naccess_token=private4&x=1\napi-key: private5';
  const clean = redact(input);
  expect(clean).not.toContain('private');
  expect(clean).toContain('Failed\n');
  expect(clean.match(/\[redacted\]/g)).toHaveLength(5);
});
