import type { ParsedResume, ResumeSection } from '../types/resumeData';
import { expandedAutofill } from '../features/autofill/expandedConfig';
import { applicationAccount } from '../utils/applicationIdentity';

// Frontend wrapper around the Data team's parser (data/pdfParser.ts and
// data/resumeContactExtractor.ts). It doesn't change their code; it adds the
// browser worker setup, DOCX handling and the provisional ParsedResume shape.

export type ParseFailureReason = 'docx' | 'scanned' | 'protected' | 'invalid' | 'unsupported' | 'error';

export type ParseOutcome =
  | { ok: true; resume: ParsedResume }
  | { ok: false; reason: ParseFailureReason; message: string };

const PDF = 'application/pdf';
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

let parserPromise: Promise<typeof import('../../data/pdfParser')> | null = null;

// pdf.js is large, so it loads on first use. In the browser it needs a worker URL.
function loadParser() {
  parserPromise ??= (async () => {
    const [pdfjs, worker, parser] = await Promise.all([
      import('pdfjs-dist/legacy/build/pdf.mjs'),
      import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
      import('../../data/pdfParser'),
    ]);
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    return parser;
  })();
  parserPromise.catch(() => { parserPromise = null; });
  return parserPromise;
}

/** Treats short ALL-CAPS lines ("EXPERIENCE", "SKILLS") as headings. Provisional. */
export function splitSections(lines: string[]): ResumeSection[] {
  const sections: ResumeSection[] = [];
  let current: ResumeSection = { heading: 'Header', lines: [] };
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const isHeading = line.length <= 40 && /[A-Z]/.test(line) && line === line.toUpperCase() && /^[A-Z &/,-]+$/.test(line);
    if (isHeading) {
      if (current.lines.length || current.heading !== 'Header') sections.push(current);
      current = { heading: line, lines: [] };
    } else {
      current.lines.push(line);
    }
  }
  if (current.lines.length || current.heading !== 'Header') sections.push(current);
  return sections;
}

function skillsFrom(sections: ResumeSection[]): string[] {
  const section = sections.find((s) => /^(TECHNICAL )?SKILLS\b/.test(s.heading));
  if (!section) return [];
  // PDFs wrap long lines ("AWS" / "Lambda, Linux"), so a line break only separates
  // items when the next line starts a new "Label:" group.
  const joined = section.lines.reduce((acc, line) => (acc ? `${acc}${/^[^,:]{1,30}:/.test(line) ? ', ' : ' '}${line}` : line), '');
  const items = joined.split(/[,;•|]/).map((s) => s.replace(/^[^:]{0,30}:\s*/, '').trim()).filter(Boolean);
  return [...new Set(items)].slice(0, 60);
}

function failure(reason: ParseFailureReason, message: string): ParseOutcome {
  return { ok: false, reason, message };
}

/** Never rejects: every problem comes back as `{ ok: false }` so callers can't break uploads. */
export async function parseResumeFile(
  file: Blob,
  info: { fileName: string; contentType: string; resumeId?: string | null },
): Promise<ParseOutcome> {
  try {
    const account = expandedAutofill ? await applicationAccount() : null;
    const result = await parse(file, info);
    if (result.ok && account) result.resume.source.applicationAccount = account;
    return result;
  } catch {
    return failure('error', 'Matchob couldn’t read this resume. It’s still saved in your Vault.');
  }
}

async function parse(
  file: Blob,
  info: { fileName: string; contentType: string; resumeId?: string | null },
): Promise<ParseOutcome> {
  if (info.contentType === DOCX) {
    return failure('docx', 'Matchob can’t read Word files yet, so this resume can’t be used for suggestions or autofill. It’s still saved in your Vault. Upload a PDF version to use those features.');
  }
  if (info.contentType !== PDF) {
    return failure('unsupported', 'Only PDF resumes can be read for suggestions and autofill.');
  }

  let pages;
  try {
    const parser = await loadParser();
    pages = await parser.extractPDFText(file);
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message.includes('no extractable text')) {
      return failure('scanned', 'This PDF looks like a scanned image, so Matchob can’t read its text. It’s still saved in your Vault, but suggestions and autofill won’t work with it. Export a text-based PDF from your editor and upload that instead.');
    }
    if (message.includes('password-protected')) return failure('protected', 'This PDF is password-protected, so Matchob can’t read it. Upload an unlocked copy.');
    if (message.includes('damaged or invalid')) return failure('invalid', 'This PDF appears to be damaged, so Matchob can’t read it.');
    return failure('error', 'Matchob couldn’t read this PDF. It’s still saved in your Vault.');
  }

  const { extractResumeContact } = await import('../../data/resumeContactExtractor');
  const lines = pages.flatMap((page) => page.lines);
  const sections = splitSections(lines);
  return {
    ok: true,
    resume: {
      schema: 'provisional-1',
      source: {
        resumeId: info.resumeId ?? null,
        fileName: info.fileName,
        contentType: info.contentType,
        parsedAt: new Date().toISOString(),
        pageCount: pages.length,
      },
      text: lines.join('\n'),
      personalInfo: extractResumeContact(pages),
      sections,
      education: [],
      experience: [],
      projects: [],
      skills: skillsFrom(sections),
    },
  };
}
