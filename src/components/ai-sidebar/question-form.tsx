'use client';

import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Label } from '@/components/ui/label';

interface QuestionFormProps {
  questions: Array<{
    id: string;
    question: string;
    type: 'multiple_choice' | 'short_text';
    options: string[] | null;
  }>;
  projectId: string;
  onSubmitAnswers: (answers: Record<string, string>) => Promise<void> | void;
}

export function QuestionForm({ questions, onSubmitAnswers }: QuestionFormProps) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleFieldChange = (id: string, value: string) => {
    setValues((prev) => ({ ...prev, [id]: value }));
    if (value.trim()) {
      setErrors((prev) => {
        if (!prev[id]) return prev;
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    const nextErrors: Record<string, string> = {};
    const trimmedAnswers: Record<string, string> = {};

    for (const q of questions) {
      const val = (values[q.id] || '').trim();
      if (!val) {
        nextErrors[q.id] = 'Jawaban wajib diisi';
      } else {
        trimmedAnswers[q.id] = val;
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setIsSubmitting(true);
    try {
      await onSubmitAnswers(trimmedAnswers);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-4 rounded-none bg-papaya_whip-900 p-4 border-2 border-deep_space_blue border-t-4 border-t-brick_red mt-2"
    >
      <div className="border-b-2 border-steel_blue-800 pb-2.5">
        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-brick_red">
          Klarifikasi Detail Produk
        </p>
      </div>

      {questions.map((q) => {
        const value = values[q.id] || '';
        const fieldError = errors[q.id];

        return (
          <div
            key={q.id}
            className="space-y-2 border-b border-steel_blue-800 pb-4 last:border-0 last:pb-0"
          >
            <label className="block text-xs sm:text-sm font-bold text-deep_space_blue leading-[1.5]">
              {q.question}
            </label>

            {q.type === 'multiple_choice' ? (
              <RadioGroup
                value={value}
                onValueChange={(val) => handleFieldChange(q.id, val)}
                className="space-y-2 mt-2"
              >
                {q.options?.map((opt) => (
                  <div key={opt} className="flex items-center space-x-2">
                    <RadioGroupItem value={opt} id={`${q.id}-${opt}`} />
                    <Label
                      htmlFor={`${q.id}-${opt}`}
                      className="text-xs sm:text-sm font-normal normal-case tracking-normal cursor-pointer select-none text-deep_space_blue"
                    >
                      {opt}
                    </Label>
                  </div>
                ))}
              </RadioGroup>
            ) : (
              <Textarea
                value={value}
                onChange={(e) => handleFieldChange(q.id, e.target.value)}
                rows={2}
                className="w-full"
                placeholder="Tulis jawaban Anda di sini..."
              />
            )}

            {fieldError && (
              <p className="text-xs text-molten_lava font-bold">{fieldError}</p>
            )}
          </div>
        );
      })}

      <Button type="submit" disabled={isSubmitting} className="w-full cursor-pointer">
        {isSubmitting ? 'Mengirim...' : 'Kirim Jawaban'}
      </Button>
    </form>
  );
}
