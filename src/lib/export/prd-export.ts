import {
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  TextRun,
} from 'docx';
import type { ProjectRecord, SectionRecord } from '@/lib/api';

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&ge;/g, '>=')
    .replace(/&le;/g, '<=');
}

export function htmlToPlainMarkdown(input: string): string {
  if (!input) return '';
  if (!input.trim().startsWith('<')) {
    return input.trim();
  }

  let md = input;
  md = md.replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, '\n# $1\n\n');
  md = md.replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, '\n## $1\n\n');
  md = md.replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, '\n### $1\n\n');
  md = md.replace(/<h4[^>]*>([\s\S]*?)<\/h4>/gi, '\n#### $1\n\n');
  md = md.replace(/<strong[^>]*>([\s\S]*?)<\/strong>/gi, '**$1**');
  md = md.replace(/<b[^>]*>([\s\S]*?)<\/b>/gi, '**$1**');
  md = md.replace(/<em[^>]*>([\s\S]*?)<\/em>/gi, '*$1*');
  md = md.replace(/<i[^>]*>([\s\S]*?)<\/i>/gi, '*$1*');
  md = md.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, '`$1`');
  md = md.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '- $1\n');
  md = md.replace(/<\/?(?:ul|ol|thead|tbody)[^>]*>/gi, '\n');
  md = md.replace(/<tr[^>]*>([\s\S]*?)<\/tr>/gi, (_, row: string) => {
    const cells = [...row.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((m) =>
      decodeHtmlEntities(m[1].replace(/<[^>]+>/g, '').trim())
    );
    return cells.length > 0 ? `| ${cells.join(' | ')} |\n` : '';
  });
  md = md.replace(/<\/?table[^>]*>/gi, '\n');
  md = md.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, '\n> $1\n\n');
  md = md.replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, '$1\n\n');
  md = md.replace(/<br\s*\/?>/gi, '\n');
  md = md.replace(/<[^>]+>/g, '');
  md = decodeHtmlEntities(md);
  return md.replace(/\n{3,}/g, '\n\n').trim();
}

function getSortedSections(
  sections: SectionRecord[],
  hasAiFeatures: boolean
): SectionRecord[] {
  return [...sections]
    .filter((s) => (hasAiFeatures ? true : s.section_number !== '6'))
    .filter((s) => s.content_markdown && s.content_markdown.trim().length > 0)
    .sort(
      (a, b) =>
        (parseInt(a.section_number.split('.')[0], 10) || 0) -
        (parseInt(b.section_number.split('.')[0], 10) || 0)
    );
}

export function slugifyFilename(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'clasnet-prd'
  );
}

export function buildPrdMarkdownDocument(
  project: ProjectRecord,
  sections: SectionRecord[]
): string {
  const sorted = getSortedSections(sections, project.has_ai_features);
  const header = [
    `# Product Requirements Document — ${project.name}`,
    '',
    `- **Domain:** ${project.domain}`,
    `- **Fitur AI/ML:** ${project.has_ai_features ? 'Aktif (11 Bab)' : 'Tidak Aktif (10 Bab)'}`,
    `- **Terakhir Diperbarui:** ${project.updated_at}`,
    '',
    project.description ? `> ${project.description}\n` : '',
    '---',
    '',
  ].join('\n');

  const body =
    sorted.length > 0
      ? sorted
          .map((sec) => htmlToPlainMarkdown(sec.content_markdown))
          .join('\n\n---\n\n')
      : '_Belum ada bab dokumen yang ditulis._';

  return `${header}${body}\n`;
}

export interface PrdJsonExportPayload {
  schemaVersion: '1.0';
  exportedAt: string;
  project: {
    id: string;
    name: string;
    description: string | null;
    domain: string;
    hasAiFeatures: boolean;
    status: string;
    createdAt: string;
    updatedAt: string;
  };
  sections: Array<{
    sectionNumber: string;
    title: string;
    status: string;
    markdown: string;
    html: string;
    updatedAt?: string;
  }>;
}

export function buildPrdJsonDocument(
  project: ProjectRecord,
  sections: SectionRecord[]
): PrdJsonExportPayload {
  const sorted = getSortedSections(sections, project.has_ai_features);
  return {
    schemaVersion: '1.0',
    exportedAt: new Date().toISOString(),
    project: {
      id: project.id,
      name: project.name,
      description: project.description,
      domain: project.domain,
      hasAiFeatures: project.has_ai_features,
      status: project.status,
      createdAt: project.created_at,
      updatedAt: project.updated_at,
    },
    sections: sorted.map((s) => ({
      sectionNumber: s.section_number,
      title: s.title || `Bab ${s.section_number}`,
      status: s.status || 'draft',
      markdown: htmlToPlainMarkdown(s.content_markdown),
      html: s.content_markdown,
      updatedAt: s.updated_at,
    })),
  };
}

export async function buildPrdDocxBlob(
  project: ProjectRecord,
  sections: SectionRecord[]
): Promise<Blob> {
  const sorted = getSortedSections(sections, project.has_ai_features);
  const children: Paragraph[] = [
    new Paragraph({
      heading: HeadingLevel.TITLE,
      children: [new TextRun({ text: project.name, bold: true })],
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: `Domain: ${project.domain} | AI/ML: ${project.has_ai_features ? 'Ya' : 'Tidak'}`,
          italics: true,
        }),
      ],
    }),
  ];

  if (project.description) {
    children.push(
      new Paragraph({
        spacing: { before: 120, after: 240 },
        children: [new TextRun(project.description)],
      })
    );
  }

  for (const sec of sorted) {
    const mdLines = htmlToPlainMarkdown(sec.content_markdown).split('\n');
    for (const rawLine of mdLines) {
      const line = rawLine.trim();
      if (!line) continue;

      if (line.startsWith('# ')) {
        children.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_1,
            spacing: { before: 260, after: 120 },
            children: [new TextRun({ text: line.slice(2).replace(/\*\*/g, ''), bold: true })],
          })
        );
      } else if (line.startsWith('## ')) {
        children.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            spacing: { before: 200, after: 100 },
            children: [new TextRun({ text: line.slice(3).replace(/\*\*/g, ''), bold: true })],
          })
        );
      } else if (line.startsWith('### ')) {
        children.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_3,
            spacing: { before: 140, after: 80 },
            children: [new TextRun({ text: line.slice(4).replace(/\*\*/g, ''), bold: true })],
          })
        );
      } else if (line.startsWith('- ')) {
        children.push(
          new Paragraph({
            bullet: { level: 0 },
            children: [new TextRun(line.slice(2).replace(/\*\*/g, ''))],
          })
        );
      } else {
        children.push(
          new Paragraph({
            spacing: { after: 100 },
            children: [new TextRun(line.replace(/\*\*/g, ''))],
          })
        );
      }
    }
  }

  const doc = new Document({
    sections: [{ children }],
  });

  return Packer.toBlob(doc);
}

export function triggerFileDownload(
  content: Blob | string,
  filename: string,
  mimeType = 'text/plain;charset=utf-8'
): void {
  const blob =
    content instanceof Blob ? content : new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
