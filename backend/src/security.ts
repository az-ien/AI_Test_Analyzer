import { stripVTControlCharacters } from 'node:util';

export class InputError extends Error {
  constructor(
    message: string,
    public status = 422,
  ) {
    super(message);
  }
}

export function text(buffer: Buffer): string {
  try {
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    if (!decoded.includes('\0')) return decoded;
  } catch {
    // Don't echo untrusted bytes in error responses.
  }
  throw new InputError('Expected a UTF-8 text file without binary data.');
}

export function redact(value: string, limit = 4096): string {
  return stripVTControlCharacters(value)
    .replace(
      /(\b(?:authorization|proxy-authorization|cookie|set-cookie)\b["']?\s*[:=]\s*)[^\r\n]*/gi,
      '$1[redacted]',
    )
    .replace(
      /(\b(?:password|passwd|pwd|[\w-]{0,64}token|api[-_]?key|secret|sessionid)\b["']?\s*[:=]\s*)(?:"[^"\r\n]*"|'[^'\r\n]*'|[^\s,;&]+)/gi,
      '$1[redacted]',
    )
    .replace(/\b(Bearer|Basic)\s+\S+/gi, '$1 [redacted]')
    .replace(/(https?:\/\/)[^/\s@]+@/gi, '$1[redacted]@')
    .replace(/\b(?:sk-|gh[pousr]_)[\w-]{12,}/g, '[redacted]')
    .slice(0, limit);
}

export function safeName(name: string): string {
  if (!name || name.length > 255 || /[\\/:<>\x00-\x1f]/.test(name) || /^\.{1,2}$/.test(name)) {
    throw new InputError('Use plain filenames without paths or control characters.');
  }
  return redact(name, 255);
}
