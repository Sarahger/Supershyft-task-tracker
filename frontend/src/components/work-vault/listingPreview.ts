import type { WorkVaultFileKind, WorkVaultResource } from '../../types';

export type ListingPreviewKind =
  | 'image'
  | 'video'
  | 'pdf'
  | 'text'
  | 'csv'
  | 'docx'
  | 'xlsx'
  | 'pptx'
  | 'none';

export type ListingPreview =
  | { type: 'pdf'; src: string }
  | { type: 'text'; text: string; variant: 'doc' | 'code' | 'slide' }
  | { type: 'sheet'; rows: string[][] };

const MAX_PREVIEW_BYTES = 25 * 1024 * 1024;
const MAX_PARALLEL = 2;

const TEXT_EXTENSIONS = new Set([
  '.txt', '.md', '.rtf', '.json', '.xml', '.yml', '.yaml', '.html', '.css',
  '.js', '.ts', '.tsx', '.jsx', '.py', '.sql',
]);

let running = 0;
const waiters: Array<() => void> = [];
const cache = new Map<string, ListingPreview | null>();
const jobs = new Map<string, Promise<ListingPreview | null>>();

function extensionOf(filename?: string | null) {
  const name = (filename || '').toLowerCase();
  const dot = name.lastIndexOf('.');
  return dot >= 0 ? name.slice(dot) : '';
}

export function listingPreviewKind(resource: WorkVaultResource): ListingPreviewKind {
  if (resource.resource_type !== 'file') return 'none';
  const ext = extensionOf(resource.filename);
  const mime = (resource.mime_type || '').toLowerCase();
  let kind: ListingPreviewKind = 'none';

  if (resource.file_kind === 'image' || mime.startsWith('image/')) kind = 'image';
  else if (resource.file_kind === 'video' || mime.startsWith('video/')) kind = 'video';
  else if (resource.file_kind === 'pdf' || mime.includes('pdf') || ext === '.pdf') kind = 'pdf';
  else if (ext === '.docx' || mime.includes('wordprocessingml')) kind = 'docx';
  else if (ext === '.xlsx' || mime.includes('spreadsheetml')) kind = 'xlsx';
  else if (ext === '.pptx' || mime.includes('presentationml')) kind = 'pptx';
  else if (ext === '.csv' || mime.includes('csv')) kind = 'csv';
  else if (ext === '.doc' || ext === '.xls' || ext === '.ppt' || mime === 'application/msword') kind = 'none';
  else if (
    resource.file_kind === 'code'
    || resource.file_kind === 'document'
    || mime.startsWith('text/')
    || mime === 'application/json'
    || TEXT_EXTENSIONS.has(ext)
  ) kind = 'text';

  if (
    kind !== 'image'
    && kind !== 'video'
    && kind !== 'none'
    && resource.file_size
    && resource.file_size > MAX_PREVIEW_BYTES
  ) {
    return 'none';
  }
  return kind;
}

function acquire() {
  if (running < MAX_PARALLEL) {
    running += 1;
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    waiters.push(() => {
      running += 1;
      resolve();
    });
  });
}

function release() {
  running -= 1;
  const next = waiters.shift();
  if (next) next();
}

export function withPreviewSlot<T>(task: () => Promise<T>): Promise<T> {
  return acquire().then(task).finally(release);
}

function remember(key: string, value: ListingPreview | null) {
  if (cache.size >= 80) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(key, value);
}

export function peekListingPreview(key: string): ListingPreview | null | undefined {
  if (!cache.has(key)) return undefined;
  return cache.get(key) ?? null;
}

export function loadListingPreview(
  key: string,
  produce: () => Promise<ListingPreview | null>,
): Promise<ListingPreview | null> {
  if (cache.has(key)) return Promise.resolve(cache.get(key) ?? null);
  const pending = jobs.get(key);
  if (pending) return pending;
  const job = withPreviewSlot(async () => {
    if (cache.has(key)) return cache.get(key) ?? null;
    const result = await produce();
    remember(key, result);
    return result;
  }).catch(() => null).finally(() => {
    jobs.delete(key);
  });
  jobs.set(key, job);
  return job;
}

let pdfjsPromise: Promise<typeof import('pdfjs-dist')> | null = null;

function loadPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const pdfjs = await import('pdfjs-dist');
      const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
      return pdfjs;
    })();
  }
  return pdfjsPromise;
}

async function pdfFirstPage(blob: Blob): Promise<string | null> {
  const pdfjs = await loadPdfjs();
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) });
  try {
    const pdf = await loadingTask.promise;
    const page = await pdf.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: 360 / base.width });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(viewport.width));
    canvas.height = Math.max(1, Math.ceil(viewport.height));
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: context, viewport }).promise;
    return canvas.toDataURL('image/jpeg', 0.72);
  } finally {
    await loadingTask.destroy();
  }
}

function decodeXml(value: string) {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
}

function findEocd(bytes: Uint8Array) {
  const start = Math.max(0, bytes.length - (22 + 0xffff));
  for (let i = bytes.length - 22; i >= start; i -= 1) {
    if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) {
      return i;
    }
  }
  return -1;
}

interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  localOffset: number;
}

function readCentralDirectory(bytes: Uint8Array): ZipEntry[] {
  const eocd = findEocd(bytes);
  if (eocd < 0) return [];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint16(eocd + 10, true);
  const offsetCd = view.getUint32(eocd + 16, true);
  if (offsetCd === 0xffffffff) return [];
  const entries: ZipEntry[] = [];
  let offset = offsetCd;
  const decoder = new TextDecoder();
  for (let i = 0; i < count && offset + 46 <= bytes.length; i += 1) {
    if (view.getUint32(offset, true) !== 0x02014b50) break;
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLen));
    if (compressedSize !== 0xffffffff && localOffset !== 0xffffffff) {
      entries.push({ name, method, compressedSize, localOffset });
    }
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

async function inflateEntry(bytes: Uint8Array, entry: ZipEntry) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (entry.localOffset + 30 > bytes.length) return null;
  if (view.getUint32(entry.localOffset, true) !== 0x04034b50) return null;
  const nameLen = view.getUint16(entry.localOffset + 26, true);
  const extraLen = view.getUint16(entry.localOffset + 28, true);
  const dataStart = entry.localOffset + 30 + nameLen + extraLen;
  const compressed = bytes.subarray(dataStart, dataStart + entry.compressedSize);
  if (entry.method === 0) return new TextDecoder().decode(compressed);
  if (entry.method !== 8 || typeof DecompressionStream === 'undefined') return null;
  const stream = new Blob([compressed.slice()]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const raw = new Uint8Array(await new Response(stream).arrayBuffer());
  return new TextDecoder().decode(raw);
}

async function readZipText(buffer: ArrayBuffer, pick: (names: string[]) => string[]) {
  const bytes = new Uint8Array(buffer);
  const entries = readCentralDirectory(bytes);
  const wanted = new Set(pick(entries.map((entry) => entry.name)));
  const out = new Map<string, string>();
  for (const entry of entries) {
    if (!wanted.has(entry.name)) continue;
    const text = await inflateEntry(bytes, entry);
    if (text != null) out.set(entry.name, text);
  }
  return out;
}

function docxText(xml: string) {
  return xml
    .split(/<w:p[\s>]/)
    .slice(1)
    .map((chunk) => [...chunk.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g)].map((match) => decodeXml(match[1])).join(''))
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n')
    .slice(0, 900);
}

function pptxText(xml: string) {
  return [...xml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)]
    .map((match) => decodeXml(match[1]).trim())
    .filter(Boolean)
    .join('\n')
    .slice(0, 700);
}

function sharedStrings(xml: string) {
  return xml.split(/<si[>\s]/).slice(1).map((chunk) => (
    [...chunk.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((match) => decodeXml(match[1])).join('')
  ));
}

function sheetRows(xml: string, strings: string[]) {
  const rows: string[][] = [];
  for (const chunk of xml.split(/<row[\s>]/).slice(1, 11)) {
    const cells: string[] = [];
    for (const match of chunk.matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
      if (cells.length >= 5) break;
      const attrs = match[1];
      const body = match[2];
      const type = /t="([^"]+)"/.exec(attrs)?.[1] || '';
      const value = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? '';
      const inline = /<t[^>]*>([\s\S]*?)<\/t>/.exec(body)?.[1];
      if (type === 's') cells.push(strings[Number(value)] || '');
      else if (inline) cells.push(decodeXml(inline));
      else cells.push(decodeXml(value));
    }
    if (cells.some((cell) => cell.trim())) rows.push(cells);
    if (rows.length >= 8) break;
  }
  return rows;
}

function csvRows(text: string) {
  return text
    .split(/\r?\n/)
    .slice(0, 8)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.split(',').slice(0, 5).map((cell) => cell.trim().replace(/^"|"$/g, '')))
    .filter((row) => row.some(Boolean));
}

function rtfToPlain(raw: string) {
  return raw
    .replace(/\\par[d]?/g, '\n')
    .replace(/\\tab/g, '\t')
    .replace(/\\'[0-9a-f]{2}/gi, ' ')
    .replace(/\\[a-z]+-?\d* ?/gi, '')
    .replace(/[{}]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function textPreview(raw: string, fileKind?: WorkVaultFileKind): ListingPreview | null {
  const text = raw.replace(/\u0000/g, '').trim().slice(0, 900);
  if (!text) return null;
  return { type: 'text', text, variant: fileKind === 'code' ? 'code' : 'doc' };
}

export async function buildListingPreview(
  kind: Exclude<ListingPreviewKind, 'image' | 'video' | 'none'>,
  blob: Blob,
  meta: { filename?: string | null; fileKind?: WorkVaultFileKind },
): Promise<ListingPreview | null> {
  try {
    if (kind === 'pdf') {
      const src = await pdfFirstPage(blob);
      return src ? { type: 'pdf', src } : null;
    }
    if (kind === 'csv') {
      const rows = csvRows(await blob.slice(0, 8000).text());
      return rows.length ? { type: 'sheet', rows } : null;
    }
    if (kind === 'text') {
      const raw = await blob.slice(0, 8000).text();
      const ext = extensionOf(meta.filename);
      return textPreview(ext === '.rtf' ? rtfToPlain(raw) : raw, meta.fileKind);
    }
    const files = await readZipText(await blob.arrayBuffer(), (names) => {
      if (kind === 'docx') return names.includes('word/document.xml') ? ['word/document.xml'] : [];
      if (kind === 'pptx') {
        if (names.includes('ppt/slides/slide1.xml')) return ['ppt/slides/slide1.xml'];
        const slide = names.filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name)).sort()[0];
        return slide ? [slide] : [];
      }
      const chosen: string[] = [];
      if (names.includes('xl/sharedStrings.xml')) chosen.push('xl/sharedStrings.xml');
      if (names.includes('xl/worksheets/sheet1.xml')) chosen.push('xl/worksheets/sheet1.xml');
      else {
        const sheet = names.filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name)).sort()[0];
        if (sheet) chosen.push(sheet);
      }
      return chosen;
    });
    if (kind === 'docx') {
      const text = docxText(files.get('word/document.xml') || '');
      return text ? { type: 'text', text, variant: 'doc' } : null;
    }
    if (kind === 'pptx') {
      const text = [...files.values()].map(pptxText).find(Boolean) || '';
      return text ? { type: 'text', text, variant: 'slide' } : null;
    }
    const sheetName = [...files.keys()].find((name) => name.startsWith('xl/worksheets/'));
    const rows = sheetRows(sheetName ? files.get(sheetName) || '' : '', sharedStrings(files.get('xl/sharedStrings.xml') || ''));
    return rows.length ? { type: 'sheet', rows } : null;
  } catch {
    return null;
  }
}
