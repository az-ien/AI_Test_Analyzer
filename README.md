# AI Test Failure Analyzer

**TestLens · Phase 1: local Playwright report viewer.** Bring an existing Playwright JSON report to a standalone TypeScript dashboard. Compare outcomes, inspect retries and read failure evidence without changing how you run tests. No GitHub connection, AI key or database is needed.

The current version **does not generate AI diagnoses**. It displays evidence from the reporter. Mock and OpenAI investigations, persistent history and automated GitHub ingestion are separate future phases.

![Desktop run after uploading the demo report](docs/dashboard.png)

## Quick start

Use Node.js 22.13+ and npm. Verified on Windows with Node.js 22.19, npm 11.14 and Chromium via Playwright 1.66.1. Run from the repository root:

```powershell
npm ci
npx playwright install chromium
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). The initial **Sample report** is a small [example JSON file](examples/playwright.json). It is not a saved user run. Choose **Upload report**, browse or drop files, then **View results**. Expand a row to see the latest attempt and earlier retries. Use the status filters, search by test, file or project, or sort by duration.

The API binds to `127.0.0.1:3100`. Vite proxies `/api` there. No `.env` file is required. To override the API port, set `$env:PORT = '3101'` before starting both processes. For the compiled app, stop the dev server, run `npm run build` followed by `npm start`, then open [http://127.0.0.1:3100](http://127.0.0.1:3100) or your configured port. The compiled server serves both UI and API.

## Generate real example failures

In a second terminal:

```powershell
npm run test:sample
```

This starts an isolated demo store on loopback port 4179, runs Chromium against it, and shuts down the store. The two login tests should pass. Four tests deliberately fail, so **exit code 1 is expected**:

- The brand filter is absent.
- Searching for headphones returns one product, while the test expects three.
- Checkout never requests shipping rates, causing a wait timeout.
- `POST /api/orders` returns 503 rather than the expected 201.

Each failing test is retried twice. Open **Upload report** and choose `reports/sample.json`. Expect six rows, two passed, four failed and a 33.3% pass rate. Choose **Failed**, then **Place an order successfully**. Compare the reported 503 with the assertion and inspect the stack. A mismatch by itself does not establish whether the test, application or environment is at fault.

- `reports/playwright-report/index.html` — packed, offline Playwright HTML report.
- `test-results/sample/` — per-attempt screenshots, execution logs, traces and videos. For a complete upload example, select the JSON, then add the PNG, TXT and ZIP from the same failure directory before submitting. Videos and Markdown remain local to Playwright.
- To inspect a trusted trace, use `npx playwright show-trace "path/to/trace.zip"` on your machine.

## Use another TypeScript Playwright project

No analyzer package, test fixture or custom reporter is required. In the external project's `playwright.config.ts`, merge these options with the existing configuration. Keep any other reporters your CI needs.

```ts
import { defineConfig } from '@playwright/test';

export default defineConfig({
  reporter: [
    ['list'],
    ['json', { outputFile: 'reports/run.json' }],
  ],
  use: {
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
});
```

1. Run `npx playwright test` in that project. Failures can return a nonzero exit code and still produce a valid report.
2. In TestLens, upload `reports/run.json` and optionally PNG/JPEG screenshots, UTF-8 TXT logs or Playwright trace ZIPs from that project.
3. Select **View results**. Playwright projects remain separate rows; retries remain grouped within each row. Search for the project name or a test title.

To generate a single report without editing config in PowerShell:

```powershell
$env:PLAYWRIGHT_JSON_OUTPUT_NAME = 'run.json'
npx playwright test --reporter=json
Remove-Item Env:PLAYWRIGHT_JSON_OUTPUT_NAME
```

### Input and counting rules

Use Playwright Test's built-in JSON reporter, not its HTML, blob, JSONL or JUnit outputs. See [examples/playwright.json](examples/playwright.json) for a minimal multi-test example.

- `suites[]` can contain nested `suites[]` and `specs[]`. Each `spec.tests[]` item represents one test/project combination. `title`, `file`, project name, browser, date and attachments can be omitted.
- Playwright's aggregate `status` takes precedence: `expected` counts as passed, `unexpected` as failed, with `flaky` and `skipped` counted separately. An expected failure is a successful expectation, not an unexpected regression. Raw attempt outcomes remain visible.
- Without an aggregate status, provide `results[]` with attempt statuses: `passed`, `failed`, `timedOut`, `skipped` or `interrupted`. A later expected result after a non-skipped unexpected attempt is flaky. Missing outcomes cause a validation error.
- Pass rate = passed / all reported tests, including skipped and flaky in the denominator. Each test duration sums its attempts. Run time uses `stats.duration` when present; otherwise it sums test durations, which can overstate elapsed time under parallelism.
- `result.error` or the first `errors[]` entry supplies the message and stack. Text stdout/stderr is supported. Previews are bounded. Attachments match `results[].attachments[].path` by basename only when one test owns that name. Ambiguous or unmatched names stay in **Run attachments**. Paths in reports are never opened.

## Local API

`GET /api/example` returns the normalized bundled example. `POST /api/reports` parses one multipart file named `report` plus zero or more `artifacts` files. It returns `200` and a [Report](shared/report.ts), **not** a stored resource. A direct API call does not push a run into an open browser.

```powershell
curl.exe -F "report=@examples/playwright.json" http://127.0.0.1:3100/api/reports
```

Errors have the shape `{ "error": "..." }`. The API rejects malformed submissions (400), cross-site browser requests (403), missing content length (411), excessive size or complexity (413), invalid report or artifact contents (422), and excess concurrent uploads (429).

## Architecture

```mermaid
flowchart LR
  A[External Playwright project] --> C[JSON and optional evidence]
  B[Demo store and page objects] --> C
  C --> D[React upload dialog]
  D -->|Multipart on loopback| E[Express and Multer]
  E --> F[Zod parser and redaction]
  E --> G[Artifact validation]
  F --> H[Normalized report]
  G --> H
  H --> I[Dashboard in browser memory]
```

The npm workspaces separate `sample-app/` and `sample-tests/` from `backend/` and `frontend/`. `shared/` defines the TypeScript contract and limits. The viewer uses React, Vite, Tailwind, Radix Dialog, Lucide and an inline SVG status chart. The API uses Pino for metadata-only logging. No part of the analyzer starts the demo suite.

## Verification

```powershell
npm run typecheck
npm test
npm run build
```

`npm test` runs TypeScript Playwright tests for the parser, redaction, HTTP contract and Chromium UI. It starts isolated test servers on ports 3190 and 5190. It does not run intentional failures. Generate the sample suite first to include the two extra checks for actual trace/screenshot/log upload and offline HTML downloads. Without generated artifacts the core dashboard test uploads the checked-in JSON instead.

Open `playwright-report/index.html` for the analyzer test results. The wrapper packs attachments even when tests fail and preserves the Playwright exit code. To test the production build after `npm run build`, set `$env:TEST_BUILD='1'` before `npm test`. Set `UPDATE_DOCS=1` only when updating the [desktop](docs/dashboard.png) and [mobile](docs/mobile.png) screenshots.

## Privacy and limits

- This is a single-user local tool, not a public upload service. Do not expose the ports to the internet. It has no user accounts, long-term persistence or remote AI calls. Refreshing clears the uploaded run; only the theme preference is stored.
- The server processes files in memory. It never executes uploaded code, reads paths from the report or extracts archives. It checks ZIP directory metadata, entry names, symlinks, encryption, entry counts, declared sizes and the presence of a `.trace` entry. This does not attest to the safety or integrity of every compressed byte.
- Maximum 10 MiB JSON, 5,000 tests, 100 attempts per test, 30 artifacts under 16 MiB each, and 48 MiB total including multipart overhead. Complexity limits may require smaller shards. Images are checked for type, dimensions (24 MP maximum) and file trailer. Trace limits are 3,000 entries and 128 MiB declared uncompressed.
- **Review artifacts before use or sharing.** Pattern-based redaction masks common passwords, tokens, cookies and authorization headers in displayed text but cannot guarantee removal of every secret. Screenshots, videos, trace content and original Playwright files, including packed HTML, are not sanitized. Generated reports and test result folders are ignored by Git.

## Next phases

Planned: evidence-based classification and mock/OpenAI analysis, then SQLite history and comparisons, followed by CI artifact publication. For a future GitHub connection, a separate worker should use a least-privilege GitHub App installation, fetch selected run artifacts, validate them, and deduplicate by repository, run ID and attempt. Uploading an artifact in Actions alone does not deliver it to a local dashboard.
