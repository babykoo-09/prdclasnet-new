import { redirect } from 'next/navigation';
import Link from 'next/link';
import { FileText, FolderKanban, PenSquare } from 'lucide-react';
import { getCurrentUser } from '@/lib/auth/current-user';
import { DashboardHeaderControls } from '@/components/account/dashboard-header-controls';

export const dynamic = 'force-dynamic';

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();

  if (!user) {
    redirect('/login');
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-papaya_whip-900 text-deep_space_blue print:h-auto print:overflow-visible print:block">
      {/* Top Navbar */}
      <header className="h-14 shrink-0 border-b-2 border-deep_space_blue bg-deep_space_blue px-4 sm:px-6 flex items-center justify-between gap-4 text-papaya_whip-900 print:hidden">
        <div className="flex items-center gap-6 min-w-0">
          <Link
            href="/projects"
            className="flex items-center gap-2.5 text-papaya_whip-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:shadow-[0_0_0_2px_#003049,0_0_0_4px_#fffcf6]"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-none border-2 border-brick_red bg-brick_red text-papaya_whip-900">
              <FileText className="h-4 w-4" />
            </span>
            <span className="font-display text-sm uppercase tracking-[-0.01em]">
              Clasnet PRD
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-5">
            <Link
              href="/projects"
              className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-papaya_whip-900 hover:text-papaya_whip-400 transition-colors whitespace-nowrap"
            >
              <PenSquare className="h-3.5 w-3.5 text-brick_red-700" />
              Penyusun PRD
            </Link>
            <Link
              href="/projects?view=list"
              className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-steel_blue-800 hover:text-papaya_whip-900 transition-colors whitespace-nowrap"
            >
              <FolderKanban className="h-3.5 w-3.5" />
              Daftar Proyek
            </Link>
          </nav>
        </div>

        <DashboardHeaderControls
          user={{
            id: user.id,
            email: user.email,
            name: user.name,
            isTemporary: user.isTemporary,
            plan: user.plan,
            mode: user.mode,
          }}
        />
      </header>

      {/* Main Content Area */}
      <main className="flex-1 min-h-0 overflow-y-auto print:overflow-visible print:block">
        {children}
      </main>
    </div>
  );
}
