import { expect, test, type Page, type WebSocketRoute } from '@playwright/test';

// The build calls https://call.test (playwright.config.ts); these answer for it.

test.use({
  permissions: ['microphone'],
  launchOptions: {
    args: [
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
    ],
  },
});

async function load(page: Page, state: 'open' | 'off' | 'gone'): Promise<void> {
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.fulfill({ status: 200, body: '' }));
  await page.route('https://call.test/status', (route) =>
    state === 'gone' ? route.abort() : route.fulfill({ json: { state }, headers: { 'access-control-allow-origin': '*' } }),
  );
  await page.goto('/');
  await expect(page.locator('.bgcover.loaded')).toHaveCount(1);
}

/** A second of a 200 Hz tone, as the server sends speech. */
const tone = () => {
  const pcm = Int16Array.from({ length: 24000 }, (_, i) => 9000 * Math.sin((2 * Math.PI * 200 * i) / 24000));
  return Buffer.from(pcm.buffer);
};

const place = (page: Page) => page.evaluate(() => document.documentElement.dataset['call']);

test('calls AI Karl, shows what is said, and hangs up', async ({ page }) => {
  let server!: WebSocketRoute;
  let heardBytes = 0;
  let closed = false;
  await page.routeWebSocket('wss://call.test/call', (ws) => {
    server = ws;
    ws.onMessage((data) => {
      if (typeof data !== 'string') heardBytes += data.length;
    });
    ws.onClose(() => (closed = true));
    ws.send(JSON.stringify({ type: 'ready', seconds: 180 }));
    ws.send(JSON.stringify({ type: 'speaking', id: 1 }));
    ws.send(JSON.stringify({ type: 'text', id: 1, text: "Hey, what's up?" }));
    ws.send(tone());
    ws.send(JSON.stringify({ type: 'spoken', id: 1 }));
  });
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await load(page, 'open');
  await expect.poll(() => place(page)).toBe('waiting');
  await page.getByRole('button', { name: 'Call AI Karl' }).click();
  await expect.poll(() => place(page)).toBe('live');
  await expect(page.locator('.call-words')).toHaveText("Hey, what's up?");
  await expect.poll(() => heardBytes).toBeGreaterThan(24000); // half a second of microphone

  server.send(JSON.stringify({ type: 'hearing' }));
  server.send(JSON.stringify({ type: 'partial', firm: 'Who', text: 'is' }));
  await expect(page.locator('.call-words p[data-who="visitor"] .rest')).toHaveText(' is');
  if (process.env['SHOT']) await page.screenshot({ path: process.env['SHOT'] });
  server.send(JSON.stringify({ type: 'heard', text: 'Who is this?' }));
  await expect(page.locator('.call-words p[data-who="visitor"]')).toHaveText('Who is this?');
  // On a wide screen the links stay usable in a call.
  await page.locator('[data-fx="crazysauce"] summary').click();
  await expect(page.getByRole('link', { name: 'crazysauce.com' })).toBeVisible();

  await page.getByRole('button', { name: 'End the call' }).click();
  await expect(page.getByRole('status')).toContainText('Call ended');
  await expect.poll(() => closed).toBe(true);
  await expect.poll(() => place(page)).toBe('waiting');
  expect(errors).toEqual([]);
});

test('says so when the line is busy, and can call again', async ({ page }) => {
  await page.routeWebSocket('wss://call.test/call', (ws) => ws.send(JSON.stringify({ type: 'bye', reason: 'busy' })));
  await load(page, 'open');
  const start = page.getByRole('button', { name: 'Call AI Karl' });
  await start.click();
  await expect(page.getByRole('status')).toContainText('Line is busy');
  await expect(start).toBeVisible();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 664 } });

  test('the call takes over the page, then gives it back', async ({ page }) => {
    await page.routeWebSocket('wss://call.test/call', (ws) => ws.send(JSON.stringify({ type: 'ready', seconds: 180 })));
    await load(page, 'open');
    await page.getByRole('button', { name: 'Call AI Karl' }).click();
    await expect.poll(() => place(page)).toBe('live');
    await expect(page.locator('.center')).toBeHidden();
    await page.getByRole('button', { name: 'End the call' }).click();
    await expect(page.locator('.center')).toBeVisible();
  });
});

for (const state of ['off', 'gone'] as const) {
  test(`shows no phone when the server is ${state}`, async ({ page }) => {
    const asked = page.waitForRequest('https://call.test/status');
    await load(page, state);
    await asked;
    await page.waitForTimeout(300);
    await expect(page.locator('.call-phone')).toHaveCount(0);
  });
}
