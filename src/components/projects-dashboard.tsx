'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Plus,
  Monitor,
  Smartphone,
  Globe,
  Code,
  Cpu,
  Landmark,
  HeartPulse,
  HardDrive,
  LayoutGrid,
  Trash2,
  MoreVertical,
  Download,
  Search,
  ExternalLink,
  Info,
  Sparkles,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Progress } from '@/components/ui/progress';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';

interface Project {
  id: string;
  name: string;
  description: string | null;
  domain: string;
  has_ai_features: boolean;
  status: string;
  updated_at: string;
  prd_documents?: { prd_sections: [{ count: number }] }[];
}

interface ProjectsDashboardProps {
  initialProjects: Project[];
  isTemporaryAccount?: boolean;
  userEmail?: string;
  userName?: string;
  planName?: string;
  quotaLimit?: number;
  openCreateOnMount?: boolean;
}

const DOMAIN_LABELS: Record<string, string> = {
  mobile_app: 'Aplikasi Mobile',
  web_saas: 'Web SaaS',
  ai_ml_product: 'Produk AI / ML',
  iot_device: 'Perangkat IoT',
  internal_tool: 'Internal Tool',
  marketplace: 'Marketplace',
  fintech: 'Fintech',
  healthcare: 'Kesehatan',
  other: 'Lainnya',
};

function getDomainIcon(domain: string) {
  switch (domain) {
    case 'mobile_app': return <Smartphone className="w-4 h-4" />;
    case 'web_saas': return <Globe className="w-4 h-4" />;
    case 'ai_ml_product': return <Cpu className="w-4 h-4" />;
    case 'iot_device': return <HardDrive className="w-4 h-4" />;
    case 'internal_tool': return <Code className="w-4 h-4" />;
    case 'marketplace': return <LayoutGrid className="w-4 h-4" />;
    case 'fintech': return <Landmark className="w-4 h-4" />;
    case 'healthcare': return <HeartPulse className="w-4 h-4" />;
    default: return <Monitor className="w-4 h-4" />;
  }
}

export function ProjectsDashboard({
  initialProjects,
  isTemporaryAccount = false,
  userEmail,
  planName = 'Gratis / Starter',
  quotaLimit = 2,
  openCreateOnMount = false,
}: ProjectsDashboardProps) {
  const [projects, setProjects] = useState<Project[]>(initialProjects);
  const [searchQuery, setSearchQuery] = useState('');
  const [aiFilter, setAiFilter] = useState<'all' | 'ai' | 'standard'>('all');
  const [isDialogOpen, setIsDialogOpen] = useState(openCreateOnMount);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [domain, setDomain] = useState('web_saas');
  const [hasAiFeatures, setHasAiFeatures] = useState('false');
  const [submitting, setSubmitting] = useState(false);
  const [quotaError, setQuotaError] = useState('');
  const router = useRouter();

  const isQuotaFull = projects.length >= quotaLimit;

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return projects.filter((project) => {
      const matchesQuery =
        !q ||
        project.name.toLowerCase().includes(q) ||
        (project.description && project.description.toLowerCase().includes(q)) ||
        (DOMAIN_LABELS[project.domain] || project.domain).toLowerCase().includes(q);

      const matchesAi =
        aiFilter === 'all' ||
        (aiFilter === 'ai' && project.has_ai_features) ||
        (aiFilter === 'standard' && !project.has_ai_features);

      return matchesQuery && matchesAi;
    });
  }, [projects, searchQuery, aiFilter]);

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setQuotaError('');
    if (!name.trim()) {
      toast.error('Nama proyek wajib diisi');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          name,
          description,
          domain,
          has_ai_features: hasAiFeatures === 'true',
        }),
      });

      if (!res.ok) {
        const errorData = (await res.json().catch(() => ({}))) as {
          error?: string;
          code?: string;
        };
        if (errorData.code === 'QUOTA_EXCEEDED') {
          setQuotaError(errorData.error || 'Kuota proyek paket Anda telah penuh.');
        }
        throw new Error(errorData.error || 'Gagal membuat proyek');
      }

      const newProject = (await res.json()) as Project;
      toast.success('Proyek baru berhasil dibuat');

      setIsDialogOpen(false);
      setName('');
      setDescription('');
      setDomain('web_saas');
      setHasAiFeatures('false');

      router.push(`/projects/${newProject.id}`);
      router.refresh();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Terjadi kesalahan saat membuat proyek');
    } finally {
      setSubmitting(false);
    }
  };

  const confirmDeleteProject = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.projects.delete(deleteTarget.id);
      setProjects((prev) => prev.filter((p) => p.id !== deleteTarget.id));
      toast.success(`Proyek "${deleteTarget.name}" berhasil dihapus`);
      setDeleteTarget(null);
    } catch (err: unknown) {
      toast.error(
        'Gagal menghapus proyek: ' + (err instanceof Error ? err.message : 'Unknown error')
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-6 py-8 sm:py-12">
      {isTemporaryAccount && (
        <div className="mb-6 flex items-start gap-3 rounded-none border-2 border-deep_space_blue border-l-4 border-l-brick_red bg-steel_blue-900/50 px-4 py-3 text-xs text-deep_space_blue">
          <Info className="h-4 w-4 text-deep_space_blue shrink-0 mt-0.5" />
          <p className="leading-[1.6]">
            Anda masuk menggunakan <strong>Akun Sementara</strong>{' '}
            {userEmail ? <code className="font-mono font-bold text-deep_space_blue">({userEmail})</code> : null}.
            Gunakan tombol <strong>Simpan Akun</strong> di bilah atas kapan saja untuk mengubahnya menjadi akun permanen tanpa kehilangan proyek Anda.
          </p>
        </div>
      )}

      {/* Quota Bar */}
      <div className="mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-none border-2 border-deep_space_blue bg-papaya_whip-700 px-4 py-3">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="border-2 border-deep_space_blue bg-deep_space_blue px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em] text-papaya_whip-900">
            {planName}
          </span>
          <span className="font-mono font-bold text-deep_space_blue tabular-nums">
            Kuota Proyek: {projects.length} / {quotaLimit} PRD aktif
          </span>
          {isQuotaFull && (
            <span className="font-bold text-brick_red">
              Kuota penuh — upgrade paket untuk membuat proyek baru
            </span>
          )}
        </div>
        <Link
          href="/pricing"
          className="inline-flex items-center gap-1.5 rounded-none border-2 border-brick_red bg-brick_red px-3 py-1 text-[11px] font-bold uppercase tracking-[0.06em] text-papaya_whip-900 hover:bg-molten_lava transition-colors self-start sm:self-auto"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Upgrade Kapasitas
        </Link>
      </div>

      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8 border-b-2 border-deep_space_blue pb-6">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-brick_red mb-2">
            Workspace Dokumen
          </p>
          <h1 className="font-display text-[32px] sm:text-[38px] leading-[1.1] tracking-[-0.02em] text-deep_space_blue">
            Proyek PRD
          </h1>
          <p className="text-sm text-steel_blue-200 mt-1.5 leading-[1.6]">
            Kelola spesifikasi produk, draf bab, dan ekspor dokumen PRD tim Anda.
          </p>
        </div>

        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger
            render={
              <Button className="cursor-pointer whitespace-nowrap shrink-0">
                <Plus className="w-4 h-4" />
                Proyek Baru
              </Button>
            }
          />
          <DialogContent className="sm:max-w-[500px]">
            <DialogHeader>
              <DialogTitle>Buat Proyek PRD Baru</DialogTitle>
              <DialogDescription>
                Definisikan informasi dasar produk untuk membentuk struktur bab PRD.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleCreateProject} className="space-y-4 py-3">
              {(isQuotaFull || quotaError) && (
                <div className="border-2 border-brick_red bg-brick_red-900/30 p-3 text-xs text-molten_lava space-y-2">
                  <p className="font-bold">
                    {quotaError || `Kuota proyek (${projects.length}/${quotaLimit}) sudah penuh untuk paket ${planName}.`}
                  </p>
                  <Link
                    href="/pricing"
                    className="inline-flex items-center gap-1 font-bold uppercase text-[11px] tracking-[0.06em] text-deep_space_blue underline underline-offset-4"
                  >
                    Upgrade Paket di Halaman Harga
                  </Link>
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="name">
                  Nama Proyek
                </Label>
                <Input
                  id="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: Aplikasi Monitoring Greenhouse IoT"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="description">
                  Deskripsi Singkat
                </Label>
                <Textarea
                  id="description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ringkasan masalah utama yang diselesaikan produk..."
                  rows={3}
                />
              </div>

              <div className="space-y-1.5">
                <Label>
                  Domain Produk
                </Label>
                <Select value={domain} onValueChange={(val) => setDomain(val || 'web_saas')}>
                  <SelectTrigger>
                    <SelectValue placeholder="Pilih domain produk" />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(DOMAIN_LABELS).map(([key, label]) => (
                      <SelectItem key={key} value={key}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>
                  Apakah aplikasi memiliki fitur AI/ML?
                </Label>
                <RadioGroup value={hasAiFeatures} onValueChange={setHasAiFeatures} className="flex gap-6 mt-1">
                  <div className="flex items-center space-x-2">
                    <RadioGroupItem value="true" id="ai-yes" />
                    <Label htmlFor="ai-yes" className="font-normal normal-case tracking-normal text-sm text-deep_space_blue cursor-pointer select-none">
                      Ya (Sertakan Bab 6)
                    </Label>
                  </div>
                  <div className="flex items-center space-x-2">
                    <RadioGroupItem value="false" id="ai-no" />
                    <Label htmlFor="ai-no" className="font-normal normal-case tracking-normal text-sm text-deep_space_blue cursor-pointer select-none">
                      Tidak
                    </Label>
                  </div>
                </RadioGroup>
              </div>

              <DialogFooter className="pt-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsDialogOpen(false)}
                  disabled={submitting}
                >
                  Batal
                </Button>
                <Button type="submit" disabled={submitting}>
                  {submitting ? 'Memproses...' : 'Buat Proyek'}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {/* Filter & Search Toolbar */}
      {projects.length > 0 && (
        <div className="mb-8 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-steel_blue-300" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama proyek, deskripsi, atau domain..."
              className="pl-10"
            />
          </div>

          <div className="inline-flex items-center gap-2 self-start sm:self-auto">
            {[
              { id: 'all', label: 'Semua' },
              { id: 'ai', label: 'AI / ML' },
              { id: 'standard', label: 'Standar' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setAiFilter(tab.id as 'all' | 'ai' | 'standard')}
                className={cn(
                  'rounded-none border-2 px-3.5 py-1.5 text-xs font-bold uppercase tracking-[0.04em] transition-colors whitespace-nowrap cursor-pointer',
                  aiFilter === tab.id
                    ? 'border-deep_space_blue bg-deep_space_blue text-papaya_whip-900'
                    : 'border-steel_blue-700 bg-transparent text-steel_blue-200 hover:border-deep_space_blue hover:text-deep_space_blue'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Empty State */}
      {projects.length === 0 ? (
        <div className="rounded-none border-2 border-deep_space_blue border-t-4 border-t-brick_red bg-papaya_whip-800 p-12 text-center max-w-lg mx-auto mt-8">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-none border-2 border-deep_space_blue bg-papaya_whip-900 text-deep_space_blue">
            <LayoutGrid className="w-6 h-6" />
          </div>
          <h2 className="font-display text-2xl leading-[1.2] tracking-[-0.01em] text-deep_space_blue">Belum Ada Proyek PRD</h2>
          <p className="text-sm text-steel_blue-200 mt-2 leading-[1.6]">
            Mulai proyek pertama Anda untuk menyusun outline 11 bab dan menulis draf spesifikasi bersama asisten AI.
          </p>
          <Button onClick={() => setIsDialogOpen(true)} className="mt-6">
            Buat Proyek Pertama
          </Button>
        </div>
      ) : filteredProjects.length === 0 ? (
        <div className="rounded-none border-2 border-steel_blue-800 bg-papaya_whip-700 p-10 text-center">
          <p className="text-sm font-medium text-deep_space_blue">
            Tidak ada proyek yang cocok dengan pencarian Anda.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setAiFilter('all');
            }}
            className="mt-3 text-xs font-bold uppercase tracking-[0.06em] text-brick_red underline underline-offset-4 hover:text-molten_lava cursor-pointer"
          >
            Atur Ulang Filter
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredProjects.map((project) => {
            const totalSections = project.has_ai_features ? 11 : 10;
            const generatedSections = project.prd_documents?.[0]?.prd_sections?.[0]?.count || 0;
            const progressPercent = Math.min(100, Math.round((generatedSections / totalSections) * 100));

            return (
              <div
                key={project.id}
                className="group relative flex flex-col justify-between rounded-none border-2 border-steel_blue-800 bg-papaya_whip-800 p-6 transition-colors hover:border-deep_space_blue"
              >
                <Link
                  href={`/projects/${project.id}`}
                  className="absolute inset-0 z-0 rounded-none focus-visible:outline-none focus-visible:shadow-[0_0_0_2px_#fffcf6,0_0_0_4px_#003049]"
                  aria-label={`Buka proyek ${project.name}`}
                />

                <div>
                  <div className="flex items-start justify-between gap-3 mb-4 relative z-10 pointer-events-none">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-none border-2 border-deep_space_blue bg-papaya_whip-900 text-deep_space_blue">
                        {getDomainIcon(project.domain)}
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-steel_blue-200 truncate">
                        <span>{DOMAIN_LABELS[project.domain] || project.domain}</span>
                        {project.has_ai_features && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-brick_red">AI/ML</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="pointer-events-auto">
                      <DropdownMenu>
                        <DropdownMenuTrigger className="flex h-8 w-8 items-center justify-center rounded-none border-2 border-transparent text-steel_blue-300 hover:border-deep_space_blue hover:bg-papaya_whip-900 hover:text-deep_space_blue transition-colors cursor-pointer outline-none">
                          <MoreVertical className="w-4 h-4" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-44">
                          <DropdownMenuItem
                            onClick={(e) => {
                              e.preventDefault();
                              router.push(`/projects/${project.id}`);
                            }}
                          >
                            <ExternalLink className="w-4 h-4" />
                            Buka Editor
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={(e) => {
                              e.preventDefault();
                              router.push(`/projects/${project.id}?print=true`);
                            }}
                          >
                            <Download className="w-4 h-4" />
                            Export PDF
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            variant="destructive"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setDeleteTarget({ id: project.id, name: project.name });
                            }}
                          >
                            <Trash2 className="w-4 h-4" />
                            Hapus Proyek
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>

                  <div className="relative pointer-events-none">
                    <h2 className="font-display text-lg leading-[1.2] tracking-[-0.01em] text-deep_space_blue group-hover:text-brick_red transition-colors line-clamp-1 mb-2">
                      {project.name}
                    </h2>
                    <p className="text-sm text-steel_blue-200 line-clamp-2 leading-[1.6] min-h-[2.75rem]">
                      {project.description || 'Belum ada deskripsi proyek.'}
                    </p>
                  </div>
                </div>

                <div className="relative pointer-events-none mt-5 pt-4 border-t-2 border-steel_blue-800 space-y-2.5">
                  <div className="flex justify-between items-center text-xs">
                    <span className="font-bold uppercase tracking-[0.06em] text-steel_blue-200">
                      Progres
                    </span>
                    <span className="font-mono font-bold text-deep_space_blue tabular-nums">
                      {generatedSections}/{totalSections} Bab ({progressPercent}%)
                    </span>
                  </div>
                  <Progress value={progressPercent} />
                  <p className="font-mono text-[11px] font-medium text-steel_blue-300 tabular-nums">
                    Diperbarui{' '}
                    {new Date(project.updated_at).toLocaleDateString('id-ID', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus Proyek PRD?</AlertDialogTitle>
            <AlertDialogDescription>
              Proyek <strong className="text-deep_space_blue">&ldquo;{deleteTarget?.name}&rdquo;</strong> beserta seluruh bab dokumennya akan dihapus dari daftar aktif Anda.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Batal</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={confirmDeleteProject}
              disabled={deleting}
            >
              {deleting ? 'Menghapus...' : 'Ya, Hapus Proyek'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
