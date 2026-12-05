export default function PrivacyPolicyPage() {
  return (
    <div className="mx-auto max-w-3xl px-6 py-16">
      <div className="mb-10 border-b-2 border-deep_space_blue pb-8">
        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-brick_red mb-3">Legal</p>
        <h1 className="font-display text-[38px] sm:text-[52px] leading-[1.08] tracking-[-0.03em] text-deep_space_blue mb-3">
          Kebijakan Privasi
        </h1>
        <p className="text-xs font-medium uppercase tracking-[0.04em] text-steel_blue-200">
          Pembaruan terakhir: {new Date().toLocaleDateString('id-ID', { dateStyle: 'long' })}
        </p>
      </div>

      <div className="space-y-8 text-base text-steel_blue-200 leading-[1.7]">
        <p className="text-deep_space_blue text-xl leading-[1.65]">
          Di Clasnet PRD, kami menghargai privasi dan keamanan dokumen ide produk Anda. Dokumen ini menjelaskan bagaimana data dikumpulkan, digunakan, dan dilindungi.
        </p>

        <section>
          <h2 className="font-display text-2xl leading-[1.2] tracking-[-0.01em] text-deep_space_blue mb-2">1. Data yang Dikumpulkan</h2>
          <ul className="list-disc list-inside space-y-2">
            <li><strong className="text-deep_space_blue">Informasi Akun:</strong> Alamat email dan nama profil saat Anda mendaftar atau masuk melalui OAuth GitHub.</li>
            <li><strong className="text-deep_space_blue">Data Proyek (PRD):</strong> Teks, struktur outline, serta perubahan bab PRD yang Anda simpan di editor.</li>
            <li><strong className="text-deep_space_blue">Interaksi Asisten AI:</strong> Prompt yang Anda kirimkan ke asisten AI untuk penyusunan atau penyempurnaan dokumen.</li>
          </ul>
        </section>

        <section>
          <h2 className="font-display text-2xl leading-[1.2] tracking-[-0.01em] text-deep_space_blue mb-2">2. Penggunaan &amp; Pemrosesan AI</h2>
          <p className="mb-3">
            Data proyek disimpan di database Supabase untuk menampilkan kembali dokumen Anda pada sesi berikutnya. Saat Anda meminta asisten AI menyusun bab, konteks prompt dikirim ke penyedia model AI yang dikonfigurasi.
          </p>
          <p>
            Hindari memasukkan kata sandi produksi, kunci API rahasia, atau data sensitif pelanggan nyata ke dalam teks draf PRD.
          </p>
        </section>

        <section>
          <h2 className="font-display text-2xl leading-[1.2] tracking-[-0.01em] text-deep_space_blue mb-2">3. Keamanan &amp; Isolasi Data</h2>
          <p>
            Database menggunakan kebijakan Row-Level Security (RLS) pada Supabase sehingga setiap proyek hanya dapat diakses dan diubah oleh akun pemiliknya.
          </p>
        </section>

        <section>
          <h2 className="font-display text-2xl leading-[1.2] tracking-[-0.01em] text-deep_space_blue mb-2">4. Penghapusan Data &amp; Kontak</h2>
          <p>
            Anda dapat menghapus proyek kapan saja dari dasbor workspace. Untuk permintaan penghapusan permanen akun atau pertanyaan privasi, hubungi{' '}
            <strong className="text-deep_space_blue font-mono">arif.susilo@gmail.com</strong>.
          </p>
        </section>
      </div>
    </div>
  );
}
