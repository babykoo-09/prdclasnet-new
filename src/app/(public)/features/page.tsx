import Link from 'next/link';
import { Bot, Cpu, ShieldAlert, Code2, ArrowRight } from 'lucide-react';

export default function FeaturesPage() {
  const features = [
    {
      num: '01',
      icon: <Bot className="h-5 w-5 text-deep_space_blue" />,
      title: 'Orkestrator AI Kontekstual',
      desc: 'Lebih dari sekadar chatbot tanya-jawab. Orkestrator merancang arsitektur dokumen secara utuh, mengajukan pertanyaan klarifikasi jika ide masih mentah, dan menyusun draf per bab secara bertahap.',
    },
    {
      num: '02',
      icon: <Code2 className="h-5 w-5 text-deep_space_blue" />,
      title: 'Kriteria Acceptance Berbasis BDD',
      desc: 'Untuk tim developer dan QA, sistem otomatis menyusun skenario Given-When-Then pada Bab Functional Requirements sehingga siap diturunkan menjadi automated test.',
    },
    {
      num: '03',
      icon: <Cpu className="h-5 w-5 text-deep_space_blue" />,
      title: 'Spesifikasi Khusus AI/ML',
      desc: 'Untuk produk berbasis kecerdasan buatan, PRD otomatis dilengkapi Bab 6 yang mencakup parameter model, metrik evaluasi akurasi, dan strategi fallback.',
    },
    {
      num: '04',
      icon: <ShieldAlert className="h-5 w-5 text-deep_space_blue" />,
      title: 'Audit Kelayakan & Celah Risiko',
      desc: 'Bantu identifikasi celah keamanan, asumsi bisnis yang belum tervalidasi, serta potensi bottleneck teknis sebelum masuk ke tahap pengembangan.',
    },
  ];

  const stack = [
    'Next.js App Router',
    'TypeScript Strict',
    'Supabase PostgreSQL & RLS',
    'TipTap Rich-Text Editor',
    'Vercel AI SDK',
    'Tailwind CSS v4',
  ];

  return (
    <div className="mx-auto max-w-5xl px-6 py-16">
      <div className="mb-14 border-b-2 border-deep_space_blue pb-10">
        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-brick_red mb-3">
          Kapabilitas Sistem
        </p>
        <h1 className="font-display text-[38px] sm:text-[52px] leading-[1.08] tracking-[-0.03em] text-deep_space_blue text-balance mb-5">
          Fitur yang dirancang untuk dokumen produk siap produksi
        </h1>
        <p className="max-w-2xl text-base sm:text-xl text-steel_blue-200 leading-[1.65]">
          Arsitektur Clasnet PRD mengubah gagasan abstrak menjadi spesifikasi terstruktur yang dapat langsung dieksekusi oleh tim desain dan engineering.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {features.map((feature) => (
          <div
            key={feature.num}
            className="rounded-none border-2 border-steel_blue-800 bg-papaya_whip-800 p-7 hover:border-deep_space_blue transition-colors"
          >
            <div className="mb-5 flex items-center justify-between">
              <div className="flex h-10 w-10 items-center justify-center rounded-none border-2 border-deep_space_blue bg-papaya_whip-900">
                {feature.icon}
              </div>
              <span className="font-mono text-xs font-bold text-steel_blue-300 tabular-nums">
                {feature.num}.
              </span>
            </div>
            <h2 className="font-display text-2xl leading-[1.2] tracking-[-0.01em] text-deep_space_blue mb-2.5">{feature.title}</h2>
            <p className="text-sm text-steel_blue-200 leading-[1.6]">{feature.desc}</p>
          </div>
        ))}
      </div>

      <div className="mt-14 rounded-none border-2 border-deep_space_blue border-t-4 border-t-brick_red bg-deep_space_blue p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 text-papaya_whip-900">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-papaya_whip-400 mb-2">
            Fondasi Teknologi
          </p>
          <p className="font-mono text-xs sm:text-sm text-steel_blue-800 leading-[1.6]">
            {stack.join(' · ')}
          </p>
        </div>
        <Link
          href="/projects"
          className="inline-flex items-center gap-2 rounded-none border-2 border-brick_red bg-brick_red px-6 py-3 text-sm font-bold uppercase tracking-[0.06em] text-papaya_whip-900 hover:border-molten_lava hover:bg-molten_lava transition-colors whitespace-nowrap shrink-0"
        >
          Coba Workspace
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </div>
  );
}
