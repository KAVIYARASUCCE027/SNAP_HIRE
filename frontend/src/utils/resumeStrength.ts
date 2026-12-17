import type { ParsedResumeData, Resume } from '../api/resumeService';

export type ResumeArea = 'Skills' | 'Experience' | 'Education' | 'Projects' | 'Achievements';

export interface ResumeStrength {
  /** 0–100 */
  score: number;
  label: 'Strong' | 'Good' | 'Fair' | 'Basic';
  /** How complete each area of the resume is (0–100) — what the AI Career Insights radar plots. */
  areas: { subject: ResumeArea; value: number }[];
  /** Up to three short notes, strengths first, then the biggest gaps. */
  highlights: { ok: boolean; text: string }[];
}

const capped = (count: number, target: number): number => Math.round(Math.min(count / target, 1) * 100);

const distinctSkillCount = (data: ParsedResumeData): number =>
  new Set(
    [
      ...(data.skills ?? []),
      ...(data.programmingLanguages ?? []),
      ...(data.frameworks ?? []),
      ...(data.databases ?? []),
      ...(data.cloudTechnologies ?? []),
      ...(data.tools ?? []),
    ].map((skill) => skill.trim().toLowerCase()).filter(Boolean),
  ).size;

/**
 * A transparent completeness score for a parsed resume: it only measures which sections the
 * resume parser actually found (skills, experience, education, projects, certifications/
 * achievements, contact details) — it never guesses at quality. Returns null when there is no
 * parsed resume to assess (none uploaded, or parsing hasn't finished / failed).
 */
export const assessResume = (resume: Resume | null | undefined): ResumeStrength | null => {
  const data = resume?.parsedData;
  if (!data) return null;

  const skillCount = distinctSkillCount(data);
  const experienceCount = data.experience?.length ?? 0;
  const hasExperience = experienceCount > 0 || (data.yearsOfExperience ?? 0) > 0;
  const educationCount = data.education?.length ?? 0;
  const projectCount = data.projects?.length ?? 0;
  const achievementCount = (data.certifications?.length ?? 0) + (data.achievements?.length ?? 0);
  const contactCount = (data.email ? 1 : 0) + (data.phone ? 1 : 0);

  const areas: ResumeStrength['areas'] = [
    { subject: 'Skills', value: capped(skillCount, 12) },
    { subject: 'Experience', value: hasExperience ? capped(Math.max(experienceCount, 1), 2) : 0 },
    { subject: 'Education', value: educationCount > 0 ? 100 : 0 },
    { subject: 'Projects', value: capped(projectCount, 3) },
    { subject: 'Achievements', value: capped(achievementCount, 3) },
  ];
  const weights: Record<ResumeArea, number> = { Skills: 0.3, Experience: 0.25, Education: 0.15, Projects: 0.15, Achievements: 0.1 };
  const score = Math.round(
    areas.reduce((sum, area) => sum + area.value * weights[area.subject], 0) + (contactCount / 2) * 100 * 0.05,
  );

  const strengths: string[] = [];
  const gaps: string[] = [];
  (skillCount >= 8 ? strengths : gaps).push(skillCount >= 8 ? 'Good skill coverage' : 'Add more skills');
  (hasExperience ? strengths : gaps).push(hasExperience ? 'Work experience listed' : 'Add your work experience');
  (projectCount > 0 ? strengths : gaps).push(projectCount > 0 ? 'Projects included' : 'Add a few projects');
  (educationCount > 0 ? strengths : gaps).push(educationCount > 0 ? 'Education listed' : 'Add your education');
  if (achievementCount > 0) strengths.push('Certifications or achievements included');

  const label: ResumeStrength['label'] = score >= 80 ? 'Strong' : score >= 60 ? 'Good' : score >= 40 ? 'Fair' : 'Basic';
  const highlights = [
    ...strengths.map((text) => ({ ok: true, text })),
    ...gaps.map((text) => ({ ok: false, text })),
  ].slice(0, 3);

  return { score, label, areas, highlights };
};
