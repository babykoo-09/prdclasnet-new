import { PublicNavbar } from '@/components/landing/public-navbar';
import { PublicFooter } from '@/components/landing/public-footer';

export default function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen flex flex-col bg-papaya_whip-900 text-deep_space_blue">
      <PublicNavbar />
      <main className="flex-1">{children}</main>
      <PublicFooter />
    </div>
  );
}
