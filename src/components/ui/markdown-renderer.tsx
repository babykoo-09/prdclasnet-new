'use client';

import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { cn } from '@/lib/utils';

interface MarkdownRendererProps {
  content: string;
  className?: string;
}

const VOICEBOX_PROSE_CLASS =
  'prose prose-sm max-w-none text-deep_space_blue leading-relaxed ' +
  'prose-headings:font-display prose-headings:text-deep_space_blue prose-headings:tracking-tight ' +
  'prose-p:text-deep_space_blue prose-strong:text-deep_space_blue-300 ' +
  'prose-a:text-deep_space_blue prose-a:underline prose-a:decoration-2 prose-a:underline-offset-2 hover:prose-a:text-brick_red ' +
  'prose-blockquote:border-l-4 prose-blockquote:border-brick_red prose-blockquote:bg-papaya_whip-700 prose-blockquote:rounded-none prose-blockquote:py-2 prose-blockquote:px-4 prose-blockquote:text-deep_space_blue prose-blockquote:italic ' +
  'prose-code:font-mono prose-code:text-deep_space_blue prose-code:bg-papaya_whip-700 prose-code:rounded-none prose-code:px-1 prose-code:py-0.5 prose-code:before:content-none prose-code:after:content-none ' +
  'prose-pre:bg-deep_space_blue prose-pre:text-papaya_whip-900 prose-pre:rounded-none prose-pre:border-2 prose-pre:border-deep_space_blue prose-pre:p-4 prose-pre:overflow-x-auto ' +
  '[&_pre_code]:bg-transparent [&_pre_code]:text-inherit [&_pre_code]:p-0 [&_pre_code]:border-0 [&_pre_code]:font-normal ' +
  'prose-table:border-2 prose-table:border-deep_space_blue prose-th:border prose-th:border-deep_space_blue prose-th:bg-papaya_whip prose-th:text-deep_space_blue prose-th:p-2 prose-td:border prose-td:border-steel_blue-700 prose-td:p-2';

export function MarkdownRenderer({ content, className }: MarkdownRendererProps) {
  const isHtml = content && content.trim().startsWith('<') && content.includes('</');
  const mergedClass = cn(VOICEBOX_PROSE_CLASS, className);

  if (isHtml) {
    return (
      <div
        className={mergedClass}
        dangerouslySetInnerHTML={{ __html: content }}
      />
    );
  }

  return (
    <div className={mergedClass}>
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
    </div>
  );
}
