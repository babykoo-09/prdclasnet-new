export const SECTION_TITLES: Record<string, string> = {
  '1': 'Executive Summary',
  '2': 'Goals & Scope',
  '3': 'Target Users',
  '4': 'Functional Requirements',
  '5': 'UX & User Flows',
  '6': 'AI/ML Requirements',
  '7': 'Non-Functional Requirements',
  '8': 'Technical Architecture',
  '9': 'Release Strategy',
  '10': 'Risks & Open Questions',
  '11': 'Appendix',
};

export function getExpectedChapterNumbers(hasAiFeatures: boolean): string[] {
  const chapters = ['1', '2', '3', '4', '5'];
  if (hasAiFeatures) chapters.push('6');
  chapters.push('7', '8', '9', '10', '11');
  return chapters;
}

export function stripHtmlAndMarkdown(content?: string | null): string {
  if (!content) return '';
  return content
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#*_`>|~-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isSectionContentMissingOrStub(content?: string | null): boolean {
  const plain = stripHtmlAndMarkdown(content);
  if (plain.length < 80) return true;
  if (/belum ada draf untuk bab ini/i.test(plain)) return true;
  return false;
}

export function isSectionContentShort(content?: string | null): boolean {
  const plain = stripHtmlAndMarkdown(content);
  return plain.length >= 80 && plain.length < 250;
}
