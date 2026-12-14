import { expect, test } from '@playwright/test';

test('create a routine, start it, change it, and update the routine', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Routines' }).click();
  await page.getByRole('button', { name: '+ New' }).click();
  await page.getByLabel('Routine name').fill('Push Day');
  await page.getByLabel('Routine name').blur();
  await page.getByRole('button', { name: '+ Add exercise' }).click();
  await page.getByPlaceholder('Search exercises').fill('bench press');
  await page.getByRole('button', { name: /^Bench Press/ }).click();
  await page.getByPlaceholder('Search exercises').fill('lateral raise');
  await page.getByRole('button', { name: /^Lateral Raise/ }).click();
  await page.getByRole('button', { name: 'Add 2' }).click();
  await page.getByLabel('Set 1 weight').first().fill('135');
  await page.getByLabel('Set 1 reps').first().fill('8');
  await page.getByLabel('Set 1 reps').first().blur();
  await page.screenshot({ path: 'test-results/shot-routine-editor.png' });
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Bench Press, Lateral Raise')).toBeVisible();
  await page.screenshot({ path: 'test-results/shot-routines.png' });

  await page.getByRole('button', { name: 'Start Push Day' }).click();
  await expect(page.locator('.wk-name')).toHaveText('Push Day');
  await expect(page.locator('.ex-title')).toHaveText(['Bench Press', 'Lateral Raise']);
  const bench = page.locator('.ex-card').first();
  await expect(bench.getByRole('button', { name: 'Weight' }).first()).toHaveText('135');
  // one tap logs the planned set
  await bench.getByRole('button', { name: 'Log set' }).first().click();
  await expect(bench.locator('.set-row').first()).toHaveClass(/done/);

  // remove lateral raise
  await page.getByRole('button', { name: 'Lateral Raise options' }).click();
  await page.getByRole('button', { name: 'Remove exercise' }).click();
  await page.getByRole('button', { name: 'Finish' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Finish' }).click();
  await expect(page.getByText('Update “Push Day”?')).toBeVisible();
  await expect(page.getByText('Remove Lateral Raise')).toBeVisible();
  await expect(page.getByText('Bench Press: 3 → 1 sets')).toBeVisible();
  await page.screenshot({ path: 'test-results/shot-update-routine.png' });
  await page.getByRole('button', { name: 'Update routine' }).click();
  await expect(page.getByText('Routine updated.')).toBeVisible();
  await expect(page.getByText('Start a routine')).toBeVisible();
  await expect(page.locator('.routine-sub')).toHaveText('Bench Press');
});
