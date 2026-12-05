'use client';

import { Button } from '@/components/ui/button';
import { ListTodo, CheckCircle2 } from 'lucide-react';
import { useState } from 'react';

interface OutlineItem {
  section: string;
  title: string;
  subsections: string[];
}

interface OutlineViewerProps {
  outline: OutlineItem[];
  projectId: string;
  onApprove: () => void;
}

export function OutlineViewer({ outline, onApprove }: OutlineViewerProps) {
  const [approved, setApproved] = useState(false);

  const handleApprove = () => {
    setApproved(true);
    onApprove();
  };

  return (
    <div className="space-y-3.5 rounded-none bg-papaya_whip-900 p-4 border-2 border-deep_space_blue border-t-4 border-t-brick_red mt-2">
      <div className="rounded-none bg-steel_blue-900/70 border-2 border-deep_space_blue p-3 flex items-start gap-2.5">
        <CheckCircle2 className="w-4 h-4 text-deep_space_blue shrink-0 mt-0.5" />
        <div>
          <h4 className="text-xs font-bold uppercase tracking-[0.06em] text-deep_space_blue">
            Rancangan Outline PRD Selesai
          </h4>
          <p className="text-xs text-steel_blue-200 mt-0.5 leading-[1.6]">
            Struktur dokumen disusun berdasarkan konteks produk Anda.
          </p>
        </div>
      </div>

      <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
        {outline.map((item) => (
          <div
            key={item.section}
            className="p-3 rounded-none border-2 border-steel_blue-800 bg-papaya_whip-800"
          >
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-xs font-bold text-brick_red tabular-nums shrink-0">
                {item.section.padStart(2, '0')}.
              </span>
              <h5 className="font-bold text-xs sm:text-sm text-deep_space_blue">{item.title}</h5>
            </div>

            {item.subsections && item.subsections.length > 0 && (
              <ul className="mt-2 pl-5 space-y-1">
                {item.subsections.map((sub, i) => (
                  <li key={i} className="text-xs text-steel_blue-200 list-disc">
                    {sub}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>

      <Button
        onClick={handleApprove}
        disabled={approved}
        className="w-full flex items-center justify-center gap-2 cursor-pointer"
      >
        <ListTodo className="w-4 h-4" />
        {approved ? 'Menyiapkan Generasi Bab...' : 'Setujui & Mulai Tulis Bab'}
      </Button>
    </div>
  );
}
