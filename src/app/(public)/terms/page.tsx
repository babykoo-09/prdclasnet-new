export default function TermsOfServicePage() {
  return (
    <div className="mx-auto max-w-3xl px-6 py-16">
      <div className="mb-10 border-b-2 border-deep_space_blue pb-8">
        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-brick_red mb-3">Legal</p>
        <h1 className="font-display text-[38px] sm:text-[52px] leading-[1.08] tracking-[-0.03em] text-deep_space_blue mb-3">
          Syarat &amp; Ketentuan
        </h1>
        <p className="text-xs font-medium uppercase tracking-[0.04em] text-steel_blue-200">
          Pembaruan terakhir: {new Date().toLocaleDateString('id-ID', { dateStyle: 'long' })}
        </p>
      </div>

      <div className="space-y-8 text-base text-steel_blue-200 leading-[1.7]">
        <p className="text-deep_space_blue text-xl leading-[1.65]">
          Dengan mengakses dan menggunakan Clasnet PRD, Anda menyetujui ketentuan penggunaan berikut.
        </p>

        <section>
          <h2 className="font-display text-2xl leading-[1.2] tracking-[-0.01em] text-deep_space_blue mb-2">1. Layanan dan Lisensi</h2>
          <p>
            Clasnet PRD menyediakan ruang kerja penyusunan dokumen PRD berbasis AI sesuai kuota proyek pada paket yang Anda gunakan. Layanan tidak diperbolehkan digunakan untuk menyalahgunakan kuota API secara otomatis.
          </p>
        </section>

        <section>
          <h2 className="font-display text-2xl leading-[1.2] tracking-[-0.01em] text-deep_space_blue mb-2">2. Keamanan Akun</h2>
          <p>
            Anda bertanggung jawab menjaga kerahasiaan kredensial login dan sesi akun Anda. Segala perubahan proyek di bawah akun Anda menjadi tanggung jawab pemilik akun.
          </p>
        </section>

        <section>
          <h2 className="font-display text-2xl leading-[1.2] tracking-[-0.01em] text-deep_space_blue mb-2">3. Kepemilikan Konten</h2>
          <p>
            Seluruh draf dan dokumen PRD yang Anda susun sepenuhnya menjadi hak milik Anda. Kami tidak mengklaim kepemilikan atas spesifikasi produk maupun ide bisnis yang Anda tulis.
          </p>
        </section>

        <section>
          <h2 className="font-display text-2xl leading-[1.2] tracking-[-0.01em] text-deep_space_blue mb-2">4. Penafian Keluaran AI</h2>
          <p>
            Draf yang dihasilkan model AI bersifat sebagai titik awal kolaborasi dan dapat memerlukan penyesuaian konteks teknis. Harap tinjau kembali keakuratan spesifikasi sebelum dipakai untuk implementasi produksi.
          </p>
        </section>
      </div>
    </div>
  );
}
