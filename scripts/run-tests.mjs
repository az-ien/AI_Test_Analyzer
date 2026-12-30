import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const sample = process.argv[2] === 'sample';
const args = sample ? ['--config=sample-tests/playwright.config.ts'] : [];
const cli = fileURLToPath(import.meta.resolve('@playwright/test/cli'));
const run = spawnSync(process.execPath, [cli, 'test', ...args], { stdio: 'inherit' });
const folder = sample ? 'reports/playwright-report' : 'playwright-report';
const pack = spawnSync(process.execPath, ['scripts/embed-report.mjs', folder], { stdio: 'inherit' });
process.exitCode = pack.status === 0 ? (run.status ?? 1) : 1;
