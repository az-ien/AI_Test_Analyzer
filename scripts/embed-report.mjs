import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const folder = process.argv[2] ?? 'playwright-report';
const path = join(folder, 'index.html');
let html = readFileSync(path, 'utf8');
if (html.includes('id="packed-attachments"')) process.exit(0);
const data = join(folder, 'data');
const files = Object.create(null);
if (existsSync(data)) {
  for (const name of readdirSync(data)) {
    files[name] = readFileSync(join(data, name)).toString('base64');
  }
}

// Keep the reporter's embedded results available after a browser "Save as".
html = html.replace(
  /document\.getElementById\([`'"]playwrightReportBase64[`'"]\)\??\.remove\(\)/g,
  'void 0',
);
const payload = JSON.stringify(files).replaceAll('<', '\\u003c');
const script = `<script id="packed-attachments">
(() => {
  const files = ${payload};
  function key(url) {
    const match = url?.match(/(?:^|\\/)data\\/([^?#/]+)(?:[?#].*)?$/);
    return match && Object.hasOwn(files, match[1]) ? match[1] : null;
  }
  function preview(img) {
    const name = key(img.getAttribute('src'));
    if (!name) return;
    const ext = name.split('.').pop();
    img.src = 'data:image/' + (ext === 'jpg' ? 'jpeg' : ext) + ';base64,' + files[name];
    img.dataset.packed = name;
  }
  new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'attributes') preview(record.target);
      for (const node of record.addedNodes) {
        if (node.tagName === 'IMG') preview(node);
        node.querySelectorAll?.('img').forEach(preview);
      }
    }
  }).observe(document.documentElement, {subtree:true, childList:true, attributeFilter:['src']});
  document.addEventListener('click', event => {
    const link = event.target.closest('a');
    const name = key(link?.getAttribute('href')) || event.target.dataset?.packed;
    if (!name || !Object.hasOwn(files, name)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const bytes = Uint8Array.from(atob(files[name]), ch => ch.charCodeAt(0));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes]));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }, true);
})();
</script>`;
writeFileSync(
  path,
  html.replace('</head>', () => script + '</head>'),
);
console.log(`Packed ${Object.keys(files).length} attachments in ${path}`);
