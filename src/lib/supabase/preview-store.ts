import {
  mutateLocalDb,
  readLocalDb,
  type CritiqueIssue,
  type StoredCritique,
  type StoredMessage,
  type StoredProject,
  type StoredSection,
  type StoredSectionVersion,
} from '@/lib/persistence/local-db';

export type PreviewProject = StoredProject;
export type PreviewSection = StoredSection;
export type PreviewSectionVersion = StoredSectionVersion;
export type PreviewMessage = StoredMessage;
export type PreviewCritique = StoredCritique;
export type PreviewCritiqueIssue = CritiqueIssue;

function buildStarterProjectsForUser(userId: string): {
  projects: PreviewProject[];
  sections: Record<string, Record<string, PreviewSection>>;
  messages: Record<string, PreviewMessage[]>;
} {
  const suffix = userId.replace(/[^a-zA-Z0-9]/g, '').slice(-8) || 'local';
  const kopiId = `demo-kasir-kopi-${suffix}`;

  const projects: PreviewProject[] = [
    {
      id: kopiId,
      owner_id: userId,
      name: 'KopiPos — Aplikasi Kasir & Inventori Kedai Kopi',
      description:
        'Sistem POS ringan berbasis tablet dengan sinkronisasi stok bahan baku otomatis dan laporan margin harian untuk kedai kopi multi-cabang.',
      domain: 'web_saas',
      has_ai_features: true,
      status: 'active',
      created_at: '2026-11-18T08:00:00.000Z',
      updated_at: '2026-12-03T14:20:00.000Z',
      prd_documents: [{ id: `prd-${kopiId}`, prd_sections: [{ count: 4 }] }],
    },
  ];

  const sections: Record<string, Record<string, PreviewSection>> = {
    [kopiId]: {
      '1': {
        id: `sec-${kopiId}-1`,
        prd_id: `prd-${kopiId}`,
        section_number: '1',
        title: 'Executive Summary',
        status: 'draft',
        updated_at: '2026-12-03T14:20:00.000Z',
        content_markdown: `<h1>1. Executive Summary</h1>
<p><strong>KopiPos</strong> adalah platform Point-of-Sale (POS) dan manajemen inventori bahan baku yang dirancang khusus untuk kedai kopi independen dengan 1 hingga 10 cabang.</p>
<h2>Latar Belakang Masalah</h2>
<p>Sebagian besar aplikasi kasir generik hanya mencatat transaksi penjualan tanpa menghitung pemakaian gramasi biji kopi, susu, dan sirup per varian resep. Akibatnya, pemilik kedai baru menyadari kebocoran stok di akhir bulan.</p>
<h2>Target Utama Rilis V1</h2>
<ul>
  <li>Memangkas waktu rekap stok harian dari 45 menit menjadi di bawah 5 menit.</li>
  <li>Mendukung transaksi offline-first saat koneksi Wi-Fi kedai terputus.</li>
  <li>Menyediakan prediksi kebutuhan restock mingguan berbasis tren penjualan.</li>
</ul>`,
      },
      '2': {
        id: `sec-${kopiId}-2`,
        prd_id: `prd-${kopiId}`,
        section_number: '2',
        title: 'Goals & Scope',
        status: 'draft',
        updated_at: '2026-12-03T13:10:00.000Z',
        content_markdown: `<h1>2. Goals & Scope</h1>
<h2>Metrik Keberhasilan (Success Metrics)</h2>
<table>
  <thead>
    <tr><th>Metrik</th><th>Target 90 Hari</th><th>Cara Pengukuran</th></tr>
  </thead>
  <tbody>
    <tr><td>Kecepatan Checkout</td><td>&lt; 8 detik per pesanan</td><td>Log timestamp kasir</td></tr>
    <tr><td>Akurasi Selisih Stok</td><td>&lt; 2% per bulan</td><td>Selisih stok opname vs sistem</td></tr>
  </tbody>
</table>`,
      },
      '3': {
        id: `sec-${kopiId}-3`,
        prd_id: `prd-${kopiId}`,
        section_number: '3',
        title: 'Target Users',
        status: 'draft',
        updated_at: '2026-12-03T12:00:00.000Z',
        content_markdown: `<h1>3. Target Users</h1><ul><li><strong>Barista / Kasir:</strong> Membutuhkan antarmuka sentuh besar dan pemilihan modifier es/gula dalam 1 ketukan.</li><li><strong>Pemilik Kedai:</strong> Memantau margin kotor real-time dan notifikasi stok kritis dari ponsel.</li></ul>`,
      },
      '4': {
        id: `sec-${kopiId}-4`,
        prd_id: `prd-${kopiId}`,
        section_number: '4',
        title: 'Functional Requirements',
        status: 'draft',
        updated_at: '2026-12-03T11:30:00.000Z',
        content_markdown: `<h1>4. Functional Requirements (BDD)</h1><p><strong>Skenario: Pemotongan Stok Otomatis saat Pembayaran</strong></p><ul><li><strong>Given</strong> kasir memilih 1 Es Kopi Susu Gula Aren</li><li><strong>When</strong> pembayaran QRIS dikonfirmasi lunas</li><li><strong>Then</strong> stok Espresso (-18g), Susu (-150ml), dan Gula Aren (-20ml) otomatis berkurang.</li></ul>`,
      },
    },
  };

  const messages: Record<string, PreviewMessage[]> = {
    [kopiId]: [
      {
        id: `msg-${kopiId}-1`,
        role: 'user',
        content:
          'Saya ingin membuat aplikasi kasir kedai kopi yang langsung memotong stok gramasi bahan baku per resep.',
        created_at: '2026-12-03T10:00:00.000Z',
      },
      {
        id: `msg-${kopiId}-2`,
        role: 'assistant',
        content:
          'Ide yang sangat solid. Saya telah menyusun draf awal Bab 1 hingga Bab 4 untuk KopiPos. Anda dapat langsung menyunting dokumen di panel tengah atau meminta saya membuat Bab 5 (UX & User Flows).',
        created_at: '2026-12-03T10:01:00.000Z',
      },
    ],
  };

  return { projects, sections, messages };
}

function hydrateProjectCounts(
  project: PreviewProject,
  sectionsMap: Record<string, Record<string, PreviewSection>>
): PreviewProject {
  const count = Object.keys(sectionsMap[project.id] || {}).length;
  return {
    ...project,
    prd_documents: [{ id: `prd-${project.id}`, prd_sections: [{ count }] }],
  };
}

function appendVersionSnapshot(
  versionsMap: Record<string, StoredSectionVersion[]>,
  projectId: string,
  section: StoredSection,
  source: StoredSectionVersion['source'],
  summary: string
) {
  if (!section.content_markdown || section.content_markdown.trim().length === 0) {
    return;
  }

  if (!versionsMap[projectId]) {
    versionsMap[projectId] = [];
  }

  const existingForSection = versionsMap[projectId].filter(
    (v) => v.section_number === section.section_number
  );
  const latest = existingForSection[0];
  if (latest && latest.content_markdown === section.content_markdown) {
    return;
  }

  const snapshot: StoredSectionVersion = {
    id: `ver-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    project_id: projectId,
    section_number: section.section_number,
    title: section.title,
    content_markdown: section.content_markdown,
    source,
    summary,
    created_at: new Date().toISOString(),
  };

  const otherSections = versionsMap[projectId].filter(
    (v) => v.section_number !== section.section_number
  );
  const trimmedSectionVersions = [snapshot, ...existingForSection].slice(0, 20);
  versionsMap[projectId] = [...trimmedSectionVersions, ...otherSections];
}

export const previewStore = {
  seedStarterProjectsForUser(userId: string): void {
    const db = readLocalDb();
    if (db.seededUsers.includes(userId)) {
      return;
    }

    mutateLocalDb((state) => {
      if (state.seededUsers.includes(userId)) return;
      const existingForUser = state.projects.some((p) => p.owner_id === userId);
      if (existingForUser) {
        state.seededUsers.push(userId);
        return;
      }

      const seeded = buildStarterProjectsForUser(userId);
      state.projects.push(...seeded.projects);
      Object.assign(state.sections, seeded.sections);
      Object.assign(state.messages, seeded.messages);

      for (const proj of seeded.projects) {
        const secMap = seeded.sections[proj.id] || {};
        for (const sec of Object.values(secMap)) {
          appendVersionSnapshot(
            state.sectionVersions,
            proj.id,
            sec,
            'ai_generate',
            'Draf starter workspace'
          );
        }
      }

      state.seededUsers.push(userId);
    });
  },

  listProjects(userId: string): PreviewProject[] {
    const db = readLocalDb();
    return db.projects
      .filter((p) => p.owner_id === userId)
      .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
      .map((p) => hydrateProjectCounts(p, db.sections));
  },

  getProject(id: string, userId: string): PreviewProject | null {
    return this.listProjects(userId).find((p) => p.id === id) || null;
  },

  getProjectByIdUnchecked(id: string): PreviewProject | null {
    const db = readLocalDb();
    const project = db.projects.find((p) => p.id === id);
    return project ? hydrateProjectCounts(project, db.sections) : null;
  },

  updateProject(
    id: string,
    userId: string,
    patch: Partial<Pick<PreviewProject, 'name' | 'description' | 'domain' | 'has_ai_features'>>
  ): PreviewProject | null {
    return mutateLocalDb((db) => {
      const project = db.projects.find((p) => p.id === id && p.owner_id === userId);
      if (!project) return null;

      if (patch.name !== undefined) project.name = patch.name;
      if (patch.description !== undefined) project.description = patch.description;
      if (patch.domain !== undefined) project.domain = patch.domain;
      if (patch.has_ai_features !== undefined) {
        project.has_ai_features = patch.has_ai_features;
        if (!patch.has_ai_features && db.sections[id]?.['6']) {
          db.sections[id]['6'].status = 'disabled';
        } else if (patch.has_ai_features && db.sections[id]?.['6']?.status === 'disabled') {
          db.sections[id]['6'].status = 'draft';
        }
      }
      project.updated_at = new Date().toISOString();
      return hydrateProjectCounts(project, db.sections);
    });
  },

  updateProjectOutline(
    id: string,
    outline: Array<{ section: string; title: string; subsections: string[] }>
  ): void {
    mutateLocalDb((db) => {
      const project = db.projects.find((p) => p.id === id);
      if (!project) return;
      project.outline = outline;
      project.updated_at = new Date().toISOString();
    });
  },

  createProject(
    input: { name: string; description?: string; domain: string; has_ai_features: boolean },
    userId: string
  ): PreviewProject {
    return mutateLocalDb((db) => {
      const id = `prd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const now = new Date().toISOString();
      const project: PreviewProject = {
        id,
        owner_id: userId,
        name: input.name,
        description: input.description || null,
        domain: input.domain,
        has_ai_features: input.has_ai_features,
        status: 'active',
        outline: [],
        created_at: now,
        updated_at: now,
        prd_documents: [{ id: `prd-${id}`, prd_sections: [{ count: 0 }] }],
      };
      db.projects.unshift(project);
      db.sections[id] = {};
      db.sectionVersions[id] = [];
      db.messages[id] = [];
      db.critiques[id] = [];
      return project;
    });
  },

  deleteProject(id: string, userId: string): boolean {
    return mutateLocalDb((db) => {
      const exists = db.projects.some((p) => p.id === id && p.owner_id === userId);
      if (!exists) return false;

      db.projects = db.projects.filter((p) => !(p.id === id && p.owner_id === userId));
      delete db.sections[id];
      delete db.sectionVersions[id];
      delete db.messages[id];
      delete db.critiques[id];
      return true;
    });
  },

  listSections(projectId: string, userId: string): PreviewSection[] | null {
    const db = readLocalDb();
    const project = db.projects.find((p) => p.id === projectId && p.owner_id === userId);
    if (!project) return null;
    return Object.values(db.sections[projectId] || {});
  },

  listSectionsUnchecked(projectId: string): PreviewSection[] {
    const db = readLocalDb();
    return Object.values(db.sections[projectId] || {});
  },

  getSection(projectId: string, sectionNumber: string, userId: string): PreviewSection | null {
    const db = readLocalDb();
    const project = db.projects.find((p) => p.id === projectId && p.owner_id === userId);
    if (!project) return null;
    return db.sections[projectId]?.[sectionNumber] || null;
  },

  upsertSection(
    projectId: string,
    sectionNumber: string,
    data: { content_markdown?: string; title?: string; status?: string },
    userId: string,
    options?: {
      source?: StoredSectionVersion['source'];
      summary?: string;
      skipVersionSnapshot?: boolean;
    }
  ): PreviewSection | null {
    return mutateLocalDb((db) => {
      const proj = db.projects.find((p) => p.id === projectId && p.owner_id === userId);
      if (!proj) return null;

      if (!db.sections[projectId]) {
        db.sections[projectId] = {};
      }
      const existing = db.sections[projectId][sectionNumber];
      const now = new Date().toISOString();
      const updated: PreviewSection = {
        id: existing?.id || `sec-${projectId}-${sectionNumber}`,
        prd_id: `prd-${projectId}`,
        section_number: sectionNumber,
        title: data.title || existing?.title || `Bab ${sectionNumber}`,
        content_markdown: data.content_markdown ?? existing?.content_markdown ?? '',
        status: data.status || existing?.status || 'draft',
        updated_at: now,
      };
      db.sections[projectId][sectionNumber] = updated;
      proj.updated_at = now;

      if (!options?.skipVersionSnapshot) {
        appendVersionSnapshot(
          db.sectionVersions,
          projectId,
          updated,
          options?.source || 'manual',
          options?.summary || 'Simpan perubahan bab'
        );
      }

      return updated;
    });
  },

  listSectionVersions(
    projectId: string,
    sectionNumber: string,
    userId: string
  ): PreviewSectionVersion[] | null {
    const db = readLocalDb();
    const project = db.projects.find((p) => p.id === projectId && p.owner_id === userId);
    if (!project) return null;

    return (db.sectionVersions[projectId] || [])
      .filter((v) => v.section_number === sectionNumber)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  },

  restoreSectionVersion(
    projectId: string,
    sectionNumber: string,
    versionId: string,
    userId: string
  ): PreviewSection | null {
    return mutateLocalDb((db) => {
      const project = db.projects.find((p) => p.id === projectId && p.owner_id === userId);
      if (!project) return null;

      const version = (db.sectionVersions[projectId] || []).find(
        (v) => v.id === versionId && v.section_number === sectionNumber
      );
      if (!version) return null;

      if (!db.sections[projectId]) {
        db.sections[projectId] = {};
      }

      const existing = db.sections[projectId][sectionNumber];
      const now = new Date().toISOString();
      const restored: PreviewSection = {
        id: existing?.id || `sec-${projectId}-${sectionNumber}`,
        prd_id: `prd-${projectId}`,
        section_number: sectionNumber,
        title: version.title,
        content_markdown: version.content_markdown,
        status: 'draft',
        updated_at: now,
      };
      db.sections[projectId][sectionNumber] = restored;
      project.updated_at = now;

      appendVersionSnapshot(
        db.sectionVersions,
        projectId,
        restored,
        'restore',
        `Dipulihkan dari versi ${new Date(version.created_at).toLocaleString('id-ID')}`
      );

      return restored;
    });
  },

  listMessages(projectId: string, userId: string): PreviewMessage[] | null {
    const db = readLocalDb();
    const project = db.projects.find((p) => p.id === projectId && p.owner_id === userId);
    if (!project) return null;
    return db.messages[projectId] || [];
  },

  listMessagesUnchecked(projectId: string): PreviewMessage[] {
    const db = readLocalDb();
    return db.messages[projectId] || [];
  },

  addMessage(
    projectId: string,
    msg: Omit<PreviewMessage, 'id' | 'created_at'>,
    userId: string
  ): PreviewMessage | null {
    return mutateLocalDb((db) => {
      const project = db.projects.find((p) => p.id === projectId && p.owner_id === userId);
      if (!project) return null;

      if (!db.messages[projectId]) {
        db.messages[projectId] = [];
      }
      const created: PreviewMessage = {
        ...msg,
        id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        created_at: new Date().toISOString(),
      };
      db.messages[projectId].push(created);
      return created;
    });
  },

  listCritiques(projectId: string, userId: string): PreviewCritique[] | null {
    const db = readLocalDb();
    const project = db.projects.find((p) => p.id === projectId && p.owner_id === userId);
    if (!project) return null;
    return (db.critiques[projectId] || []).sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  },

  addCritique(
    projectId: string,
    userId: string,
    critique: Omit<PreviewCritique, 'id' | 'project_id' | 'prd_id' | 'created_at'>
  ): PreviewCritique | null {
    return mutateLocalDb((db) => {
      const project = db.projects.find((p) => p.id === projectId && p.owner_id === userId);
      if (!project) return null;

      if (!db.critiques[projectId]) {
        db.critiques[projectId] = [];
      }

      const created: PreviewCritique = {
        id: `crt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        project_id: projectId,
        prd_id: `prd-${projectId}`,
        overall_score: critique.overall_score,
        summary: critique.summary,
        provider: critique.provider,
        model: critique.model,
        issues: critique.issues,
        created_at: new Date().toISOString(),
      };

      db.critiques[projectId].unshift(created);
      return created;
    });
  },

  findCritiqueForUser(
    critiqueId: string,
    userId: string
  ): { project: PreviewProject; critique: PreviewCritique } | null {
    const db = readLocalDb();
    for (const [projectId, critiques] of Object.entries(db.critiques)) {
      const found = critiques.find((c) => c.id === critiqueId);
      if (!found) continue;
      const project = db.projects.find((p) => p.id === projectId && p.owner_id === userId);
      if (project) {
        return { project, critique: found };
      }
    }
    return null;
  },

  markCritiqueIssuesFixed(
    critiqueId: string,
    issueIds: string[],
    userId: string
  ): PreviewCritique | null {
    return mutateLocalDb((db) => {
      for (const [projectId, critiques] of Object.entries(db.critiques)) {
        const found = critiques.find((c) => c.id === critiqueId);
        if (!found) continue;
        const project = db.projects.find((p) => p.id === projectId && p.owner_id === userId);
        if (!project) return null;

        const now = new Date().toISOString();
        const targetSet = new Set(issueIds);
        found.issues = found.issues.map((issue) =>
          targetSet.has(issue.id)
            ? { ...issue, fixed: true, fixedAt: now }
            : issue
        );

        const fixedCount = found.issues.filter((i) => i.fixed).length;
        if (found.issues.length > 0) {
          found.overall_score = Math.min(
            98,
            Math.max(found.overall_score, Math.round(62 + (fixedCount / found.issues.length) * 34))
          );
        }

        return found;
      }
      return null;
    });
  },
};
