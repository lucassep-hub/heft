import { expect, test, type Page } from '@playwright/test';

const key = (page: Page, k: string) => page.getByTestId('keypad').getByRole('button', { name: k, exact: true }).dispatchEvent('pointerdown');

async function quickWorkout(page: Page, weight: string, reps: string) {
  await page.getByRole('button', { name: 'Train' }).click();
  await page.getByRole('button', { name: 'Start empty workout' }).click();
  await page.getByRole('button', { name: '+ Add exercise' }).click();
  await page.getByPlaceholder('Search exercises').fill('overhead press');
  await page.getByRole('button', { name: /^Overhead Press/ }).click();
  await page.getByRole('button', { name: 'Add 1' }).click();
  await page.getByRole('button', { name: 'Weight' }).first().click();
  for (const k of weight) await key(page, k);
  await page.getByTestId('keypad').getByRole('button', { name: 'Next' }).dispatchEvent('pointerdown');
  for (const k of reps) await key(page, k);
  await page.getByTestId('keypad').getByRole('button', { name: 'Log' }).dispatchEvent('pointerdown');
  await expect(page.locator('.set-row.done')).toHaveCount(1);
  await page.getByRole('button', { name: 'Finish' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Finish' }).click();
  await expect(page.getByText('Workout saved')).toBeVisible();
}

test('PRs are detected, shown, and follow edits in history', async ({ page }) => {
  await page.goto('/');
  await quickWorkout(page, '95', '5');
  await expect(page.getByText('New personal records')).toHaveCount(0); // first time is a baseline
  await page.getByRole('button', { name: 'Done' }).click();
  await quickWorkout(page, '100', '5');
  await expect(page.getByText('New personal records')).toBeVisible();
  await expect(page.getByText('Heaviest weight 100 lb')).toBeVisible();
  await page.screenshot({ path: 'test-results/shot-pr.png' });

  await page.getByRole('button', { name: 'History' }).click();
  await expect(page.locator('.hist-card')).toHaveCount(2);
  await expect(page.locator('.hist-card').first().locator('.pr-badge')).toBeVisible();
  await page.screenshot({ path: 'test-results/shot-history.png' });

  // edit the older workout to 105: the newer one loses its PR badge
  await page.locator('.hist-card').nth(1).click();
  await page.getByLabel('Set 1 weight').fill('105');
  await page.getByLabel('Set 1 weight').blur();
  await expect(page.locator('.pr-badge')).toHaveCount(0);
  await page.getByRole('button', { name: '‹ Back' }).click();
  await expect(page.locator('.hist-card .pr-badge')).toHaveCount(0);

  // calendar
  await page.getByRole('button', { name: 'Calendar' }).click();
  await expect(page.locator('.cal-day.has')).toHaveCount(1);
  await page.locator('.cal-day.has').click();
  await expect(page.locator('.hist-card')).toHaveCount(2);
  await page.screenshot({ path: 'test-results/shot-calendar.png' });

  // delete a workout
  await page.locator('.hist-card').first().click();
  await page.getByRole('button', { name: 'Delete workout' }).click();
  await page.getByRole('button', { name: 'Tap again to delete for good' }).click();
  await page.getByRole('button', { name: 'List' }).click();
  await expect(page.locator('.hist-card')).toHaveCount(1);
});
