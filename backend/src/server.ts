import { fileURLToPath } from 'node:url';
import express, { type ErrorRequestHandler } from 'express';
import multer from 'multer';
import pino from 'pino';
import example from '../../examples/playwright.json' with { type: 'json' };
import { limits } from '../../shared/report.js';
import { InputError } from './security.js';
import { parseReport } from './ingestion/report.js';
import { addArtifacts } from './ingestion/artifacts.js';

const app = express();
const logger = pino();
const upload = multer({
  storage: multer.memoryStorage(),
  preservePath: true,
  limits: { files: limits.files + 1, fields: 0, fileSize: limits.artifact, parts: limits.files + 2 },
}).fields([
  { name: 'report', maxCount: 1 },
  { name: 'artifacts', maxCount: limits.files },
]);

app.disable('x-powered-by');
app.use('/api', (req, res, next) => {
  res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  if (req.get('sec-fetch-site') === 'cross-site') throw new InputError('Use the local dashboard.', 403);
  next();
});

app.get('/api/example', (_req, res) => {
  res.json(parseReport('playwright.json', Buffer.from(JSON.stringify(example))));
});

let active = 0;
app.post(
  '/api/reports',
  (req, res, next) => {
    if (!req.is('multipart/form-data')) throw new InputError('Expected a multipart report upload.', 400);
    const length = Number(req.get('content-length'));
    if (!Number.isSafeInteger(length)) throw new InputError('Upload requires Content-Length.', 411);
    if (length > limits.request) throw new InputError('Total upload must fit within 48 MiB.', 413);
    if (active >= 2) throw new InputError('Two uploads are already in progress. Try again shortly.', 429);
    active++;
    res.once('close', () => {
      active--;
    });
    upload(req, res, (error) => {
      if (!error) return next();
      if (error.code === 'LIMIT_FILE_SIZE')
        return next(new InputError('Each file must be under 16 MiB.', 413));
      next(new InputError('Send one report and up to 30 optional artifacts as files.', 400));
    });
  },
  async (req, res) => {
    const files = req.files as Record<string, Express.Multer.File[]>;
    const report = files.report?.[0];
    if (!report) throw new InputError('A JSON report is required.', 400);
    const run = parseReport(report.originalname, report.buffer);
    await addArtifacts(run, files.artifacts ?? []);
    logger.info({ tests: run.tests.length, artifacts: run.artifacts.length }, 'Parsed report');
    res.json(run);
  },
);

if (process.argv.includes('--static')) {
  app.use(express.static(fileURLToPath(new URL('../../../frontend/dist/', import.meta.url))));
}
const onError: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof InputError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  logger.error('Unexpected request failure');
  res.status(500).json({ error: 'Unable to process this request.' });
};
app.use(onError);
const port = Number(process.env.PORT ?? 3100);
const server = app.listen(port, '127.0.0.1', () => logger.info({ port }, 'Analyzer listening on loopback'));
server.requestTimeout = 60000;
