import type { ResumeContact } from '../../data/autofillTypes';

// ─────────────────────────────────────────────────────────────────────────────
// PROVISIONAL. The Data team's structured resume JSON (personal info, education,
// experience, projects, skills) is not in the repo yet. This is the frontend's
// placeholder so screens can be built. Replace it with the Data team's type when
// it lands, and keep field names in sync with theirs, not the other way round.
// ─────────────────────────────────────────────────────────────────────────────

export type ResumeEducation = { school: string; degree?: string; dates?: string; details: string[] };
export type ResumeExperience = { title: string; organization?: string; dates?: string; bullets: string[] };
export type ResumeProject = { name: string; dates?: string; bullets: string[] };

/** A heading found in the resume text and the lines under it. */
export type ResumeSection = { heading: string; lines: string[] };

export type ParsedResume = {
  /** PROVISIONAL schema version so stored copies can be discarded when the shape changes. */
  schema: 'provisional-1';
  source: { resumeId: string | null; fileName: string; contentType: string; parsedAt: string; pageCount: number; applicationAccount?: string };
  /** Full extracted text; this is what is sent to POST /suggestions as resumeText. */
  text: string;
  /** From data/resumeContactExtractor.ts (email, LinkedIn, GitHub only; ambiguous values are left out). */
  personalInfo: ResumeContact;
  /** Headings split by a simple frontend rule (see services/resumeParsing.ts). Not the Data team's parser. */
  sections: ResumeSection[];
  /** Structured fields: empty until the Data team's parser provides them. */
  education: ResumeEducation[];
  experience: ResumeExperience[];
  projects: ResumeProject[];
  skills: string[];
};
