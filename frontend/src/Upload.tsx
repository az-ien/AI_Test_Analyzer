import * as Dialog from '@radix-ui/react-dialog';
import { useState, type ReactNode } from 'react';
import { BookOpen, CloudUpload, FileJson2, Paperclip, ShieldAlert, Upload, X } from 'lucide-react';
import { limits, type Report } from '../../shared/report';
import example from '../../examples/playwright.json';

export interface Run {
  report: Report;
  files: File[];
  sample: boolean;
  runId?: number;
}

export function Modal({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <Dialog.Portal>
      <Dialog.Overlay className="overlay" />
      <Dialog.Content className="dialog panel">
        <Dialog.Title className="text-xl font-semibold">{title}</Dialog.Title>
        <Dialog.Description className="muted mt-2 mb-5">{description}</Dialog.Description>
        <Dialog.Close className="iconButton absolute top-4 right-4" aria-label="Close">
          <X />
        </Dialog.Close>
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  );
}

export function Guide() {
  return (
    <Dialog.Root>
      <Dialog.Trigger className="plain" aria-label="Report guide">
        <BookOpen />
        <span className="hidden sm:inline">Report guide</span>
      </Dialog.Trigger>
      <Modal
        title="Report guide"
        description="Run your own Playwright tests, then bring the JSON report here."
      >
        <p>From your Playwright project in PowerShell:</p>
        <pre>{`$env:PLAYWRIGHT_JSON_OUTPUT_NAME = "run.json"\nnpx playwright test --reporter=json`}</pre>
        <p>
          Choose <b>Upload report</b> and select <b>run.json</b>. Optionally include screenshots, text logs or
          trace ZIPs. Files with ambiguous names stay under run attachments.
        </p>
        <p className="my-4">
          Uploaded runs are saved in a local SQLite history. The sample report is not stored.
        </p>
        <a
          className="primary"
          download="playwright.json"
          href={'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(example, null, 2))}
        >
          <FileJson2 /> Download example JSON
        </a>
      </Modal>
    </Dialog.Root>
  );
}

export function UploadReport({ onRun }: { onRun: (run: Run) => void }) {
  const [open, setOpen] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState('');
  const [drag, setDrag] = useState(false);
  const [progress, setProgress] = useState<number>();
  const busy = progress !== undefined;
  const report = files.find((f) => /\.json$/i.test(f.name));
  function changeOpen(next: boolean) {
    if (busy) return;
    setOpen(next);
    setError('');
    setFiles([]);
    setDrag(false);
  }
  function add(incoming: FileList | null) {
    if (!incoming?.length || busy) return;
    const next = [...files, ...incoming];
    if (next.some((f) => !/\.(json|png|jpe?g|txt|zip)$/i.test(f.name)))
      return setError('Choose JSON, PNG, JPEG, TXT or trace ZIP files.');
    if (next.filter((f) => /\.json$/i.test(f.name)).length > 1)
      return setError('Only one JSON report is supported. Remove the current report first.');
    if (next.some((f) => f.size > (/\.json$/i.test(f.name) ? limits.report : limits.artifact)))
      return setError('Reports must fit within 10 MiB and individual artifacts within 16 MiB.');
    if (
      next.filter((f) => !/\.json$/i.test(f.name)).length > limits.files ||
      next.reduce((n, f) => n + f.size, 0) >= limits.request
    )
      return setError('Select up to 30 artifacts and keep the upload under 48 MiB.');
    setError('');
    setFiles(next);
  }
  function upload() {
    if (!report || busy) return;
    const artifacts = files.filter((f) => f !== report);
    const data = new FormData();
    data.append('report', report);
    artifacts.forEach((f) => data.append('artifacts', f));
    const request = new XMLHttpRequest();
    request.open('POST', '/api/reports');
    request.responseType = 'json';
    request.timeout = 60000;
    request.upload.onprogress = (e) => {
      if (e.lengthComputable) setProgress(Math.round((100 * e.loaded) / e.total));
    };
    request.onload = () => {
      if (request.status !== 200 || !request.response?.tests) {
        setError(request.response?.error ?? 'Could not read this report. Check the local server.');
        return;
      }
      const { runId, ...report } = request.response;
      onRun({ report, files: artifacts, sample: false, runId });
      setOpen(false);
      setFiles([]);
    };
    request.onerror = request.ontimeout = () =>
      setError('Upload failed. Check the local server and try again.');
    request.onloadend = () => setProgress(undefined);
    setProgress(0);
    request.send(data);
  }
  return (
    <Dialog.Root open={open} onOpenChange={changeOpen}>
      <Dialog.Trigger className="primary">
        <Upload />
        Upload report
      </Dialog.Trigger>
      <Modal
        title="Upload report"
        description="Select one Playwright JSON report and optional failure artifacts."
      >
        <label
          className={`drop ${drag ? 'drag' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            add(e.dataTransfer.files);
          }}
        >
          <CloudUpload size={32} />
          <span>
            Drop files here or <b>browse files</b>
          </span>
          <small>JSON up to 10 MiB · PNG, JPEG, TXT or trace ZIP</small>
          <input
            className="sr-only"
            disabled={busy}
            aria-label="Report and artifacts"
            type="file"
            multiple
            accept=".json,.png,.jpg,.jpeg,.txt,.zip"
            onChange={(e) => {
              add(e.target.files);
              e.target.value = '';
            }}
          />
        </label>
        <div className="max-h-40 overflow-y-auto">
          {files.map((f, i) => (
            <div className="fileLine" key={i}>
              {f === report ? <FileJson2 /> : <Paperclip />}
              <span className="truncate">{f.name}</span>
              <button
                disabled={busy}
                className="iconButton ml-auto"
                aria-label={`Remove ${f.name}`}
                onClick={() => {
                  setFiles(files.filter((_, n) => n !== i));
                  setError('');
                }}
              >
                <X />
              </button>
            </div>
          ))}
        </div>
        {error && (
          <p role="alert" className="error mt-3">
            {error}
          </p>
        )}
        <div className="muted flex items-start gap-2 my-5 text-[13px]">
          <ShieldAlert className="shrink-0" size={18} />
          Artifacts may contain sensitive data. Review them first. Processing stays on this computer. The
          normalized report is saved locally; screenshot files are not kept after refresh.
        </div>
        <div className="flex justify-end gap-3">
          <Dialog.Close className="plain" disabled={busy}>
            Cancel
          </Dialog.Close>
          <button className="primary" disabled={busy || !report} onClick={upload}>
            {busy ? (progress === 100 ? 'Parsing…' : `Uploading ${progress}%`) : 'View results'}
          </button>
        </div>
      </Modal>
    </Dialog.Root>
  );
}
