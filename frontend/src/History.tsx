import { useEffect, useState } from 'react';
import { categoryLabels } from '../../shared/analysis';
import type { HistoryOverview, RunComparison, RunSummary } from '../../shared/history';
import { elapsed } from './Results';

export function History({
  onOpen,
}: {
  onOpen: (id: number) => void;
}) {
  const [history, setHistory] = useState<HistoryOverview>();
  const [error, setError] = useState('');
  const [left, setLeft] = useState('');
  const [right, setRight] = useState('');
  const [comparison, setComparison] = useState<RunComparison>();
  useEffect(() => {
    fetch('/api/history')
      .then(async (res) => {
        if (!res.ok) throw new Error();
        const body = (await res.json()) as HistoryOverview;
        setHistory(body);
        setLeft(String(body.runs[1]?.id ?? body.runs[0]?.id ?? ''));
        setRight(String(body.runs[0]?.id ?? ''));
      })
      .catch(() => setError('Could not load saved history.'));
  }, []);
  async function compare() {
    if (!left || !right) return;
    const res = await fetch(`/api/compare?left=${left}&right=${right}`);
    const body = await res.json();
    if (!res.ok) return setError(body?.error ?? 'Could not compare those runs.');
    setError('');
    setComparison(body);
  }
  if (error && !history) return <div className="panel p-8">{error}</div>;
  if (!history) return <div className="panel p-8">Loading history…</div>;
  return (
    <>
      <section className="panel p-5" aria-label="Saved runs">
        <h2>Previous runs</h2>
        {!history.runs.length && <p className="muted mt-3">Upload a report to start a local history.</p>}
        <ul className="historyList">
          {history.runs.map((run) => (
            <li key={run.id}>
              <button className="plain historyRun" onClick={() => onOpen(run.id)}>
                <strong>
                  #{run.id} · {run.name}
                </strong>
                <span className="muted">
                  {new Date(run.createdAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}
                </span>
                <span>
                  {run.passRate}% · {run.failed} failed · {elapsed(run.duration)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section className="historyGrid">
        <Trend runs={history.runs} />
        <section className="panel p-5" aria-label="Frequently failing tests">
          <h2>Frequently failing tests</h2>
          {!history.frequentFailures.length && <p className="muted mt-3">No failed tests have been saved yet.</p>}
          <ul className="plainList">
            {history.frequentFailures.map((item) => (
              <li key={`${item.title}-${item.file}-${item.project}`}>
                <strong>{item.title}</strong>
                <span className="muted">
                  {item.file} · {item.project} · {item.count} run{item.count === 1 ? '' : 's'}
                </span>
              </li>
            ))}
          </ul>
        </section>
        <section className="panel p-5" aria-label="Recurring categories">
          <h2>Recurring categories</h2>
          {!history.recurringCategories.length && (
            <p className="muted mt-3">Analyze a saved run to record failure categories.</p>
          )}
          <ul className="plainList">
            {history.recurringCategories.map((item) => (
              <li key={item.category}>
                <strong>{categoryLabels[item.category]}</strong>
                <span className="muted">{item.count}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="panel p-5" aria-label="Previously identified issues">
          <h2>Previously identified issues</h2>
          {!history.previousIssues.length && <p className="muted mt-3">No saved diagnoses yet.</p>}
          <ul className="plainList">
            {history.previousIssues.map((item) => (
              <li key={`${item.runId}-${item.testId}`}>
                <strong>
                  {item.title} · {categoryLabels[item.category]}
                </strong>
                <span className="muted">{item.rootCause}</span>
              </li>
            ))}
          </ul>
        </section>
      </section>
      <section className="panel p-5 mt-5" aria-label="Run comparison">
        <h2>Compare runs</h2>
        <div className="compareBar">
          <label>
            Earlier run
            <select value={left} onChange={(e) => setLeft(e.target.value)}>
              {history.runs.map((run) => (
                <option key={run.id} value={run.id}>
                  #{run.id} · {run.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Later run
            <select value={right} onChange={(e) => setRight(e.target.value)}>
              {history.runs.map((run) => (
                <option key={run.id} value={run.id}>
                  #{run.id} · {run.name}
                </option>
              ))}
            </select>
          </label>
          <button className="primary" disabled={history.runs.length < 1} onClick={compare}>
            Compare
          </button>
        </div>
        {error && (
          <p className="error mt-3" role="alert">
            {error}
          </p>
        )}
        {comparison && (
          <div className="mt-4">
            <p>
              Pass rate {comparison.left.passRate}% → {comparison.right.passRate}% (
              {comparison.passRateDelta > 0 ? '+' : ''}
              {comparison.passRateDelta} points)
            </p>
            {!comparison.changes.length && <p className="muted">No status changes between these runs.</p>}
            <ul className="plainList">
              {comparison.changes.map((change) => (
                <li key={`${change.title}-${change.file}-${change.project}`}>
                  <strong>{change.title}</strong>
                  <span className="muted">
                    {change.left ?? 'absent'} → {change.right ?? 'absent'}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </>
  );
}

function Trend({ runs }: { runs: RunSummary[] }) {
  const points = [...runs].reverse().slice(-8);
  return (
    <section className="panel p-5" aria-label="Failure trends">
      <h2>Failure trends</h2>
      {!points.length && <p className="muted mt-3">Pass rates appear after the first saved run.</p>}
      <div className="trend">
        {points.map((run) => (
          <div key={run.id} className="trendItem">
            <i style={{ height: `${Math.max(8, run.passRate)}%` }} />
            <span>{run.passRate}%</span>
          </div>
        ))}
      </div>
    </section>
  );
}
