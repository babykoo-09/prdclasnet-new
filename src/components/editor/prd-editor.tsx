'use client';

import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import { Table, TableRow, TableCell, TableHeader } from '@tiptap/extension-table';
import Placeholder from '@tiptap/extension-placeholder';
import { useEditorStore } from '@/lib/stores/editor-store';
import { api } from '@/lib/api';
import { debounce } from 'lodash';
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { marked } from 'marked';
import {
  Bold,
  Italic,
  Code,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  CheckSquare,
  Quote,
  Table as TableIcon,
  Undo2,
  Redo2,
  Check,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface PrdEditorProps {
  projectId: string;
  sectionNumber: string;
  sectionTitle?: string;
  initialContent: string;
}

const parseContent = (content: string) => {
  if (!content) return '';
  if (content.trim().startsWith('<') && content.includes('</')) {
    return content;
  }
  return marked.parse(content, { async: false }) as string;
};

interface ToolbarBtnProps {
  active?: boolean;
  onClick: () => void;
  title: string;
  disabled?: boolean;
  children: React.ReactNode;
}

function ToolbarBtn({ active, onClick, title, disabled, children }: ToolbarBtnProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={title}
      className={cn(
        'inline-flex h-8 w-8 items-center justify-center rounded-none border-2 transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed',
        active
          ? 'border-deep_space_blue bg-deep_space_blue text-papaya_whip-900'
          : 'border-transparent text-deep_space_blue hover:border-deep_space_blue hover:bg-steel_blue-900'
      )}
    >
      {children}
    </button>
  );
}

export function PrdEditor({ projectId, sectionNumber, sectionTitle, initialContent }: PrdEditorProps) {
  const { setActiveSection } = useEditorStore();
  const queryClient = useQueryClient();
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'error'>('saved');
  const [, setEditorTick] = useState(0);

  const stateRef = useRef({ projectId, sectionNumber, sectionTitle });
  useEffect(() => {
    stateRef.current = { projectId, sectionNumber, sectionTitle };
  }, [projectId, sectionNumber, sectionTitle]);

  const saveContent = useRef(
    debounce(async (content: string, currentProjId: string, currentSecNum: string, currentTitle?: string) => {
      try {
        await api.sections.update(currentProjId, currentSecNum, {
          content_markdown: content,
          title: currentTitle || `Bab ${currentSecNum}`,
        });
        setSaveStatus('saved');
        queryClient.invalidateQueries({ queryKey: ['sections', currentProjId] });
      } catch (err: unknown) {
        console.error('Failed to auto-save section:', err);
        setSaveStatus('error');
        toast.error('Gagal menyimpan otomatis dokumen. Silakan periksa koneksi Anda.');
      }
    }, 900)
  ).current;

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4] },
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Table.configure({ resizable: true }),
      TableRow,
      TableCell,
      TableHeader,
      Placeholder.configure({
        placeholder: 'Mulai menulis spesifikasi bab ini, atau gunakan Asisten AI di panel kanan...',
      }),
    ],
    content: parseContent(initialContent),
    editorProps: {
      attributes: {
        class:
          'prose max-w-none prose-headings:font-display prose-headings:text-deep_space_blue prose-p:text-deep_space_blue prose-p:leading-[1.7] prose-strong:text-deep_space_blue-300 prose-code:font-mono prose-code:text-sm focus:outline-none min-h-[540px] px-6 py-6 sm:px-8 sm:py-8',
      },
    },
    onUpdate: ({ editor }) => {
      if (editor.isDestroyed) return;
      setEditorTick((t) => t + 1);
      setSaveStatus('saving');
      const content = editor.getHTML();
      const { projectId: currentProjId, sectionNumber: currentSecNum, sectionTitle: currentTitle } = stateRef.current;
      saveContent(content, currentProjId, currentSecNum, currentTitle);
    },
  });

  useEffect(() => {
    if (editor && initialContent) {
      const parsed = parseContent(initialContent);
      if (parsed !== editor.getHTML()) {
        editor.commands.setContent(parsed);
      }
    }
  }, [initialContent, editor]);

  useEffect(() => {
    const handleScrollToSection = (e: Event) => {
      const customEvent = e as CustomEvent;
      const { sectionNumber: approvedSecNum, content: approvedContent } = customEvent.detail;

      if (approvedSecNum === sectionNumber && editor) {
        editor.commands.setContent(parseContent(approvedContent));
        setEditorTick((t) => t + 1);
        setSaveStatus('saved');
      }
    };

    window.addEventListener('scroll-to-section', handleScrollToSection);
    return () => {
      window.removeEventListener('scroll-to-section', handleScrollToSection);
    };
  }, [sectionNumber, editor]);

  useEffect(() => {
    setActiveSection(sectionNumber);
  }, [sectionNumber, setActiveSection]);

  if (!editor) return null;

  const plainText = editor.getText().trim();
  const wordCount = plainText ? plainText.split(/\s+/).length : 0;

  return (
    <div className="rounded-none border-2 border-deep_space_blue bg-papaya_whip-900 overflow-hidden">
      {/* Top Document Bar & Formatting Toolbar */}
      <div className="border-b-2 border-deep_space_blue bg-papaya_whip-700 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-0.5">
          <ToolbarBtn
            onClick={() => editor.chain().focus().undo().run()}
            disabled={!editor.can().undo()}
            title="Urungkan (Undo)"
          >
            <Undo2 className="h-4 w-4" />
          </ToolbarBtn>
          <ToolbarBtn
            onClick={() => editor.chain().focus().redo().run()}
            disabled={!editor.can().redo()}
            title="Ulangi (Redo)"
          >
            <Redo2 className="h-4 w-4" />
          </ToolbarBtn>

          <div className="mx-1.5 h-5 w-[2px] bg-steel_blue-700" />

          <ToolbarBtn
            active={editor.isActive('heading', { level: 1 })}
            onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
            title="Heading 1"
          >
            <Heading1 className="h-4 w-4" />
          </ToolbarBtn>
          <ToolbarBtn
            active={editor.isActive('heading', { level: 2 })}
            onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
            title="Heading 2"
          >
            <Heading2 className="h-4 w-4" />
          </ToolbarBtn>
          <ToolbarBtn
            active={editor.isActive('heading', { level: 3 })}
            onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
            title="Heading 3"
          >
            <Heading3 className="h-4 w-4" />
          </ToolbarBtn>

          <div className="mx-1.5 h-5 w-[2px] bg-steel_blue-700" />

          <ToolbarBtn
            active={editor.isActive('bold')}
            onClick={() => editor.chain().focus().toggleBold().run()}
            title="Tebal (Bold)"
          >
            <Bold className="h-4 w-4" />
          </ToolbarBtn>
          <ToolbarBtn
            active={editor.isActive('italic')}
            onClick={() => editor.chain().focus().toggleItalic().run()}
            title="Miring (Italic)"
          >
            <Italic className="h-4 w-4" />
          </ToolbarBtn>
          <ToolbarBtn
            active={editor.isActive('code')}
            onClick={() => editor.chain().focus().toggleCode().run()}
            title="Kode Inline"
          >
            <Code className="h-4 w-4" />
          </ToolbarBtn>

          <div className="mx-1.5 h-5 w-[2px] bg-steel_blue-700" />

          <ToolbarBtn
            active={editor.isActive('bulletList')}
            onClick={() => editor.chain().focus().toggleBulletList().run()}
            title="Daftar Poin"
          >
            <List className="h-4 w-4" />
          </ToolbarBtn>
          <ToolbarBtn
            active={editor.isActive('orderedList')}
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
            title="Daftar Bernomor"
          >
            <ListOrdered className="h-4 w-4" />
          </ToolbarBtn>
          <ToolbarBtn
            active={editor.isActive('taskList')}
            onClick={() => editor.chain().focus().toggleTaskList().run()}
            title="Checklist Tugas"
          >
            <CheckSquare className="h-4 w-4" />
          </ToolbarBtn>
          <ToolbarBtn
            active={editor.isActive('blockquote')}
            onClick={() => editor.chain().focus().toggleBlockquote().run()}
            title="Kutipan"
          >
            <Quote className="h-4 w-4" />
          </ToolbarBtn>
          <ToolbarBtn
            onClick={() =>
              editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
            }
            title="Sisipkan Tabel 3×3"
          >
            <TableIcon className="h-4 w-4" />
          </ToolbarBtn>
        </div>

        {/* VoiceBox Sharp Status Chip */}
        <div className="flex items-center">
          {saveStatus === 'saving' && (
            <span className="inline-flex items-center gap-1.5 border-2 border-papaya_whip-200 bg-papaya_whip-500 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.06em] text-papaya_whip-100">
              <Loader2 className="h-3 w-3 animate-spin" />
              Menyimpan
            </span>
          )}
          {saveStatus === 'saved' && (
            <span className="inline-flex items-center gap-1 border-2 border-deep_space_blue bg-papaya_whip-900 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.06em] text-deep_space_blue">
              <Check className="h-3 w-3 text-steel_blue" />
              Tersimpan
            </span>
          )}
          {saveStatus === 'error' && (
            <span className="inline-flex items-center gap-1 border-2 border-brick_red bg-brick_red-900 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.06em] text-molten_lava">
              <AlertCircle className="h-3 w-3" />
              Gagal
            </span>
          )}
        </div>
      </div>

      {/* Document Content */}
      <EditorContent editor={editor} />

      {/* Quiet Footer Metadata Bar */}
      <div className="border-t-2 border-deep_space_blue bg-papaya_whip-700 px-6 py-2.5 flex items-center justify-between text-xs text-steel_blue-200">
        <span className="font-bold uppercase tracking-[0.06em] text-deep_space_blue">
          Bab {sectionNumber}
          {sectionTitle ? ` · ${sectionTitle}` : ''}
        </span>
        <span className="tabular-nums font-mono font-bold uppercase text-deep_space_blue">{wordCount} kata</span>
      </div>
    </div>
  );
}
