import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Activity, CalendarDays, FileJson2, FlaskConical, Moon, ShieldCheck, Sun, Timer } from 'lucide-react';
import type { Analysis, AnalysisStatus } from '../../shared/analysis';
import { Guide, UploadReport, type Run } from './Upload';
import { Results, elapsed } from './Results';
import '@fontsource-variable/inter';
import './style.css';

function App() {
  const [run, setRun] = useState<Run>();
  const [error, setError] = useState(false);
  const [version, setVersion] = useState(0);
  const [dark, setDark] = useState(localStorage.getItem('theme') === 'dark');
  const [status, setStatus] = useState<AnalysisStatus>();
  const [analyses, setAnalyses] = useState<Record<number, Analysis>>({});
  const [analyzing, setAnalyzing] = useState<{ current: number; total: number }>();
  const [analyzeError, setAnalyzeError] = useState('');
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
      <main className="wrap">
        <section className="intro">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1>Run overview</h1>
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
          <UploadReport
            onRun={(next) => {
              setRun(next);
              setAnalyses({});
              setAnalyzeError('');
              setVersion((v) => v + 1);
            }}
          />
        </section>
        {warnings?.map((w, i) => (
          <p key={i} className="error mb-2">
            {w}
          </p>
        ))}
        {run ? (
          <Results
            key={version}
            run={run}
            analyses={analyses}
            status={status}
            analyzing={analyzing}
            analyzeError={analyzeError}
            onAnalyze={analyzeFailures}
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
