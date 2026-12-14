import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

test('settings: plate calculator, units, export and import', async ({ page }) => {
  await page.goto('/');
  // log one quick set so there is data to export
  await page.getByRole('button', { name: 'Start empty workout' }).click();
  await page.getByRole('button', { name: '+ Add exercise' }).click();
  await page.getByPlaceholder('Search exercises').fill('back squat');
  await page.getByRole('button', { name: /^Back Squat/ }).click();
  await page.getByRole('button', { name: 'Add 1' }).click();
  await page.getByRole('button', { name: 'Weight' }).first().click();
  for (const k of ['2', '2', '5']) await page.getByTestId('keypad').getByRole('button', { name: k, exact: true }).dispatchEvent('pointerdown');
  await page.getByTestId('keypad').getByRole('button', { name: 'Next' }).dispatchEvent('pointerdown');
  await page.getByTestId('keypad').getByRole('button', { name: '5', exact: true }).dispatchEvent('pointerdown');
  await page.getByTestId('keypad').getByRole('button', { name: 'Log' }).dispatchEvent('pointerdown');

  // press and hold the weight for plates
  const weight = page.locator('.set-row').first().getByRole('button', { name: 'Weight' });
  const b = (await weight.boundingBox())!;
  await page.mouse.move(b.x + 10, b.y + 10);
  await page.mouse.down();
  await page.waitForTimeout(600);
  await page.mouse.up();
  await expect(page.getByTestId('plate-list')).toHaveText('45 + 45');
  await page.screenshot({ path: 'test-results/shot-plates.png' });
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Finish' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Finish' }).click();

  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Open plate calculator' }).click();
  await page.getByLabel('Target weight in lb').fill('315');
  await expect(page.getByTestId('plate-list')).toHaveText('45 + 45 + 45');
  await page.getByRole('button', { name: 'Close' }).click();

  // export JSON (desktop path = download)
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Export everything/ }).click()]);
  const path = await dl.path();
  const backup = JSON.parse(readFileSync(path!, 'utf8'));
  expect(backup.app).toBe('heft');
  expect(backup.workouts).toHaveLength(1);
  const [csvDl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /CSV\)/ }).click()]);
  expect(readFileSync((await csvDl.path())!, 'utf8')).toContain('Back Squat,1,working,225,lb,5');

  // switch to kg and check the history shows kg
  await page.getByRole('button', { name: 'kg', exact: true }).click();
  await expect(page.getByLabel('Bar weight (kg)')).toHaveValue('20.4');

  // erase, then restore the backup
  await page.getByRole('button', { name: 'Erase all data…' }).click();
  await page.getByRole('button', { name: /Continue\?/ }).click();
  await page.getByRole('button', { name: 'Erase everything now' }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByText('0 workouts and 0 routines')).toBeVisible();
  await page.getByTestId('import-file').setInputFiles(path!);
  await expect(page.getByRole('status')).toHaveText(/Restored 1 workouts?/);
  await page.getByRole('button', { name: 'History' }).click();
  await expect(page.locator('.hist-card')).toHaveCount(1);

  // light theme
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Light' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.screenshot({ path: 'test-results/shot-settings-light.png' });
});
