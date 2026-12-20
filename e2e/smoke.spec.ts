import { expect, test, type Page } from '@playwright/test';

/** Collect console errors and uncaught exceptions on the page. */
function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

/** The page loads fonts from Google; keep tests offline and deterministic. */
test.beforeEach(async ({ page }) => {
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.fulfill({ status: 200, body: '' }));
});

test('renders the moon shader and reveals the page', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto('/');
  await expect(page.locator('canvas.fx.ready')).toHaveCount(1);
  await expect(page.locator('.bgcover.loaded')).toHaveCount(1);
  await expect(page.locator('h1')).toHaveText('Karl Keefer');
  await expect(page.locator('.center a[data-fx]')).toHaveCount(6);
  expect(errors).toEqual([]);
});

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('holds still until a link is hovered, then animates its effect', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/');
    const canvas = page.locator('canvas.fx.ready');
    await expect(canvas).toHaveCount(1);
    await page.mouse.move(5, 5);

    // With reduced motion and no link active the render loop stops, so
    // successive frames are identical.
    await page.waitForTimeout(500);
    const still = await canvas.screenshot();
    await page.waitForTimeout(300);
    expect(await canvas.screenshot()).toEqual(still);

    await page.getByRole('link', { name: 'Crazysauce' }).hover();
    await page.waitForTimeout(600);
    const hovered = await canvas.screenshot();
    expect(hovered).not.toEqual(still);

    // Leaving the link settles back to the still frame's look.
    await page.mouse.move(5, 5);
    await page.waitForTimeout(1500);
    const settled = await canvas.screenshot();
    await page.waitForTimeout(300);
    expect(await canvas.screenshot()).toEqual(settled);
    expect(errors).toEqual([]);
  });
});

test('shows a different effect for every link', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const canvas = page.locator('canvas.fx.ready');
  await expect(canvas).toHaveCount(1);
  await page.mouse.move(5, 5);
  await page.waitForTimeout(500);
  const shots = [await canvas.screenshot()];
  for (const link of await page.locator('.center a[data-fx]').all()) {
    await link.hover();
    await page.waitForTimeout(700);
    shots.push(await canvas.screenshot());
    await page.mouse.move(5, 5);
    await page.waitForTimeout(1200);
  }
  // Every hovered frame differs from the idle frame and from each other.
  const unique = new Set(shots.map((s) => s.toString('base64')));
  expect(unique.size).toBe(shots.length);
});

test('falls back to the plain CSS background without WebGL', async ({ page }) => {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      if (type.includes('webgl')) return null;
      return (getContext as (...args: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof getContext;
  });
  const errors = trackErrors(page);
  await page.goto('/');
  await expect(page.locator('.bgcover.loaded')).toHaveCount(1);
  await expect(page.locator('canvas')).toHaveCount(0);
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundImage);
  expect(bg).toContain('/img/moon.jpg');
  expect(errors).toEqual([]);
});

test('serves the static files', async ({ request }) => {
  for (const path of ['/map.html', '/img/moon.jpg', '/favicon.ico', '/CNAME', '/.well-known/keybase.txt']) {
    const res = await request.get(path);
    expect(res.status(), path).toBe(200);
  }
  expect((await (await request.get('/CNAME')).text()).trim()).toBe('karlkeefer.com');
});
