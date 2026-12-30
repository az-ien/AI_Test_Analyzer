import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Activity,
  CalendarDays,
  FileJson2,
  FlaskConical,
  History as HistoryIcon,
  LayoutDashboard,
  Moon,
  SearchCheck,
  ShieldCheck,
  Sun,
  Timer,
  Upload,
} from 'lucide-react';
import type { Analysis, AnalysisStatus } from '../../shared/analysis';
import { Guide, UploadReport, type Run } from './Upload';
import { History } from './History';
import { Results, elapsed } from './Results';
import '@fontsource-variable/inter';
import './style.css';

const views = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'upload', label: 'Upload', icon: Upload },
  { id: 'analysis', label: 'Failure analysis', icon: SearchCheck },
  { id: 'history', label: 'History', icon: HistoryIcon },
] as const;
type View = (typeof views)[number]['id'];

function App() {
  const [run, setRun] = useState<Run>();
  const [error, setError] = useState(false);
  const [version, setVersion] = useState(0);
  const [dark, setDark] = useState(localStorage.getItem('theme') === 'dark');
  const [status, setStatus] = useState<AnalysisStatus>();
  const [analyses, setAnalyses] = useState<Record<number, Analysis>>({});
  const [analyzing, setAnalyzing] = useState<{ current: number; total: number }>();
  const [analyzeError, setAnalyzeError] = useState('');
  const [view, setView] = useState<View>('overview');
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('theme', dark ? 'dark' : 'light');
  }, [dark]);
  useEffect(() => {
    fetch('/api/example')
      .then(async (res) => {
        if (!res.ok) throw new Error();
        const report = await res.json();
        setRun((current) => current ?? { report, files: [], sample: true });
      })
      .catch(() => setError(true));
    fetch('/api/analysis')
      .then(async (res) => {
        if (res.ok) setStatus(await res.json());
      })
      .catch(() => undefined);
  }, []);
  function showRun(next: Run, analysesNext: Record<number, Analysis> = {}) {
    setRun(next);
    setAnalyses(analysesNext);
    setAnalyzeError('');
    setVersion((v) => v + 1);
    setView('overview');
  }
  async function openSaved(id: number) {
    const res = await fetch(`/api/runs/${id}`);
    const body = await res.json();
    if (!res.ok) return;
    showRun({ report: body.report, files: [], sample: false, runId: body.summary.id }, body.analyses);
  }
  async function analyzeFailures() {
    if (!run || analyzing) return;
    const targets = run.report.tests.filter((test) => test.status === 'failed' || test.status === 'flaky');
    setAnalyzeError('');
    setAnalyses({});
    try {
      for (const [index, test] of targets.entries()) {
        setAnalyzing({ current: index + 1, total: targets.length });
        const response = await fetch('/api/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            test,
            artifacts: run.report.artifacts.filter((artifact) => artifact.testId === test.id),
            runId: run.runId,
          }),
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body?.error ?? 'Could not analyze this failure.');
        setAnalyses((current) => ({ ...current, [test.id]: body }));
      }
    } catch (cause) {
      setAnalyzeError(cause instanceof Error ? cause.message : 'Could not analyze this failure.');
    } finally {
      setAnalyzing(undefined);
    }
  }
  const { name, startedAt, duration, warnings } = run?.report ?? {};
  return (
    <>
      <header>
        <div className="wrap flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="logo">
              <Activity size={23} strokeWidth={2.6} />
            </span>
            <span className="text-[21px] font-bold tracking-tight">TestLens</span>
            <span className="brandTag hidden md:block">AI Test Failure Analyzer</span>
          </div>
          <div className="flex items-center gap-2 sm:gap-4">
            <span className="local hidden sm:inline-flex">
              <ShieldCheck /> Local only
            </span>
            <Guide />
            <button
              className="iconButton"
              aria-label={dark ? 'Light theme' : 'Dark theme'}
              onClick={() => setDark(!dark)}
            >
              {dark ? <Sun /> : <Moon />}
            </button>
          </div>
        </div>
      </header>
      <nav className="wrap nav" aria-label="Dashboard views">
        {views.map(({ id, label, icon: Icon }) => (
          <button key={id} aria-pressed={view === id} onClick={() => setView(id)}>
            <Icon />
            {label}
          </button>
        ))}
      </nav>
      <main className="wrap">
        {view !== 'history' && (
          <section className="intro">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-3">
                <h1>
                  {view === 'analysis' ? 'Failure analysis' : view === 'upload' ? 'Upload results' : 'Run overview'}
                </h1>
                {run?.sample && (
                  <span className="sample">
                    <FlaskConical />
                    Sample report
                  </span>
                )}
              </div>
              {run && (
                <div className="metadata">
                  <span>
                    <FileJson2 />
                    <span className="truncate max-w-56">{name}</span>
                  </span>
                  {startedAt && (
                    <span>
                      <CalendarDays />
                      {new Date(startedAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}
                    </span>
                  )}
                  <span>
                    <Timer />
                    {elapsed(duration ?? 0)}
                  </span>
                </div>
              )}
            </div>
            <UploadReport onRun={(next) => showRun(next)} />
          </section>
        )}
        {view === 'history' && (
          <section className="intro">
            <h1>History</h1>
          </section>
        )}
        {view === 'upload' && (
          <section className="panel p-5 mb-5">
            <h2>Upload a Playwright report</h2>
            <p className="muted mt-2">
              Choose one JSON report and optional screenshots, logs or traces. The parsed run is saved to local
              history.
            </p>
          </section>
        )}
        {warnings?.map((w, i) => (
          <p key={i} className="error mb-2">
            {w}
          </p>
        ))}
        {view === 'history' ? (
          <History onOpen={openSaved} />
        ) : run ? (
          <Results
            key={`${version}-${view}`}
            run={run}
            analyses={analyses}
            status={status}
            analyzing={analyzing}
            analyzeError={analyzeError}
            onAnalyze={analyzeFailures}
            initialFilter={view === 'analysis' ? 'failed' : 'all'}
          />
        ) : (
          <div className="panel p-8" role="status">
            {error ? 'Could not load the example. Check that the local API is running.' : 'Loading report…'}
          </div>
        )}
      </main>
    </>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
