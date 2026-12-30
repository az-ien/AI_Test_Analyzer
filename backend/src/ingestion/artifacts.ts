import { imageSize } from 'image-size';
import { fromBuffer, type Entry } from 'yauzl';
import type { Artifact, Report } from '../../../shared/report.js';
import { InputError, redact, safeName, text } from '../security.js';

// Only inspect the central directory. Never write, decompress or run any entries.
export function validateTrace(buffer: Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    const invalid = new InputError('Invalid or unsafe Playwright trace ZIP. Select the original trace.zip.');
    fromBuffer(buffer, { lazyEntries: true, strictFileNames: true }, (error, zip) => {
      if (error || !zip || zip.entryCount > 3000) return reject(invalid);
      let total = 0;
      let found = false;
      zip.on('error', () => reject(invalid));
      zip.on('entry', (entry: Entry) => {
        total += entry.uncompressedSize;
        const symlink = ((entry.externalFileAttributes >>> 16) & 0xf000) === 0xa000;
        if (
          symlink ||
          entry.isEncrypted() ||
          /[:\\\0]/.test(entry.fileName) ||
          entry.fileName.split('/').includes('..') ||
          entry.fileName.startsWith('/') ||
          total > 128 * 1024 * 1024 ||
          ![0, 8].includes(entry.compressionMethod)
        ) {
          zip.close();
          return reject(invalid);
        }
        if (entry.fileName.endsWith('.trace') && entry.uncompressedSize > 0) found = true;
        zip.readEntry();
      });
      zip.on('end', () => (found ? resolve() : reject(invalid)));
      zip.readEntry();
    });
  });
}

function validateImage(name: string, data: Buffer) {
  const png = /\.png$/i.test(name);
  const invalid = new InputError('Expected a PNG or JPEG screenshot up to 24 megapixels.');
  const trailer = Buffer.from(png ? '49454e44ae426082' : 'ffd9', 'hex');
  if (!data.subarray(-trailer.length).equals(trailer)) throw invalid;
  try {
    const { width, height, type } = imageSize(data);
    if (type !== (png ? 'png' : 'jpg') || !width || !height || width * height > 24000000) throw invalid;
  } catch {
    throw invalid;
  }
}

async function validate(file: Express.Multer.File): Promise<Artifact> {
  const name = safeName(file.originalname);
  const { buffer, size } = file;
  if (!size) throw new InputError('Remove empty attachments before uploading.');
  if (/\.txt$/i.test(name)) return { name, size, kind: 'log', preview: redact(text(buffer).slice(0, 16384)) };
  if (/\.zip$/i.test(name)) {
    await validateTrace(buffer);
    return { name, size, kind: 'trace' };
  }
  if (/\.(png|jpe?g)$/i.test(name)) {
    validateImage(name, buffer);
    return { name, size, kind: 'image' };
  }
  throw new InputError('Attachments must be PNG, JPEG, TXT or Playwright trace ZIP files.');
}

export async function addArtifacts(report: Report, files: Express.Multer.File[]) {
  const owners = new Map<string, Set<number>>();
  for (const test of report.tests) {
    for (const attempt of test.attempts) {
      for (const name of attempt.references) {
        const ids = owners.get(name) ?? new Set<number>();
        ids.add(test.id);
        owners.set(name, ids);
      }
    }
  }
  for (const file of files) {
    const artifact = await validate(file);
    const ids = owners.get(artifact.name);
    // Generic names like trace.zip often refer to several different tests.
    if (ids?.size === 1) artifact.testId = [...ids][0];
    report.artifacts.push(artifact);
  }
}
