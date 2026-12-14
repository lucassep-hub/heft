import { expect, test } from '@playwright/test';

test('exercise charts and weekly sets per muscle', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Start empty workout' })).toBeVisible();
  // seed 10 weeks of bench history straight into IndexedDB
  await page.evaluate(async () => {
    const db: IDBDatabase = await new Promise((res, rej) => { const r = indexedDB.open('heft'); r.onsuccess = () => res(r.result); r.onerror = rej; });
    const tx = db.transaction('workouts', 'readwrite');
    const now = Date.now();
    for (let i = 0; i < 10; i++) {
      const t = now - (9 - i) * 7 * 86400000 - 3600000;
      const kg = (135 + i * 5) * 0.45359237;
      tx.objectStore('workouts').put({
        id: `seed${i}`, name: 'Push', status: 'done', startedAt: t, endedAt: t + 3600000, exerciseIds: ['bench-press'],
        items: [{ id: `i${i}`, exerciseId: 'bench-press', sets: [
          { id: `w${i}`, type: 'warmup', weight: 20, reps: 10, rpe: null, done: true },
          { id: `a${i}`, type: 'working', weight: kg, reps: 8, rpe: null, done: true },
          { id: `b${i}`, type: 'working', weight: kg, reps: 7, rpe: null, done: true },
        ] }],
      });
    }
    await new Promise((res) => { tx.oncomplete = res; });
  });
  await page.reload();
  await expect(page.getByText('Sets per muscle · This week')).toBeVisible();
  await expect(page.locator('.bar-row', { hasText: 'Chest' }).locator('.bar-val')).toHaveText('2');
  await expect(page.locator('.bar-row', { hasText: 'Triceps' }).locator('.bar-val')).toHaveText('1');
  await page.locator('.weekly').screenshot({ path: 'test-results/shot-weekly.png' });

  await page.getByRole('button', { name: 'Exercises' }).click();
  await page.getByPlaceholder('Search exercises').fill('bench press');
  await page.getByRole('button', { name: /^Bench Press/ }).click();
  await expect(page.locator('.chart')).toHaveCount(3);
  await expect(page.locator('.stats b').first()).toHaveText('180');
  await expect(page.locator('.chart-value').first()).toHaveText('180');
  await page.getByRole('button', { name: 'All' }).click();
  await page.screenshot({ path: 'test-results/shot-charts.png', fullPage: true });
  // tap a point for its value
  const box = (await page.locator('.chart-box').first().boundingBox())!;
  await page.mouse.move(box.x + 46, box.y + 50);
  await expect(page.locator('.chart-value').first()).toHaveText('135');
});
