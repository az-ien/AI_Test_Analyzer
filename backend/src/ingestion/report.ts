import { z } from 'zod';
import { limits, type Attempt, type Report, type Status, type TestResult } from '../../../shared/report.js';
import { InputError, redact, safeName, text } from '../security.js';

const duration = z.number().min(-1).max(Number.MAX_SAFE_INTEGER);
const failure = z.object({ message: z.string().optional(), stack: z.string().optional() });
const output = z.array(z.object({ text: z.string().optional() })).default([]);
const result = z.object({
  status: z.enum(['passed', 'failed', 'timedOut', 'skipped', 'interrupted']),
  duration: duration.optional(),
  retry: z.number().int().nonnegative().optional(),
  error: failure.optional(),
  errors: z.array(failure).optional(),
  stdout: output,
  stderr: output,
  attachments: z.array(z.object({ path: z.string().optional(), name: z.string().optional() })).default([]),
});
const test = z.object({
  projectName: z.string().optional(),
  projectId: z.string().optional(),
  expectedStatus: z.string().optional(),
  status: z.enum(['expected', 'unexpected', 'skipped', 'flaky']).optional(),
  results: z.array(result).max(100).default([]),
});
const spec = z.object({
  title: z.string().optional(),
  file: z.string().optional(),
  tests: z.array(z.unknown()),
});
const suite = z.object({
  file: z.string().optional(),
  specs: z.array(z.unknown()).default([]),
  suites: z.array(z.unknown()).default([]),
});
const project = z.object({
  name: z.string(),
  use: z.object({ browserName: z.string().optional() }).optional(),
});
const root = z.object({
  suites: z.array(z.unknown()),
  stats: z.object({ startTime: z.string().optional(), duration: duration.optional() }).optional(),
  errors: z.array(failure).default([]),
  config: z
    .object({
      projects: z.array(project).optional(),
      filteredProjects: z.array(project).optional(),
    })
    .optional(),
});

// Bound structural complexity before building JSON objects or Zod error trees.
function decode(buffer: Buffer): unknown {
  if (buffer.length > limits.report) throw new InputError('The JSON report exceeds 10 MiB.', 413);
  const value = text(buffer);
  let depth = 0,
    entries = 0,
    quoted = false;
  for (let i = 0; i < value.length; i++) {
    const c = value[i];
    if (quoted && c === '\\') {
      i++;
      continue;
    }
    if (c === '"') quoted = !quoted;
    if (quoted) continue;
    if (c === '{' || c === '[') depth++;
    if (c === '}' || c === ']') depth--;
    if (c === ',' || c === '{' || c === '[') entries++;
    if (depth > 80 || entries > 350000)
      throw new InputError('Report is too complex. Split it into smaller runs.', 413);
  }
  try {
    return JSON.parse(value);
  } catch {
    throw new InputError('Invalid JSON. Choose the file produced by the Playwright JSON reporter.');
  }
}

function check<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path.join('.') || 'structure';
    throw new InputError(`Invalid Playwright report: check ${field}. Use the built-in JSON reporter.`);
  }
  return parsed.data;
}

function attempt(row: z.infer<typeof result>, index: number): Attempt {
  const error = row.error ?? row.errors?.[0];
  const log = [...row.stdout, ...row.stderr]
    .map((line) => line.text)
    .filter(Boolean)
    .join('\n');
  return {
    status: row.status,
    duration: Math.max(0, row.duration ?? 0),
    retry: row.retry ?? index,
    error: error?.message && redact(error.message),
    stack: error?.stack && redact(error.stack, 8192),
    log: log && redact(log),
    references: row.attachments
      .map((a) => {
        const basename = (a.path || a.name || '').split(/[\\/]/).at(-1) ?? '';
        return redact(basename, 255);
      })
      .filter(Boolean),
  };
}

function outcome(item: z.infer<typeof test>): Status {
  // Playwright's aggregate outcome accounts for test.fail() and unexpected passes.
  if (item.status === 'unexpected') return 'failed';
  if (item.status === 'flaky' || item.status === 'skipped') return item.status;
  if (item.status === 'expected') return 'passed';
  const last = item.results.at(-1);
  if (!last) throw new InputError('A test is missing both its outcome and attempt results.');
  if (last.status === 'skipped') return 'skipped';
  const expected = item.expectedStatus ?? 'passed';
  if (last.status !== expected) return 'failed';
  return item.results.some((r) => r.status !== expected && r.status !== 'skipped') ? 'flaky' : 'passed';
}

export function parseReport(filename: string, buffer: Buffer): Report {
  const name = safeName(filename);
  if (!/\.json$/i.test(name)) throw new InputError('Select a .json Playwright report.');
  const source = check(root, decode(buffer));
  const browsers = new Map(
    (source.config?.filteredProjects ?? source.config?.projects ?? []).map((p) => [
      p.name,
      p.use?.browserName && redact(p.use.browserName, 80),
    ]),
  );
  const tests: TestResult[] = [];
  function visit(value: unknown, parentFile = '') {
    const group = check(suite, value);
    const file = group.file ? redact(group.file, 300) : parentFile;
    for (const entry of group.specs) {
      const definition = check(spec, entry);
      const testFile = definition.file ? redact(definition.file, 300) : file;
      const title = definition.title && redact(definition.title, 300);
      for (const raw of definition.tests) {
        if (tests.length >= limits.tests)
          throw new InputError('Upload no more than 5,000 tests per report.', 413);
        const item = check(test, raw);
        const attempts = item.results.map(attempt);
        const projectName = item.projectName || item.projectId || 'Default';
        tests.push({
          id: tests.length + 1,
          title: title || `Unnamed test ${tests.length + 1}`,
          file: testFile || 'Unknown file',
          project: redact(projectName, 100),
          browser: browsers.get(projectName),
          status: outcome(item),
          attempts,
          duration: attempts.reduce((sum, a) => sum + a.duration, 0),
        });
      }
    }
    for (const child of group.suites) visit(child, file);
  }
  for (const value of source.suites) visit(value);
  if (!tests.length)
    throw new InputError('No tests found. Choose a Playwright JSON report containing test results.');
  const start = source.stats?.startTime;
  return {
    name,
    tests,
    artifacts: [],
    startedAt: start && Number.isFinite(Date.parse(start)) ? new Date(start).toISOString() : undefined,
    duration: Math.max(0, source.stats?.duration ?? tests.reduce((sum, t) => sum + t.duration, 0)),
    warnings: source.errors.slice(0, 5).map((e) => redact(e.message ?? 'Run-level error', 512)),
  };
}
