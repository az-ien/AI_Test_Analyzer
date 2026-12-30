import { test, expect, type APIResponse } from '@playwright/test';
import { limits, statuses, type Report } from '../../shared/report';

const file = (name: string, body: string | Buffer) => ({
  name,
  mimeType: 'application/octet-stream',
  buffer: Buffer.from(body),
});

async function check(call: Promise<APIResponse>, status: number) {
  const start = performance.now();
  const response = await call;
  test
    .info()
    .annotations.push({ type: 'response time', description: `${Math.round(performance.now() - start)}ms` });
  expect(response.status()).toBe(status);
  expect(response.headers()['content-type']).toContain('application/json');
  expect(response.headers()['cache-control']).toBe('no-store');
  const json = await response.json();
  if (status !== 200) {
    expect(json).toEqual({ error: expect.any(String) });
    return;
  }
  const report: Report = json;
  expect(report).toMatchObject({
    name: expect.any(String),
    duration: expect.any(Number),
    artifacts: expect.any(Array),
    warnings: expect.any(Array),
  });
  for (const item of report.tests) {
    expect(statuses).toContain(item.status);
    expect(item.duration).toBeGreaterThanOrEqual(0);
    expect(item).toMatchObject({
      id: expect.any(Number),
      title: expect.any(String),
      file: expect.any(String),
      project: expect.any(String),
      attempts: expect.any(Array),
    });
  }
  return report;
}

test('GET /api/example 200 returns six tests and a valid timestamp, repeatably', async ({ request }) => {
  const report = await check(request.get('/api/example'), 200);
  expect(report?.tests).toHaveLength(6);
  expect(report?.tests.filter((t) => t.status === 'failed')).toHaveLength(4);
  expect(Date.parse(report!.startedAt!)).toBeGreaterThan(0);
  expect(await check(request.get('/api/example'), 200)).toEqual(report);
});

const valid = JSON.stringify({
  suites: [
    {
      specs: [
        {
          title: 'Cart & payment <EUR>',
          tests: [
            {
              results: [
                {
                  status: 'failed',
                  error: { message: 'password=private' },
                  attachments: [{ path: 'logs/session.txt' }],
                },
              ],
            },
          ],
        },
      ],
    },
  ],
});

test('POST /api/reports 200 redacts, associates attachments and repeats without persistence', async ({
  request,
}) => {
  for (let i = 0; i < 2; i++) {
    const report = await check(
      request.post('/api/reports', {
        multipart: {
          report: file('report.json', valid),
          artifacts: file('session.txt', 'Cookie: private'),
        },
      }),
      200,
    );
    expect(report?.tests[0]?.title).toBe('Cart & payment <EUR>');
    expect(report?.artifacts[0]).toMatchObject({ kind: 'log', testId: 1, preview: 'Cookie: [redacted]' });
    expect(JSON.stringify(report)).not.toContain('private');
  }
});

test('POST /api/reports 400 rejects a missing report', async ({ request }) => {
  await check(request.post('/api/reports', { multipart: { artifacts: file('a.txt', 'log') } }), 400);
});

for (const [label, body] of [
  ['empty run', '{"suites":[]}'],
  ['invalid JSON', '{'],
  ['wrong schema', '{"tests":[]}'],
] as const) {
  test(`POST /api/reports 422 rejects ${label}`, async ({ request }) => {
    await check(request.post('/api/reports', { multipart: { report: file('report.json', body) } }), 422);
  });
}

for (const name of ['trace.zip', 'fake.png', 'binary.txt', 'file.exe']) {
  test(`POST /api/reports 422 rejects invalid ${name}`, async ({ request }) => {
    await check(
      request.post('/api/reports', {
        multipart: { report: file('test.json', valid), artifacts: file(name, '\0bad') },
      }),
      422,
    );
  });
}

test('POST /api/reports 413 enforces the JSON size limit', async ({ request }) => {
  await check(
    request.post('/api/reports', {
      multipart: { report: file('big.json', Buffer.alloc(limits.report + 1)) },
    }),
    413,
  );
});
