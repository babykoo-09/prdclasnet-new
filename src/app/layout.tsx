import type { Metadata } from 'next';
import { QueryProvider } from '@/components/providers/query-provider';
import { Toaster } from 'sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import './globals.css';

export const metadata: Metadata = {
  title: 'Clasnet PRD — AI Product Requirements Generator',
  description:
    'Compile ideas into production-ready PRD with AI assistance, BDD user stories, and Supabase realtime persistence.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Archivo+Black&family=Space+Mono:ital,wght@0,400;0,700;1,400&family=Work+Sans:ital,wght@0,400;0,500;0,600;0,700;1,400&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="font-sans antialiased bg-papaya_whip-900 text-deep_space_blue selection:bg-deep_space_blue selection:text-papaya_whip-900">
        <QueryProvider>
          <TooltipProvider>
            {children}
            <Toaster
              position="top-right"
              theme="light"
              toastOptions={{
                style: {
                  borderRadius: '0px',
                  border: '2px solid #003049',
                  background: '#fffcf6',
                  color: '#003049',
                  boxShadow: 'none',
                  fontFamily: '"Work Sans", sans-serif',
                },
              }}
              className="print:hidden"
            />
          </TooltipProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
