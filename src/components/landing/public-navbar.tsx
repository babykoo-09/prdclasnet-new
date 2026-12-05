'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { FileText, Menu, X } from 'lucide-react';
import { cn } from '@/lib/utils';

const NAV_LINKS = [
  { href: '/features', label: 'Fitur' },
  { href: '/pricing', label: 'Harga' },
  { href: '/docs', label: 'Dokumentasi' },
  { href: '/about', label: 'Tentang' },
];

export function PublicNavbar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-50 border-b-2 border-deep_space_blue bg-papaya_whip-900">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-6">
        {/* Zone 1: Brand Wordmark */}
        <Link
          href="/"
          className="flex items-center gap-3 whitespace-nowrap shrink-0 text-deep_space_blue focus-visible:outline-none focus-visible:shadow-[0_0_0_2px_#fffcf6,0_0_0_4px_#003049]"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-none border-2 border-deep_space_blue bg-deep_space_blue text-papaya_whip-900">
            <FileText className="h-4 w-4" />
          </span>
          <span className="font-display text-lg uppercase tracking-[-0.02em]">
            Clasnet PRD
          </span>
        </Link>

        {/* Zone 2: Clean Single-Line Editorial Nav Links */}
        <nav className="hidden md:flex items-center gap-7">
          {NAV_LINKS.map((link) => {
            const active = pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                className={cn(
                  'py-1.5 text-xs font-bold uppercase tracking-[0.06em] transition-colors whitespace-nowrap shrink-0 border-b-[3px]',
                  active
                    ? 'text-deep_space_blue border-brick_red'
                    : 'text-steel_blue-200 border-transparent hover:text-deep_space_blue'
                )}
              >
                {link.label}
              </Link>
            );
          })}
          <Link
            href="/login"
            className={cn(
              'py-1.5 text-xs font-bold uppercase tracking-[0.06em] transition-colors whitespace-nowrap shrink-0 border-b-[3px]',
              pathname === '/login'
                ? 'text-deep_space_blue border-brick_red'
                : 'text-steel_blue-200 border-transparent hover:text-deep_space_blue'
            )}
          >
            Masuk
          </Link>
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="hidden md:flex items-center shrink-0">
          <Link
            href="/projects"
            className="inline-flex items-center justify-center rounded-none border-2 border-deep_space_blue bg-deep_space_blue px-5 py-2 text-xs font-bold uppercase tracking-[0.06em] text-papaya_whip-900 hover:border-brick_red hover:bg-brick_red active:border-molten_lava active:bg-molten_lava transition-colors whitespace-nowrap shrink-0"
          >
            Buka Workspace
          </Link>
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          className="inline-flex md:hidden h-10 w-10 items-center justify-center rounded-none border-2 border-deep_space_blue bg-papaya_whip-900 text-deep_space_blue hover:bg-deep_space_blue hover:text-papaya_whip-900 transition-colors cursor-pointer"
          aria-label={mobileOpen ? 'Tutup menu' : 'Buka menu'}
          aria-expanded={mobileOpen}
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="border-t-2 border-deep_space_blue bg-papaya_whip-900 px-6 py-5 md:hidden">
          <div className="flex flex-col gap-3">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setMobileOpen(false)}
                className={cn(
                  'py-1.5 text-xs font-bold uppercase tracking-[0.06em] w-fit border-b-[3px]',
                  pathname === link.href
                    ? 'text-deep_space_blue border-brick_red'
                    : 'text-steel_blue-200 border-transparent'
                )}
              >
                {link.label}
              </Link>
            ))}
            <div className="my-1 border-t-2 border-steel_blue-800" />
            <Link
              href="/login"
              onClick={() => setMobileOpen(false)}
              className="py-1.5 text-xs font-bold uppercase tracking-[0.06em] text-deep_space_blue"
            >
              Masuk
            </Link>
            <Link
              href="/projects"
              onClick={() => setMobileOpen(false)}
              className="inline-flex items-center justify-center rounded-none border-2 border-deep_space_blue bg-deep_space_blue px-5 py-2.5 text-xs font-bold uppercase tracking-[0.06em] text-papaya_whip-900 hover:border-brick_red hover:bg-brick_red transition-colors"
            >
              Buka Workspace
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
