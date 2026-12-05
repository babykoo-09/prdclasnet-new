import Link from 'next/link';

export function PublicFooter() {
  return (
    <footer className="border-t-2 border-deep_space_blue bg-deep_space_blue py-10 mt-24 text-papaya_whip">
      <div className="max-w-6xl mx-auto px-6 flex flex-col md:flex-row items-center justify-between gap-4 text-xs">
        <div className="text-steel_blue-700 font-medium uppercase tracking-[0.04em]">
          &copy; {new Date().getFullYear()} Clasnet PRD. Hak cipta dilindungi.
        </div>
        <div className="flex flex-wrap gap-6 font-bold uppercase tracking-[0.06em]">
          <Link href="/features" className="text-papaya_whip hover:text-brick_red-800 transition-colors">
            Fitur
          </Link>
          <Link href="/pricing" className="text-papaya_whip hover:text-brick_red-800 transition-colors">
            Harga
          </Link>
          <Link href="/docs" className="text-papaya_whip hover:text-brick_red-800 transition-colors">
            Dokumentasi
          </Link>
          <Link href="/privacy" className="text-papaya_whip hover:text-brick_red-800 transition-colors">
            Privasi
          </Link>
          <Link href="/terms" className="text-papaya_whip hover:text-brick_red-800 transition-colors">
            Ketentuan
          </Link>
        </div>
      </div>
    </footer>
  );
}
