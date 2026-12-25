import { expect, test, type Page } from '@playwright/test';

declare global {
  interface Window {
    /** Run `n` animation frames on the virtual clock. */
    __step(n: number): void;
  }
}

/** Collect console errors and uncaught exceptions on the page. */
function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

/**
 * Replace the frame clock with a virtual one: animation frames run only when
 * the test calls `__step`, each 1/60 s apart. Frames are then deterministic
 * however slow the machine is.
 */
async function useVirtualClock(page: Page): Promise<void> {
  await page.addInitScript(() => {
    let now = 5000;
    let queue: [number, FrameRequestCallback][] = [];
    let nextId = 0;
    performance.now = () => now;
    window.requestAnimationFrame = (cb) => {
      queue.push([++nextId, cb]);
      return nextId;
    };
    window.cancelAnimationFrame = (id) => {
      queue = queue.filter(([i]) => i !== id);
    };
    window.__step = (n) => {
      for (let i = 0; i < n; i++) {
        now += 1000 / 60;
        const due = queue;
        queue = [];
        for (const [, cb] of due) cb(now);
      }
    };
  });
}

const step = (page: Page, frames: number) => page.evaluate((n) => window.__step(n), frames);

/** The canvas as shown, with the CSS fade-in of the page finished. */
async function frame(page: Page): Promise<string> {
  const png = await page.locator('canvas.fx.ready').screenshot({
    animations: 'disabled',
    style: '.center { visibility: hidden }', // the text over it changes too
  });
  return png.toString('base64');
}

/** Load the page on the virtual clock. */
async function load(page: Page): Promise<void> {
  await useVirtualClock(page);
  await page.goto('/');
  await expect(page.locator('canvas.fx.ready')).toHaveCount(1);
}

/** Open a link's item, or close it, and wait until the page has been told. */
async function toggle(page: Page, fx: string): Promise<void> {
  const item = page.locator(`[data-fx="${fx}"]`);
  const told = item.evaluate((d) => new Promise<void>((done) => d.addEventListener('toggle', () => done(), { once: true })));
  await item.locator('summary').click();
  await told;
}

// CI renders WebGL on the CPU (about 75 ms a frame at 1280x720), so draw
// small frames to keep the tests quick.
test.use({ viewport: { width: 640, height: 360 } });

/** The page loads fonts from Google; keep tests offline, with nobody to call. */
test.beforeEach(async ({ page }) => {
  await page.route('https://call.test/status', (route) => route.fulfill({ json: { state: 'off' }, headers: { 'access-control-allow-origin': '*' } }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.fulfill({ status: 200, body: '' }));
});

test('renders the moon shader and reveals the page', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto('/');
  await expect(page.locator('canvas.fx.ready')).toHaveCount(1);
  await expect(page.locator('.bgcover.loaded')).toHaveCount(1);
  await expect(page.locator('h1')).toHaveText('Karl Keefer');
  await expect(page.locator('.center [data-fx]')).toHaveCount(6);
  expect(errors).toEqual([]);
});

test('animates the idle drift', async ({ page }) => {
  await load(page);
  await step(page, 60);
  const a = await frame(page);
  await step(page, 60);
  expect(await frame(page)).not.toEqual(a);
});

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('holds still until a link is opened, then animates its effect', async ({ page }) => {
    const errors = trackErrors(page);
    await load(page);

    // With no link active the render loop stops, so the frame holds.
    await step(page, 120);
    const still = await frame(page);
    await step(page, 60);
    expect(await frame(page)).toEqual(still);

    await toggle(page, 'crazysauce');
    await step(page, 30);
    const open = await frame(page);
    expect(open).not.toEqual(still);
    await step(page, 30);
    expect(await frame(page)).not.toEqual(open); // the effect animates

    // Closing it fades the effect out, then the frame holds again.
    await toggle(page, 'crazysauce');
    await step(page, 300);
    const settled = await frame(page);
    await step(page, 60);
    expect(await frame(page)).toEqual(settled);
    expect(errors).toEqual([]);
  });
});

test('shows a different effect for every link', async ({ page }) => {
  // Each link is opened on a fresh page for the same number of frames, so
  // the shader time matches and only the effect can make frames differ.
  // Effects ease in at a rate of 7/s, so 30 frames bring one to 97%.
  const frames: string[] = [];
  const shoot = async (link?: string) => {
    await load(page);
    if (link) await toggle(page, link);
    await step(page, 30);
    frames.push(await frame(page));
  };
  await shoot();
  await shoot(); // the same view twice gives the same frame
  expect(frames[1]).toEqual(frames[0]);
  frames.pop();
  for (const fx of ['health-learn', 'branch-and-merge', 'crazysauce', 'keef-le-beef', 'travel-map', 'email']) {
    await shoot(fx);
  }
  expect(new Set(frames).size).toBe(frames.length);
});

test('opens one link at a time, to a few words and where it goes', async ({ page }) => {
  await page.goto('/');
  const film = page.getByRole('link', { name: 'crazysauce.com' });
  await expect(film).toBeHidden();
  await toggle(page, 'crazysauce');
  await expect(film).toBeVisible();
  await expect(film).toHaveAttribute('href', 'https://crazysauce.com');
  await toggle(page, 'health-learn');
  await expect(page.getByRole('link', { name: 'healthlearn.org' })).toBeVisible();
  await expect(film).toBeHidden();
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
