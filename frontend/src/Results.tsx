import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownUp,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  CircleMinus,
  CircleX,
  FileCode2,
  Globe,
  Layers,
  Paperclip,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import {
  categoryLabels,
  defectLabels,
  type Analysis,
  type AnalysisStatus,
} from '../../shared/analysis';
import { statuses, type Status, type TestResult } from '../../shared/report';
import type { Run } from './Upload';

const metrics = {
  all: { title: 'Total tests', icon: Layers },
  passed: { title: 'Passed', icon: CircleCheck },
  failed: { title: 'Failed', icon: CircleX },
  skipped: { title: 'Skipped', icon: CircleMinus },
  flaky: { title: 'Flaky', icon: RefreshCw },
};
const filters = ['all', 'failed', 'passed', 'skipped', 'flaky'] as const;
type Filter = (typeof filters)[number];
type Counts = Record<Filter, number>;

export function elapsed(ms: number) {
  return ms >= 60000
    ? `${Math.floor(ms / 60000)}m ${Math.floor((ms % 60000) / 1000)}s`
    : ms >= 1000
      ? `${Number((ms / 1000).toFixed(2))}s`
      : `${Math.round(ms)}ms`;
}

function Summary({ counts }: { counts: Counts }) {
  const parts = statuses.filter((key) => counts[key]);
  const gap = parts.length > 1 ? 1 : 0;
  const rate = Math.round((counts.passed / counts.all) * 1000) / 10;
  return (
    <section className="panel summary" aria-label="Execution statistics">
      <div className="ring">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          {parts.map((key, i) => {
            const start = (parts.slice(0, i).reduce((n, k) => n + counts[k], 0) / counts.all) * 100;
            const width = (counts[key] / counts.all) * 100;
            const space = Math.min(gap, width / 3);
            return (
              <circle
                key={key}
                className={key}
                cx="60"
                cy="60"
                r="54"
                pathLength="100"
                strokeDasharray={`${width - space} ${100 - width + space}`}
                strokeDashoffset={-start - space / 2}
              />
            );
          })}
        </svg>
        <strong>{rate}%</strong>
        <span>Pass rate</span>
      </div>
      {(['all', ...statuses] as const).map((key) => {
        const { title, icon: Icon } = metrics[key];
        return (
          <div key={key} className={`stat ${key}`}>
            <div>
              <span className="statIcon">
                <Icon size={18} />
              </span>
              {title}
            </div>
            <strong>{counts[key].toLocaleString()}</strong>
          </div>
        );
      })}
    </section>
  );
}

function ImagePreview({ file }: { file: File }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);
  return <img className="max-h-96 my-3" src={url} alt="Uploaded screenshot" loading="lazy" />;
}

function Attachments({ run, testId }: { run: Run; testId?: number }) {
  return run.report.artifacts.map((a, i) => {
    if (testId !== undefined && testId !== a.testId) return null;
    const file = run.files[i];
    return (
      <details key={i} className="attachment">
        <summary>
          {a.name} · {Math.ceil(a.size / 1024)} KiB · {a.testId ? `Test ${a.testId}` : 'Run only'}
        </summary>
        {a.preview && <pre>{a.preview}</pre>}
        {a.kind === 'image' && file && <ImagePreview file={file} />}
        {a.kind === 'trace' && (
          <p>Trace ZIP directory validated. Open the original file locally with Playwright Trace Viewer.</p>
        )}
      </details>
    );
  });
}

function Diagnosis({ analysis }: { analysis: Analysis }) {
  return (
    <section className="diagnosis" aria-label="Failure analysis">
      <div className="diagnosisHead">
        <strong>{categoryLabels[analysis.category]}</strong>
        <span>{analysis.confidence}% confidence</span>
        <span>{defectLabels[analysis.defectType]}</span>
        <span>{analysis.mode === 'mock' ? 'Mock analysis' : analysis.model}</span>
      </div>
      {analysis.warning && <p className="muted">{analysis.warning}</p>}
      <p>{analysis.explanation}</p>
      <p>
        <b>Probable root cause. </b>
        {analysis.rootCause}
      </p>
      <div>
        <b>Supporting evidence</b>
        <ul>
          {analysis.evidence.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>
      <div>
        <b>Investigation steps</b>
        <ol>
          {analysis.steps.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ol>
      </div>
      {analysis.suggestedFix && (
        <div>
          <b>Suggested TypeScript check</b>
          <pre>{analysis.suggestedFix}</pre>
        </div>
      )}
      {!!analysis.alternatives.length && (
        <div>
          <b>Alternative causes</b>
          <ul>
            {analysis.alternatives.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function Details({
  test,
  run,
  analysis,
}: {
  test: TestResult;
  run: Run;
  analysis?: Analysis;
}) {
  return (
    <div className="details">
      <p className="muted">
        {test.file} · {test.project}
        {test.browser && ` · ${test.browser}`}
      </p>
      {analysis && <Diagnosis analysis={analysis} />}
      {!test.attempts.length && <p>No attempt details were included.</p>}
      {[...test.attempts].reverse().map((a, i) => (
        <details key={i} open={i === 0}>
          <summary>
            Attempt {a.retry + 1} · {a.status} · {elapsed(a.duration)}
          </summary>
          {a.error && <pre className="error">{a.error}</pre>}
          {a.stack && (
            <details>
              <summary>Stack trace</summary>
              <pre>{a.stack}</pre>
            </details>
          )}
          {a.log && (
            <details>
              <summary>Console output</summary>
              <pre>{a.log}</pre>
            </details>
          )}
          {a.references.length > 0 && (
            <p className="muted my-2">Referenced files: {a.references.join(', ')}</p>
          )}
          {!a.error && !a.stack && !a.log && <p className="muted">No error or console output recorded.</p>}
        </details>
      ))}
      <Attachments run={run} testId={test.id} />
    </div>
  );
}

function Row({
  test,
  run,
  max,
  analysis,
}: {
  test: TestResult;
  run: Run;
  max: number;
  analysis?: Analysis;
}) {
  const [open, setOpen] = useState(false);
  const { title, icon: Icon } = metrics[test.status];
  const retries = Math.max(0, test.attempts.length - 1, test.attempts.at(-1)?.retry ?? 0);
  return (
    <li>
      <button className="row result" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="min-w-0">
          <span className="block truncate font-semibold">{test.title}</span>
          <span className="source">
            <FileCode2 />
            <span className="truncate">{test.file}</span>
          </span>
        </span>
        <span className={`badge ${test.status}`}>
          <Icon />
          {title}
        </span>
        <span className="project">
          <Globe />
          {test.project}
        </span>
        <span className="time">
          <span className="track">
            <i style={{ width: `${(100 * test.duration) / max}%` }} />
          </span>
          {elapsed(test.duration)}
        </span>
        <span className="retry">{retries}</span>
        <ChevronRight className={`arrow ${open ? 'rotate-90' : ''}`} />
      </button>
      {open && <Details test={test} run={run} analysis={analysis} />}
    </li>
  );
}

export function Results({
  run,
  analyses,
  status,
  analyzing,
  analyzeError,
  onAnalyze,
  initialFilter,
}: {
  run: Run;
  analyses: Record<number, Analysis>;
  status?: AnalysisStatus;
  analyzing?: { current: number; total: number };
  analyzeError?: string;
  onAnalyze: () => void;
  initialFilter?: Filter;
}) {
  const { tests, artifacts } = run.report;
  const pending = tests.filter((test) => test.status === 'failed' || test.status === 'flaky').length;
  const [filter, setFilter] = useState<Filter>(initialFilter ?? 'all');
  const [query, setQuery] = useState('');
  const [longest, setLongest] = useState(false);
  const [page, setPage] = useState(0);
  const counts = useMemo(() => {
    const result: Counts = { all: tests.length, passed: 0, failed: 0, skipped: 0, flaky: 0 };
    for (const t of tests) result[t.status]++;
    return result;
  }, [tests]);
  const max = Math.max(1, ...tests.map((t) => t.duration));
  const search = query.trim().toLowerCase();
  const visible = tests.filter(
    (t) =>
      (filter === 'all' || filter === t.status) &&
      `${t.title} ${t.file} ${t.project} ${t.browser ?? ''}`.toLowerCase().includes(search),
  );
  if (longest) visible.sort((a, b) => b.duration - a.duration);
  const start = 25 * page;
  return (
    <>
      <Summary counts={counts} />
      <section className="panel analysisBar" aria-label="Failure investigation">
        <div>
          <h2>Failure investigation</h2>
          <p className="muted">
            {status?.mode === 'openai'
              ? `OpenAI mode · ${status.model}. Screenshots, traces and source code stay on this computer.`
              : 'Mock analysis is on. No API key is required, and screenshots, traces and source code are not sent anywhere.'}
          </p>
          {status?.warning && <p className="muted">{status.warning}</p>}
          {analyzeError && (
            <p className="error" role="alert">
              {analyzeError}
            </p>
          )}
        </div>
        <button className="primary" disabled={!pending || !!analyzing} onClick={onAnalyze}>
          {analyzing
            ? `Analyzing ${analyzing.current} of ${analyzing.total}`
            : pending
              ? `Analyze ${pending} failure${pending === 1 ? '' : 's'}`
              : 'No failures to analyze'}
        </button>
      </section>
      {!!artifacts.length && (
        <details className="panel p-5 mt-5">
          <summary>
            <Paperclip size={16} className="inline mr-2" />
            Run attachments ({artifacts.length})
          </summary>
          <Attachments run={run} />
        </details>
      )}
      <section className="panel mt-6 overflow-hidden" aria-label="Test results">
        <div className="toolbar">
          <h2>Test results</h2>
          <div className="tabs" aria-label="Status filters">
            {filters.map((key: Status | 'all') => (
              <button
                key={key}
                aria-pressed={key === filter}
                onClick={() => {
                  setFilter(key);
                  setPage(0);
                }}
              >
                {key === 'all' ? 'All' : metrics[key].title}
                <span>{counts[key]}</span>
              </button>
            ))}
          </div>
          <label className="search">
            <Search />
            <input
              placeholder="Search tests…"
              aria-label="Search tests"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
            />
            {query && (
              <button
                aria-label="Clear search"
                onClick={() => {
                  setQuery('');
                  setPage(0);
                }}
              >
                <X />
              </button>
            )}
          </label>
        </div>
        <div className="row columns">
          <span>Test name</span>
          <span>Status</span>
          <span>Project</span>
          <button
            aria-pressed={longest}
            onClick={() => {
              setLongest(!longest);
              setPage(0);
            }}
          >
            Duration <ArrowDownUp />
          </button>
          <span>Retries</span>
        </div>
        <ul>
          {visible.slice(start, start + 25).map((t) => (
            <Row key={t.id} test={t} run={run} max={max} analysis={analyses[t.id]} />
          ))}
        </ul>
        {!visible.length && (
          <div className="text-center p-10 muted">
            No matching tests.
            <button
              className="plain ml-2"
              onClick={() => {
                setQuery('');
                setFilter('all');
              }}
            >
              Clear filters
            </button>
          </div>
        )}
        {visible.length > 25 && (
          <div className="flex items-center justify-end gap-3 p-4">
            {start + 1}–{Math.min(visible.length, start + 25)} of {visible.length}
            <button className="plain" disabled={!page} onClick={() => setPage(page - 1)}>
              Previous
            </button>
            <button
              className="plain"
              disabled={start + 25 >= visible.length}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </div>
        )}
      </section>
    </>
  );
}
