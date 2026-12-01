import { APPLICATION_FIELDS, type ApplicationKey, type ApplicationValues, type ValueSource } from '../../../data/applicationDetails';
import type { ParsedResume } from '../../types/resumeData';
import type { Profile } from '../../services/profileApi';
import { mergeDetails } from './detailSources';

export type EducationChoice = { id: string; school: string; degree: string; major: string; graduation: string; source: string };
export type ExperienceChoice = { id: string; jobTitle: string; employer: string; startDate: string; endDate: string; duties: string; current: boolean; source: string };
export type ApplicationDraft = {
  schema: 1; scope: string; values: ApplicationValues; sources: Partial<Record<ApplicationKey, ValueSource>>;
  education: EducationChoice[]; experience: ExperienceChoice[]; educationId: string; experienceId: string;
};
const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
export function monthFrom(text: string): string {
  const iso = text.trim().match(/^(\d{4})-(0[1-9]|1[0-2])$/);
  if (iso) return iso[0];
  const m = text.trim().match(/^([A-Za-z]+)\s+(\d{4})$/);
  if (!m) return '';
  const name = m[1]!.toLowerCase();
  const full = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  const index = full.includes(name) ? full.indexOf(name) : months.indexOf(name);
  return index < 0 ? '' : `${m[2]}-${String(index + 1).padStart(2, '0')}`;
}
/** Only explicit school and job header layouts are proposed; other layouts remain editable. */
export function extractApplicationRecords(resume: ParsedResume | null) {
  const education: EducationChoice[] = [];
  const experience: ExperienceChoice[] = [];
  for (const section of resume?.sections || []) {
    if (/^(education|academic background)$/i.test(section.heading)) {
      for (let i = 0; i < section.lines.length; i++) {
        const school = section.lines[i]!;
        if (!/\b(university|college|institute|school)\b/i.test(school) || /^(activities|coursework|honors|certifications):/i.test(school)) continue;
        const next = section.lines[i + 1] || '';
        const degreeMatch = next.match(/^(B\.?\s?S\.?|B\.?\s?A\.?|M\.?\s?S\.?|M\.?\s?A\.?|A\.?\s?S\.?|A\.?\s?A\.?|Bachelor(?:'s| of Science| of Arts)?|Master(?:'s| of Science| of Arts)?|Associate(?:'s)?)\s+(?:in\s+)?([^,;]+)(.*)$/i);
        if (!degreeMatch) continue;
        const date = degreeMatch[3]!.match(/\b(?:expected\s+)?([A-Za-z]+\s+\d{4}|\d{4}-(?:0[1-9]|1[0-2]))\b/i);
        education.push({ id: `edu-${education.length}`, school: school.split(',')[0]!.trim(), degree: degreeMatch[1]!, major: degreeMatch[2]!.trim(), graduation: monthFrom(date?.[1] || ''), source: `${school}\n${next}` });
      }
    }
    if (/^(experience|work experience|employment|work history|professional experience)$/i.test(section.heading)) {
      let current: ExperienceChoice | null = null;
      for (const line of section.lines) {
        const header = line.match(/^([^,]+),\s*([^,]+),\s*([A-Za-z]+\s+\d{4}|\d{4}(?:-\d{2})?)\s+[-–—]\s+([A-Za-z]+\s+\d{4}|\d{4}(?:-\d{2})?|Present|Current)$/i);
        if (header) {
          current = { id: `job-${experience.length}`, jobTitle: header[1]!.trim(), employer: header[2]!.trim(), startDate: monthFrom(header[3]!), endDate: monthFrom(header[4]!), duties: '', current: /^(present|current)$/i.test(header[4]!), source: line };
          experience.push(current);
        } else if (current) {
          // Ambiguous unrecognized header boundaries stop collection instead of merging jobs.
          if (/\b(?:19|20)\d{2}\s*[-–—]\s*(?:[A-Za-z]+\s+)?(?:present|current|(?:19|20)\d{2})/i.test(line)) { current = null; continue; }
          current.duties += `${current.duties ? '\n' : ''}${line}`;
          current.source += `\n${line}`;
        }
      }
    }
  }
  return { education, experience };
}
export function draftScope(account: string, resume: ParsedResume | null): string {
  return JSON.stringify([account, resume?.source.resumeId ?? null, resume?.source.parsedAt ?? null]);
}
export function newApplicationDraft(account: string, profile: Profile | null, resume: ParsedResume | null): ApplicationDraft {
  const merged = mergeDetails(profile, resume?.personalInfo || {});
  const records = extractApplicationRecords(resume);
  const draft: ApplicationDraft = { schema: 1, scope: draftScope(account, resume),
    values: { ...merged.details, skills: resume?.skills.join(', ') || '' },
    sources: { ...merged.sources, ...(resume?.skills.length ? { skills: 'resume' as const } : {}) },
    ...records, educationId: '', experienceId: '' };
  if (records.education.length === 1) chooseEducation(draft, records.education[0]!.id);
  if (records.experience.length === 1) chooseExperience(draft, records.experience[0]!.id);
  // Location only from the header, never from a school's or employer's address.
  const headers = resume?.sections.filter(s => /^header$/i.test(s.heading)).flatMap(s => s.lines) || [];
  const locations = headers.map(line => line.match(/(?:^|\|)\s*([A-Za-z][A-Za-z .'-]+),\s*([A-Z]{2})\s*$/)).filter(m => m !== null);
  if (locations.length === 1) {
    draft.values.city = locations[0]![1]!.trim(); draft.values.state = locations[0]![2]!;
    draft.sources.city = draft.sources.state = 'resume';
  }
  return draft;
}
export function chooseEducation(draft: ApplicationDraft, id: string) {
  draft.educationId = id;
  const record = draft.education.find(r => r.id === id);
  for (const key of ['school', 'degree', 'major', 'graduation'] as const) { draft.values[key] = record?.[key] || ''; draft.sources[key] = record ? 'resume' : 'user'; }
}
export function chooseExperience(draft: ApplicationDraft, id: string) {
  draft.experienceId = id;
  const record = draft.experience.find(r => r.id === id);
  for (const key of ['jobTitle', 'employer', 'startDate', 'endDate', 'duties'] as const) { draft.values[key] = record?.[key] || ''; draft.sources[key] = record ? 'resume' : 'user'; }
}
export function restoreApplicationDraft(raw: unknown, fresh: ApplicationDraft): ApplicationDraft {
  if (!raw || typeof raw !== 'object') return fresh;
  const saved = raw as ApplicationDraft;
  if (saved.schema !== 1 || saved.scope !== fresh.scope || !saved.values || !saved.sources) return fresh;
  // Restore only final editable strings, never trust stored record lists or approval state.
  for (const key of Object.keys(APPLICATION_FIELDS) as ApplicationKey[]) {
    const value = saved.values[key];
    if (typeof value === 'string' && value.length <= 12000 && Object.hasOwn(saved.sources, key)) {
      fresh.values[key] = value;
      fresh.sources[key] = ['profile', 'resume', 'user'].includes(saved.sources[key] || '') ? saved.sources[key] : 'user';
    }
  }
  fresh.educationId = fresh.education.some(r => r.id === saved.educationId) ? saved.educationId : '';
  fresh.experienceId = fresh.experience.some(r => r.id === saved.experienceId) ? saved.experienceId : '';
  return fresh;
}
