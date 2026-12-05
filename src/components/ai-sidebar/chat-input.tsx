'use client';

import { useState, useRef } from 'react';
import { Send } from 'lucide-react';

interface ChatInputProps {
  onSend: (message: string) => void;
  disabled?: boolean;
}

export function ChatInput({ onSend, disabled }: ChatInputProps) {
  const [text, setText] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const submitMessage = () => {
    if (!text.trim() || disabled) return;
    onSend(text.trim());
    setText('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitMessage();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitMessage();
    }
  };

  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setText(e.target.value);
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  };

  return (
    <form onSubmit={handleSubmit} className="flex items-end gap-2">
      <textarea
        ref={textareaRef}
        rows={1}
        value={text}
        onChange={handleInput}
        onKeyDown={handleKeyDown}
        disabled={disabled}
        placeholder="Tulis ide atau instruksi revisi... (Enter untuk kirim)"
        className="flex-1 resize-none rounded-none border-2 border-steel_blue-700 bg-papaya_whip-900 px-3 py-2.5 text-xs sm:text-sm text-deep_space_blue placeholder:text-steel_blue-500 focus:border-deep_space_blue focus:outline-none focus:shadow-[0_0_0_2px_#fffcf6,0_0_0_4px_#003049] disabled:opacity-50 max-h-32"
      />
      <button
        type="submit"
        disabled={!text.trim() || disabled}
        aria-label="Kirim pesan"
        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-none border-2 border-deep_space_blue bg-deep_space_blue text-papaya_whip-900 hover:border-brick_red hover:bg-brick_red active:border-molten_lava active:bg-molten_lava disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
      >
        <Send className="h-4 w-4" />
      </button>
    </form>
  );
}
