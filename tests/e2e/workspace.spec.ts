import { expect, test } from '@playwright/test';

test.describe('Clasnet PRD Workspace E2E', () => {
  test('user can enter via temporary account, edit section, run AI & critique, and open export/metadata controls', async ({
    page,
  }) => {
    await page.goto('/login');

    const instantBtn = page.getByRole('button', { name: /Masuk Workspace Dengan Akun Sementara/i });
    await expect(instantBtn).toBeVisible();
    await instantBtn.click();

    await page.waitForURL(/\/projects\/.+/, { timeout: 20000 });
    await expect(page.getByText(/Daftar Isi/i)).toBeVisible();

    // Edit TipTap section
    const editor = page.locator('.ProseMirror').first();
    await expect(editor).toBeVisible();
    await editor.click();
    await editor.type(' Uji ketikan otomatis E2E.');
    await expect(page.getByText(/Tersimpan/i)).toBeVisible({ timeout: 10000 });

    // Trigger AI Outline generation
    const chatInput = page.getByPlaceholder(/Tulis perintah untuk Asisten AI/i);
    await chatInput.fill('Susunkan outline lengkap produk SaaS ini');
    await chatInput.press('Enter');
    await expect(page.getByText(/Kerangka PRD/i)).toBeVisible({ timeout: 15000 });

    // Switch to Critique & Fix tab
    await page.getByRole('button', { name: /Critique & Fix/i }).click();
    await page.getByRole('button', { name: /Jalankan Audit PRD/i }).click();
    await expect(page.getByText(/Skor Kelayakan/i)).toBeVisible({ timeout: 15000 });

    // Open Edit Metadata modal
    await page.getByRole('button', { name: /Edit Proyek/i }).click();
    await expect(page.getByText(/Edit Metadata Proyek/i)).toBeVisible();
    await page.getByRole('button', { name: /Batal/i }).click();

    // Open Export dropdown
    await page.getByRole('button', { name: /Ekspor/i }).click();
    await expect(page.getByText(/Unduh Markdown/i)).toBeVisible();
    await expect(page.getByText(/Unduh DOCX/i)).toBeVisible();
    await expect(page.getByText(/Unduh JSON/i)).toBeVisible();
  });
});
