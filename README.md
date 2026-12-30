# AI Test Failure Analyzer

**TestLens · Phase 4: local Playwright analysis, history and CI.** Bring an existing Playwright JSON report to a standalone TypeScript dashboard. Compare outcomes, inspect retries, investigate failed tests and review saved runs without changing how you run tests. Mock analysis works without an API key. GitHub connection is a later phase.

![Desktop run after uploading the demo report](docs/dashboard.png)

![Mobile run overview](docs/mobile.png)

## Quick start

Use Node.js 22.13+ and npm. Verified on Windows with Node.js 22.19, npm 11.14 and Chromium via Playwright 1.66.1. Run from the repository root:

```powershell
npm ci
npx playwright install chromium
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). The initial **Sample report** is a small [example JSON file](examples/playwright.json). It is not a saved user run. Choose **Upload report**, browse or drop files, then **View results**. Expand a row to see the latest attempt and earlier retries. Use the status filters, search by test, file or project, or sort by duration. Use **Overview**, **Upload**, **Failure analysis** and **History** to move between the current run, saved runs, trends and comparisons.

The API binds to `127.0.0.1:3100`. Vite proxies `/api` there. No `.env` file is required for mock analysis. To use OpenAI, copy `.env.example`, set `ANALYZER_AI_MODE=openai` and `OPENAI_API_KEY`, then restart the API. To override the API port, set `$env:PORT = '3101'` before starting both processes. For the compiled app, stop the dev server, run `npm run build` followed by `npm start`, then open [http://127.0.0.1:3100](http://127.0.0.1:3100) or your configured port. The compiled server serves both UI and API.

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

Each failing test is retried twice. Open **Upload report** and choose `reports/sample.json`. Expect six rows, two passed, four failed and a 33.3% pass rate. Choose **Analyze 4 failures**, then expand **Filter products by brand** to read the locator diagnosis, confidence, evidence and suggested TypeScript check. Choose **Failed**, then **Place an order successfully**. Compare the reported 503 with the assertion and inspect the stack. A mismatch by itself does not establish whether the test, application or environment is at fault.

- `reports/playwright-report/index.html` — packed, offline Playwright HTML report.
- `test-results/sample/` — per-attempt screenshots, execution logs, traces and videos. For a complete upload example, select the JSON, then add the PNG, TXT and ZIP from the same failure directory before submitting. Videos and Markdown remain local to Playwright.
- To inspect a trusted trace, use `npx playwright show-trace "path/to/trace.zip"` on your machine.

## AI analysis

Mock analysis is the default. It classifies each failed or flaky test as a locator, assertion, timeout, application, API, network, flaky, environment/configuration or unknown failure. The diagnosis includes a plain-English explanation, probable root cause, supporting evidence, investigation steps, a suggested TypeScript check when the evidence supports one, a confidence score, alternative causes, and whether the issue looks like an automation defect, application defect, environment problem or insufficient evidence.

OpenAI mode uses `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_TIMEOUT_MS` and `OPENAI_MAX_RETRIES`. Responses are requested as structured JSON and validated with Zod. If the model call fails or returns an invalid payload, TestLens falls back to mock analysis. Instructions inside errors and logs are treated as untrusted data. Screenshots, traces and source code are not sent to the model.

## History

Uploaded reports are stored in `data/analyzer.sqlite`. The sample report is not saved. **History** lists previous runs, pass-rate trends, frequently failing tests, recurring categories and previously identified issues. Open a saved run to inspect it again, or compare two runs to see status changes. Screenshot files are not kept after refresh; the normalized report and diagnoses are.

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

`GET /api/example` returns the normalized bundled example. `GET /api/analysis` reports whether mock or OpenAI mode is active. `POST /api/reports` parses one multipart file named `report` plus zero or more `artifacts` files, saves the normalized run in SQLite, and returns `200` with the [Report](shared/report.ts) plus `runId`. `POST /api/analyze` accepts one failed or flaky test plus optional artifact metadata and `runId`, then returns an [Analysis](shared/analysis.ts). `GET /api/runs`, `GET /api/runs/:id`, `GET /api/history` and `GET /api/compare?left=&right=` read the local history. A direct API call does not push a run into an open browser.

```powershell
curl.exe -F "report=@examples/playwright.json" http://127.0.0.1:3100/api/reports
```

Errors have the shape `{ "error": "..." }`. The API rejects malformed submissions (400), cross-site browser requests (403), missing content length (411), excessive size or complexity (413), invalid report or artifact contents (422), a missing saved run (404), and excess concurrent uploads (429).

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
  H --> I[SQLite history]
  I --> J[Dashboard views]
  J -->|Failed or flaky test| K[Classify and collect evidence]
  K --> L{Mock or OpenAI}
  L --> M[Validated diagnosis]
  M --> I
  M --> J
```

The npm workspaces separate `sample-app/` and `sample-tests/` from `backend/` and `frontend/`. `shared/` defines the TypeScript contract and limits. The viewer uses React, Vite, Tailwind, Radix Dialog, Lucide and an inline SVG status chart. The API uses Pino for metadata-only logging. No part of the analyzer starts the demo suite.

## Continuous integration

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on pushes to `main` and on pull requests.

- **Analyzer tests** install dependencies and Chromium, then run typecheck, the production build and `npm test`. This job is the quality gate.
- **Sample suite artifacts** run `npm run test:sample`. The four intentional demo failures are expected, so that job does not fail CI for those failures. It checks that `reports/sample.json` contains 2 passes and 4 failures, then uploads the JSON report, packed HTML report, screenshots, logs and traces even though Playwright exits with code 1.

The analyzer suite and the demo suite stay separate. A red demo run is evidence for TestLens, not a failed analyzer build.

## Verification

```powershell
npm run typecheck
npm test
npm run build
```

`npm test` runs TypeScript Playwright tests for the parser, redaction, HTTP contract and Chromium UI. It starts isolated test servers on ports 3190 and 5190. It does not run intentional failures. Generate the sample suite first to include the two extra checks for actual trace/screenshot/log upload and offline HTML downloads. Without generated artifacts the core dashboard test uploads the checked-in JSON instead.

Open `playwright-report/index.html` for the analyzer test results. The wrapper packs attachments even when tests fail and preserves the Playwright exit code. To test the production build after `npm run build`, set `$env:TEST_BUILD='1'` before `npm test`. Set `UPDATE_DOCS=1` only when updating the [desktop](docs/dashboard.png) and [mobile](docs/mobile.png) screenshots.

## Privacy and limits

- This is a single-user local tool, not a public upload service. Do not expose the ports to the internet. It has no user accounts. Uploaded runs and diagnoses are stored in `data/analyzer.sqlite`. Screenshot files are not kept after refresh. The theme preference is stored in the browser.
- Mock analysis stays on this computer. OpenAI mode sends the minimum redacted text evidence for one failed or flaky test: title, file, project, browser, attempts, error, stack, log and artifact names. Screenshots, traces and source code are not sent. Instructions inside logs or errors are treated as untrusted data.
- The server processes files in memory. It never executes uploaded code, reads paths from the report or extracts archives. It checks ZIP directory metadata, entry names, symlinks, encryption, entry counts, declared sizes and the presence of a `.trace` entry. This does not attest to the safety or integrity of every compressed byte.
- Maximum 10 MiB JSON, 5,000 tests, 100 attempts per test, 30 artifacts under 16 MiB each, and 48 MiB total including multipart overhead. Complexity limits may require smaller shards. Images are checked for type, dimensions (24 MP maximum) and file trailer. Trace limits are 3,000 entries and 128 MiB declared uncompressed.
- **Review artifacts before use or sharing.** Pattern-based redaction masks common passwords, tokens, cookies and authorization headers in displayed text but cannot guarantee removal of every secret. Screenshots, videos, trace content and original Playwright files, including packed HTML, are not sanitized. Generated reports and test result folders are ignored by Git.

## Known limitations

- TestLens does not run the external Playwright project. It analyzes a report after the tests have finished.
- Mock analysis is rule-based. It can miss unusual failures and should be treated as a starting point, not a confirmed root cause.
- History stores the normalized report and diagnoses, not the original screenshot, video or trace files.
- CI publishes sample artifacts for download. Uploading those artifacts does not load them into a local dashboard.
- GitHub repository connection, automatic artifact retrieval and multi-project sync are not implemented yet.

## Remaining work

Phases 1, 2, 3 and 4 are complete. The items below are not implemented yet. Keep the analyzer usable locally without GitHub.

### Phase 5 — GitHub integration

- Connect a GitHub repository with a least-privilege GitHub App or equivalent secure integration.
- Retrieve completed workflow artifacts. Uploading artifacts in Actions does not deliver them to the local dashboard.
- Ingest reports automatically, analyze failures, and show the results in the dashboard.
- Support multiple projects and test runs, and prevent duplicate ingestion.
- Keep manual JSON upload working without GitHub.
