import { expect, test, type Page } from '@playwright/test';

const key = (page: Page, k: string) => page.getByTestId('keypad').getByRole('button', { name: k, exact: true }).dispatchEvent('pointerdown');

test('log a workout, survive a reload, then confirm last time with one tap', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start empty workout' }).click();
  await page.getByRole('button', { name: '+ Add exercise' }).click();
  await page.getByPlaceholder('Search exercises').fill('bench press');
  await page.getByRole('button', { name: /^Bench Press/ }).click();
  await page.getByRole('button', { name: 'Add 1' }).click();
  await expect(page.locator('.ex-title')).toHaveText('Bench Press');
  await expect(page.locator('.set-row')).toHaveCount(3);

  // Set 1: 135 x 8 via keypad
  await page.getByRole('button', { name: 'Weight' }).first().click();
  for (const k of ['1', '3', '5']) await key(page, k);
  await page.getByTestId('keypad').getByRole('button', { name: 'Next' }).dispatchEvent('pointerdown');
  await key(page, '8');
  await page.getByTestId('keypad').getByRole('button', { name: 'Log' }).dispatchEvent('pointerdown');
  await expect(page.getByTestId('keypad')).toBeHidden();
  await expect(page.locator('.set-row').nth(0)).toHaveClass(/done/);
  await expect(page.getByTestId('rest-bar')).toBeVisible();
  await page.screenshot({ path: 'test-results/shot-logging.png' });

  // Set 2: copy set 1 with "+ Add set" style values? Set 2 is empty, enter 6 reps with +5 weight
  await page.getByRole('button', { name: 'Weight' }).nth(1).click();
  for (const k of ['1', '3', '5']) await key(page, k);
  await page.getByTestId('keypad').getByRole('button', { name: 'plus 5' }).dispatchEvent('pointerdown');
  await page.getByTestId('keypad').getByRole('button', { name: /reps/ }).dispatchEvent('pointerdown');
  await key(page, '6');
  await page.screenshot({ path: 'test-results/shot-keypad.png' });
  await page.getByTestId('keypad').getByRole('button', { name: 'Log' }).dispatchEvent('pointerdown');
  await expect(page.locator('.set-row').nth(1)).toHaveClass(/done/);
  await expect(page.locator('.set-row').nth(1).getByRole('button', { name: 'Weight' })).toHaveText('140');

  // Close the app mid-workout: everything is still there
  await page.reload();
  await expect(page.locator('.set-row')).toHaveCount(3);
  await expect(page.locator('.set-row.done')).toHaveCount(2);
  await expect(page.getByTestId('rest-bar')).toBeVisible();

  await page.getByRole('button', { name: 'Finish' }).click();
  await expect(page.getByText('1 unlogged set will be left out.')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Finish' }).click();
  await expect(page.getByText('Workout saved')).toBeVisible();

  // Next session: last time shown and pre-filled; one tap logs it
  await page.getByRole('button', { name: 'Start empty workout' }).click();
  await page.getByRole('button', { name: '+ Add exercise' }).click();
  await page.getByRole('button', { name: /^Bench Press.*Recent/ }).click();
  await page.getByRole('button', { name: 'Add 1' }).click();
  const rows = page.locator('.set-row');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0).locator('.set-prev')).toHaveText('135 × 8');
  await expect(rows.nth(1).locator('.set-prev')).toHaveText('140 × 6');
  await rows.nth(0).getByRole('button', { name: 'Log set' }).click();
  await expect(rows.nth(0)).toHaveClass(/done/);
  await expect(rows.nth(0).getByRole('button', { name: 'Reps' })).toHaveText('8');
  await page.screenshot({ path: 'test-results/shot-prefill.png' });
});

test('set types cycle and warm-ups show W', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start empty workout' }).click();
  await page.getByRole('button', { name: '+ Add exercise' }).click();
  await page.getByRole('button', { name: /^Deadlift/ }).click();
  await page.getByRole('button', { name: 'Add 1' }).click();
  const chip = page.locator('.set-chip').first();
  await expect(chip).toHaveText('1');
  await chip.click();
  await expect(chip).toHaveText('W');
  await expect(page.locator('.set-chip').nth(1)).toHaveText('1');
  await chip.click();
  await expect(chip).toHaveText('D');
  await chip.click();
  await expect(chip).toHaveText('F');
});

test('superset and custom exercise', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start empty workout' }).click();
  await page.getByRole('button', { name: '+ Add exercise' }).click();
  await page.getByPlaceholder('Search exercises').fill('zottman');
  await page.getByRole('button', { name: /New exercise/ }).click();
  await page.getByRole('button', { name: 'Biceps', exact: true }).first().click();
  await page.getByRole('button', { name: 'Dumbbell', exact: true }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByPlaceholder('Search exercises').fill('rope pushdown');
  await page.getByRole('button', { name: /^Rope Pushdown/ }).click();
  await page.getByRole('button', { name: 'Add as superset' }).click();
  await expect(page.locator('.block.superset .ex-card')).toHaveCount(2);
  await expect(page.locator('.ex-title').first()).toHaveText('zottman');
});

test('works offline after first visit', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Start empty workout' })).toBeVisible();
  await context.setOffline(false);
});
