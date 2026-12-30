import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const reportPath = 'reports/sample.json';
if (!existsSync(reportPath)) {
  console.error('reports/sample.json was not generated.');
  process.exit(1);
}

const report = JSON.parse(readFileSync(reportPath, 'utf8'));
const tests = [];
function visit(suite) {
  for (const spec of suite.specs ?? []) {
    for (const item of spec.tests ?? []) tests.push({ title: spec.title, status: item.status });
  }
  for (const child of suite.suites ?? []) visit(child);
}
for (const suite of report.suites ?? []) visit(suite);

const passed = tests.filter((item) => item.status === 'expected');
const failed = tests.filter((item) => item.status === 'unexpected');
if (tests.length !== 6 || passed.length !== 2 || failed.length !== 4) {
  console.error(
    `Expected 6 demo tests with 2 passes and 4 intentional failures, found ${tests.length} tests, ${passed.length} passed, ${failed.length} failed.`,
  );
  process.exit(1);
}

const resultsDir = 'test-results/sample';
if (!existsSync(resultsDir)) {
  console.error('test-results/sample was not generated.');
  process.exit(1);
}

const files = [];
function collect(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) collect(path);
    else files.push(entry.name);
  }
}
collect(resultsDir);

const hasScreenshot = files.some((name) => name.endsWith('.png'));
const hasLog = files.some((name) => name.endsWith('.txt'));
const hasTrace = files.some((name) => name.endsWith('.zip'));
if (!hasScreenshot || !hasLog || !hasTrace) {
  console.error('Sample failures must include a screenshot, execution log and trace ZIP.');
  process.exit(1);
}

console.log('Sample suite produced the expected 2 passes, 4 intentional failures and failure artifacts.');
