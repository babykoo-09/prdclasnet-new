import { FolderPlus, Bot, FileText, Printer } from 'lucide-react';

export default function DocsPage() {
  const sections = [
    {
      num: '01',
      icon: <FolderPlus className="h-5 w-5 text-deep_space_blue" />,
      title: 'Inisialisasi Ruang Proyek',
      intro: 'Langkah pertama adalah membuat ruang proyek untuk produk atau aplikasi yang sedang Anda rancang.',
      steps: [
        'Masuk ke dasbor workspace menggunakan akun Anda atau buka mode pratinjau lokal.',
        'Klik tombol Proyek Baru di kanan atas dasbor.',
        'Isi nama proyek, deskripsi ringkas, domain produk, serta tentukan apakah aplikasi memiliki fitur AI/ML.',
        'Sistem akan menyiapkan dokumen PRD dengan kerangka 10 hingga 11 bab otomatis.',
      ],
    },
    {
      num: '02',
      icon: <Bot className="h-5 w-5 text-deep_space_blue" />,
      title: 'Interaksi dengan Asisten AI',
      intro: 'Di sisi kanan halaman editor terdapat panel percakapan AI yang terhubung dengan konteks proyek Anda.',
      steps: [
        'Mulai dengan menuliskan gambaran kasar produk Anda, misalnya kebutuhan aplikasi kasir untuk kedai kopi.',
        'Jawab pertanyaan klarifikasi singkat yang diajukan asisten untuk memperjelas cakupan MVP.',
        'Tinjau rancangan outline 11 bab yang ditawarkan, lalu klik setujui untuk mulai menyusun isi tiap bab.',
      ],
    },
    {
      num: '03',
      icon: <FileText className="h-5 w-5 text-deep_space_blue" />,
      title: 'Penyuntingan Rich-Text & Auto-Save',
      intro: 'Setiap draf bab dapat dimasukkan langsung ke editor di panel tengah untuk disempurnakan bersama tim.',
      steps: [
        'Gunakan toolbar format di bagian atas editor untuk mengatur heading, daftar tugas, poin, maupun tabel.',
        'Perubahan Anda disimpan otomatis beberapa saat setelah Anda berhenti mengetik dengan indikator status tersimpan.',
        'Gunakan panel Daftar Isi di sisi kiri untuk berpindah antar bab dari Bab 1 hingga Bab 11.',
      ],
    },
    {
      num: '04',
      icon: <Printer className="h-5 w-5 text-deep_space_blue" />,
      title: 'Ekspor ke PDF',
      intro: 'Setelah seluruh bab selesai disusun dan direview, dokumen siap dibagikan dalam format PDF.',
      steps: [
        'Klik tombol Export PDF di bagian atas workspace atau di bawah panel Daftar Isi.',
        'Mode cetak otomatis menyembunyikan sidebar dan menyusun halaman sampul beserta seluruh isi bab.',
        'Pilih Simpan sebagai PDF (Save as PDF) pada dialog cetak browser Anda.',
      ],
    },
  ];

  return (
    <div className="mx-auto max-w-4xl px-6 py-16">
      <div className="mb-12 border-b-2 border-deep_space_blue pb-8">
        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-brick_red mb-3">
          Panduan Penggunaan
        </p>
        <h1 className="font-display text-[38px] sm:text-[52px] leading-[1.08] tracking-[-0.03em] text-deep_space_blue mb-4">
          Dokumentasi Clasnet PRD
        </h1>
        <p className="text-base sm:text-xl text-steel_blue-200 leading-[1.65]">
          Panduan ringkas menyusun, menyunting, dan mengekspor Product Requirements Document.
        </p>
      </div>

      <div className="space-y-6">
        {sections.map((sec) => (
          <section
            key={sec.num}
            className="rounded-none border-2 border-steel_blue-800 bg-papaya_whip-800 p-7 hover:border-deep_space_blue transition-colors"
          >
            <div className="flex items-center gap-4 mb-4">
              <div className="flex h-10 w-10 items-center justify-center rounded-none border-2 border-deep_space_blue bg-papaya_whip-900">
                {sec.icon}
              </div>
              <div>
                <span className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-brick_red">Langkah {sec.num}</span>
                <h2 className="font-display text-2xl leading-[1.2] tracking-[-0.01em] text-deep_space_blue">{sec.title}</h2>
              </div>
            </div>
            <p className="text-sm text-steel_blue-200 leading-[1.6] mb-4">{sec.intro}</p>
            <ul className="space-y-2.5 text-sm text-deep_space_blue border-t-2 border-steel_blue-800 pt-4">
              {sec.steps.map((step, i) => (
                <li key={i} className="flex items-start gap-3 leading-[1.6]">
                  <span className="mt-2 h-2 w-2 rounded-none bg-brick_red shrink-0" />
                  <span>{step}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
