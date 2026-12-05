import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth/current-user';
import {
  Bot,
  FileCode2,
  Cpu,
  ShieldAlert,
  Zap,
  Activity,
  ArrowRight,
  Check,
} from 'lucide-react';
import { PublicNavbar } from '@/components/landing/public-navbar';
import { PublicFooter } from '@/components/landing/public-footer';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const user = await getCurrentUser();
  if (user) redirect('/projects');

  return (
    <div className="min-h-screen bg-papaya_whip-900 text-deep_space_blue flex flex-col">
      <PublicNavbar />

      <main className="flex-1 mx-auto w-full max-w-6xl px-6 py-16 md:py-24">
        {/* Editorial Hero */}
        <div className="mx-auto max-w-4xl text-center">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-brick_red mb-4">
            Workspace Penyusunan Spesifikasi Produk
          </p>

          <h1 className="font-display text-[38px] sm:text-[56px] leading-[1.05] tracking-[-0.03em] text-deep_space_blue text-balance mb-6">
            Ubah ide produk menjadi dokumen PRD siap produksi.
          </h1>

          <p className="text-base sm:text-xl text-steel_blue-200 leading-[1.65] max-w-2xl mx-auto mb-10">
            Clasnet PRD membantu Product Manager, Founder, dan Developer menyusun spesifikasi produk 11 bab lengkap dengan skenario BDD, arsitektur AI/ML, dan sinkronisasi real-time.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link
              href="/projects"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-none border-2 border-deep_space_blue bg-deep_space_blue px-8 py-3.5 text-sm sm:text-base font-bold uppercase tracking-[0.06em] text-papaya_whip-900 hover:border-brick_red hover:bg-brick_red active:border-molten_lava active:bg-molten_lava transition-colors whitespace-nowrap"
            >
              Mulai Menyusun PRD
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/features"
              className="w-full sm:w-auto inline-flex items-center justify-center rounded-none border-2 border-deep_space_blue bg-transparent px-8 py-3.5 text-sm sm:text-base font-bold uppercase tracking-[0.06em] text-deep_space_blue hover:bg-deep_space_blue hover:text-papaya_whip-900 transition-colors whitespace-nowrap"
            >
              Pelajari Fitur
            </Link>
          </div>
        </div>

        {/* Workspace Preview Showcase */}
        <div className="mt-16 sm:mt-20 rounded-none border-2 border-deep_space_blue border-t-4 border-t-brick_red bg-papaya_whip-900">
          <div className="bg-deep_space_blue px-6 py-3 flex items-center justify-between gap-4 text-papaya_whip-900 border-b-2 border-deep_space_blue">
            <span className="font-mono text-xs uppercase tracking-[0.06em] text-steel_blue-800 truncate">
              Workspace · Aplikasi Kasir Kopi
            </span>
            <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-papaya_whip-400">
              Status: Tersimpan otomatis
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 divide-y-2 md:divide-y-0 md:divide-x-2 divide-deep_space_blue text-left">
            <div className="md:col-span-3 p-6 bg-papaya_whip-700 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-steel_blue-200 mb-3">
                Daftar Isi PRD
              </p>
              {[
                { num: '01', name: 'Executive Summary', active: true, done: true },
                { num: '02', name: 'Goals & Scope', active: false, done: true },
                { num: '03', name: 'Target Users', active: false, done: false },
                { num: '04', name: 'Functional Req (BDD)', active: false, done: false },
              ].map((sec) => (
                <div
                  key={sec.num}
                  className={`flex items-center justify-between rounded-none border-2 px-3 py-2 text-xs font-bold transition-colors ${
                    sec.active
                      ? 'border-deep_space_blue border-l-4 border-l-brick_red bg-deep_space_blue text-papaya_whip-900'
                      : 'border-transparent text-steel_blue-200 hover:border-steel_blue-700 hover:bg-papaya_whip'
                  }`}
                >
                  <span className="truncate">
                    <span className="font-mono mr-1.5 tabular-nums opacity-80">{sec.num}.</span>
                    {sec.name}
                  </span>
                  {sec.done && (
                    <Check
                      className={`h-3.5 w-3.5 shrink-0 ${
                        sec.active ? 'text-papaya_whip-400' : 'text-steel_blue'
                      }`}
                    />
                  )}
                </div>
              ))}
            </div>

            <div className="md:col-span-5 p-6 space-y-4 bg-papaya_whip-900">
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-brick_red">
                Bab 01 · Executive Summary
              </p>
              <h2 className="font-display text-2xl leading-[1.2] tracking-[-0.01em] text-deep_space_blue">
                Sistem POS &amp; Prediksi Stok Kedai Kopi
              </h2>
              <p className="text-sm text-steel_blue-200 leading-[1.6]">
                Platform point-of-sale ringan berbasis web yang terintegrasi dengan modul peramalan kebutuhan bahan baku harian agar cabang terhindar dari kehabisan stok saat jam sibuk.
              </p>
              <div className="rounded-none border-2 border-steel_blue-800 border-l-4 border-l-deep_space_blue bg-papaya_whip-700 p-4 font-mono text-xs leading-[1.6] text-deep_space_blue">
                Given kasir memproses pesanan espresso, When transaksi selesai, Then stok biji kopi berkurang otomatis.
              </div>
            </div>

            <div className="md:col-span-4 p-6 bg-papaya_whip-700 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-deep_space_blue flex items-center gap-2">
                  <Bot className="h-4 w-4 text-brick_red" />
                  Asisten Penyusun PRD
                </p>
                <div className="rounded-none border-2 border-steel_blue-700 bg-papaya_whip-900 p-4 text-sm text-deep_space_blue leading-[1.6]">
                  Draf Bab 1 sudah siap. Apakah Anda ingin saya lanjutkan menyusun Bab 2 (Goals &amp; Scope) dengan target MVP 6 minggu?
                </div>
              </div>
              <Link
                href="/projects"
                className="rounded-none border-2 border-deep_space_blue bg-deep_space_blue px-5 py-2.5 text-xs font-bold uppercase tracking-[0.06em] text-papaya_whip-900 hover:border-brick_red hover:bg-brick_red active:border-molten_lava active:bg-molten_lava transition-colors text-center"
              >
                Buka Contoh Workspace →
              </Link>
            </div>
          </div>
        </div>

        {/* Capabilities Grid */}
        <div id="modules" className="mt-24">
          <div className="mb-12 border-b-2 border-deep_space_blue pb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-brick_red mb-2">
                Arsitektur &amp; Kapabilitas
              </p>
              <h2 className="font-display text-[32px] sm:text-[38px] leading-[1.1] tracking-[-0.02em] text-deep_space_blue text-balance">
                Dirancang untuk alur kerja tim produk
              </h2>
            </div>
            <p className="text-sm text-steel_blue-200 max-w-sm leading-[1.6]">
              Dari klarifikasi ide mentah hingga ekspor dokumen siap presentasi dalam satu ruang kerja terstruktur.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              {
                num: '01',
                icon: <Bot className="w-5 h-5" />,
                title: 'Asisten AI Kontekstual',
                desc: 'Mengajukan pertanyaan klarifikasi tajam sebelum menyusun outline 11 bab yang terstruktur.',
              },
              {
                num: '02',
                icon: <FileCode2 className="w-5 h-5" />,
                title: 'Kompilasi Kriteria BDD',
                desc: 'Menghasilkan skenario Given-When-Then yang siap diturunkan menjadi automated test.',
              },
              {
                num: '03',
                icon: <Cpu className="w-5 h-5" />,
                title: 'Spesifikasi AI/ML',
                desc: 'Bab khusus berisi parameter model, metrik evaluasi akurasi, dan strategi fallback.',
              },
              {
                num: '04',
                icon: <ShieldAlert className="w-5 h-5" />,
                title: 'Tinjauan Risiko & Edge Case',
                desc: 'Mengidentifikasi celah logika bisnis dan potensi bottleneck teknis sejak awal.',
              },
              {
                num: '05',
                icon: <Zap className="w-5 h-5" />,
                title: 'Editor Rich-Text & Auto-Save',
                desc: 'Toolbar format lengkap dengan tabel, checklist tugas, serta penyimpanan otomatis.',
              },
              {
                num: '06',
                icon: <Activity className="w-5 h-5" />,
                title: 'Ekspor PDF Rapi',
                desc: 'Susun ulang seluruh bab menjadi dokumen siap cetak lengkap dengan halaman sampul.',
              },
            ].map((f) => (
              <div
                key={f.num}
                className="rounded-none border-2 border-steel_blue-800 bg-papaya_whip-800 p-6 hover:border-deep_space_blue transition-colors"
              >
                <div className="mb-5 flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-none border-2 border-deep_space_blue bg-papaya_whip-900 text-deep_space_blue">
                    {f.icon}
                  </div>
                  <span className="font-mono text-xs font-bold text-steel_blue-300 tabular-nums">
                    {f.num}.
                  </span>
                </div>
                <h3 className="font-display text-lg leading-[1.2] tracking-[-0.01em] mb-2 text-deep_space_blue">
                  {f.title}
                </h3>
                <p className="text-sm text-steel_blue-200 leading-[1.6]">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
