export default function AboutPage() {
  return (
    <div className="mx-auto max-w-3xl px-6 py-16">
      <div className="mb-10 border-b-2 border-deep_space_blue pb-8">
        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-brick_red mb-3">
          Tentang Aplikasi
        </p>
        <h1 className="font-display text-[38px] sm:text-[52px] leading-[1.08] tracking-[-0.03em] text-deep_space_blue mb-4">
          Visi di balik Clasnet PRD
        </h1>
        <p className="text-base sm:text-xl text-steel_blue-200 leading-[1.65]">
          Menjembatani ide produk dengan spesifikasi teknis yang jelas, terukur, dan mudah disepakati tim.
        </p>
      </div>

      <div className="space-y-8 text-deep_space_blue leading-[1.7]">
        <p className="text-base">
          Proses pengembangan perangkat lunak sering kali melambat pada tahap paling awal:{' '}
          <strong>mendefinisikan dengan presisi apa yang sebenarnya perlu dibangun</strong>.
        </p>

        <div>
          <h2 className="font-display text-2xl leading-[1.2] tracking-[-0.01em] text-deep_space_blue mb-2">
            Tantangan Penulisan PRD Manual
          </h2>
          <p className="text-base text-steel_blue-200 leading-[1.7]">
            Product Requirements Document (PRD) menjadi jembatan utama antara kebutuhan bisnis dan eksekusi teknis engineer. Namun menyusun PRD yang lengkap secara manual sering memakan waktu berhari-hari dan berisiko melewatkan skenario edge case serta metrik keberhasilan.
          </p>
        </div>

        <div>
          <h2 className="font-display text-2xl leading-[1.2] tracking-[-0.01em] text-deep_space_blue mb-2">
            Pendekatan Clasnet PRD
          </h2>
          <p className="text-base text-steel_blue-200 leading-[1.7]">
            Clasnet PRD menggabungkan alur tanya-jawab terstruktur dengan editor dokumen rich-text yang tersinkronisasi ke Supabase, sehingga Product Manager, Founder, dan Developer dapat merumuskan dokumen spesifikasi teknis siap produksi jauh lebih cepat.
          </p>
        </div>

        <blockquote className="rounded-none border-2 border-steel_blue-800 border-l-4 border-l-brick_red bg-papaya_whip p-6 text-xl italic leading-[1.65] text-deep_space_blue">
          &ldquo;AI bukan pengganti peran Product Manager, melainkan alat bantu untuk memangkas pekerjaan administratif dokumentasi agar tim bisa lebih fokus pada strategi produk dan empati pengguna.&rdquo;
        </blockquote>

        <div className="border-t-2 border-deep_space_blue pt-6">
          <h2 className="font-display text-2xl leading-[1.2] tracking-[-0.01em] text-deep_space_blue mb-2">Pengembang</h2>
          <p className="text-base text-steel_blue-200 leading-[1.7]">
            Dikembangkan oleh <strong className="text-deep_space_blue">Arif Susilo</strong> (
            <a
              href="https://github.com/diskonnekted"
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono font-bold text-brick_red underline underline-offset-4 hover:text-molten_lava"
            >
              @diskonnekted
            </a>
            ) menggunakan Next.js, TypeScript, dan Supabase.
          </p>
        </div>
      </div>
    </div>
  );
}
