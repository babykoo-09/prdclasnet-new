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
  listProjects(userId: string): PreviewProject[] {
    if (!userId) return [];
    const db = readLocalDb();
    return db.projects
      .filter((p) => p.owner_id === userId)
      .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
      .map((p) => hydrateProjectCounts(p, db.sections));
  },

  getProject(id: string, userId: string): PreviewProject | null {
    if (!userId) return null;
    return this.listProjects(userId).find((p) => p.id === id) || null;
  },

  updateProject(
    id: string,
    userId: string,
    patch: Partial<Pick<PreviewProject, 'name' | 'description' | 'domain' | 'has_ai_features'>>
  ): PreviewProject | null {
    if (!userId) return null;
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
    outline: Array<{ section: string; title: string; subsections: string[] }>,
    userId: string
  ): void {
    if (!userId) return;
    mutateLocalDb((db) => {
      const project = db.projects.find((p) => p.id === id && p.owner_id === userId);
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
    if (!userId) return null;
    const db = readLocalDb();
    const project = db.projects.find((p) => p.id === projectId && p.owner_id === userId);
    if (!project) return null;
    return Object.values(db.sections[projectId] || {});
  },

  getSection(projectId: string, sectionNumber: string, userId: string): PreviewSection | null {
    if (!userId) return null;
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
    if (!userId) return null;
    const db = readLocalDb();
    const project = db.projects.find((p) => p.id === projectId && p.owner_id === userId);
    if (!project) return null;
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
