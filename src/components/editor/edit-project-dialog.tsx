'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, type ProjectRecord } from '@/lib/api';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';

const DOMAIN_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'mobile_app', label: 'Aplikasi Mobile' },
  { value: 'web_saas', label: 'Web SaaS' },
  { value: 'ai_ml_product', label: 'Produk AI / ML' },
  { value: 'iot_device', label: 'Perangkat IoT' },
  { value: 'internal_tool', label: 'Internal Tool' },
  { value: 'marketplace', label: 'Marketplace' },
  { value: 'fintech', label: 'Fintech' },
  { value: 'healthcare', label: 'Kesehatan' },
  { value: 'other', label: 'Lainnya' },
];

interface EditProjectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  project: ProjectRecord;
}

export function EditProjectDialog({
  open,
  onOpenChange,
  project,
}: EditProjectDialogProps) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description || '');
  const [domain, setDomain] = useState(project.domain);
  const [hasAiFeatures, setHasAiFeatures] = useState(
    project.has_ai_features ? 'true' : 'false'
  );

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      setName(project.name);
      setDescription(project.description || '');
      setDomain(project.domain);
      setHasAiFeatures(project.has_ai_features ? 'true' : 'false');
    }
    onOpenChange(nextOpen);
  };

  const updateMutation = useMutation({
    mutationFn: () =>
      api.projects.update(project.id, {
        name: name.trim(),
        description: description.trim() || null,
        domain,
        has_ai_features: hasAiFeatures === 'true',
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project', project.id] });
      queryClient.invalidateQueries({ queryKey: ['sections', project.id] });
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      toast.success('Metadata proyek berhasil diperbarui.');
      onOpenChange(false);
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Gagal memperbarui metadata proyek.');
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error('Nama proyek wajib diisi.');
      return;
    }
    updateMutation.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit Metadata Proyek</DialogTitle>
          <DialogDescription>
            Perbarui nama, deskripsi, domain produk, atau status Bab 06 (AI/ML Requirements).
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label htmlFor="edit-proj-name">Nama Proyek</Label>
            <Input
              id="edit-proj-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="edit-proj-desc">Deskripsi Produk</Label>
            <Textarea
              id="edit-proj-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="Ringkasan masalah, pengguna, dan nilai utama produk..."
            />
          </div>

          <div className="space-y-1.5">
            <Label>Domain Produk</Label>
            <Select value={domain} onValueChange={(val) => setDomain(val || 'web_saas')}>
              <SelectTrigger>
                <SelectValue placeholder="Pilih domain" />
              </SelectTrigger>
              <SelectContent>
                {DOMAIN_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>Fitur AI/ML (Bab 06)</Label>
            <RadioGroup
              value={hasAiFeatures}
              onValueChange={setHasAiFeatures}
              className="flex flex-col sm:flex-row gap-4"
            >
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="true" id="edit-ai-yes" />
                <Label
                  htmlFor="edit-ai-yes"
                  className="font-normal normal-case tracking-normal text-sm text-deep_space_blue cursor-pointer"
                >
                  Aktif (11 Bab termasuk Bab 06 AI/ML)
                </Label>
              </div>
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="false" id="edit-ai-no" />
                <Label
                  htmlFor="edit-ai-no"
                  className="font-normal normal-case tracking-normal text-sm text-deep_space_blue cursor-pointer"
                >
                  Nonaktif (10 Bab)
                </Label>
              </div>
            </RadioGroup>
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={updateMutation.isPending}
            >
              Batal
            </Button>
            <Button type="submit" disabled={updateMutation.isPending}>
              {updateMutation.isPending ? 'Menyimpan...' : 'Simpan Perubahan'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
