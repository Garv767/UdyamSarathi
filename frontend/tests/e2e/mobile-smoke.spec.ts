import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 } });

test.describe('UdyamSarathi 390px mobile smoke flow', () => {
  test('renders all 4 tabs with zero horizontal overflow and zero console errors', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(process.env.E2E_BASE_URL || 'http://localhost:5173');

    // Check zero horizontal scrolling on initial load
    const hasOverflow = () =>
      page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
    expect(await hasOverflow()).toBe(false);

    // Open mobile menu and visit each tab
    for (const label of [
      /schemes|योजना|திட்டங்கள்/i,
      /loan report|लोन रिपोर्ट|கடன் அறிக்கை/i,
      /photo ledger|फ़ोटो बही-खाता|புகைப்படக் கணக்கு/i,
      /idea stress-test|बिज़नेस जाँच|தொழில் ஆய்வு/i,
    ]) {
      await page.getByRole('button', { name: /toggle navigation menu/i }).click();
      await page.getByRole('button', { name: label }).first().click();
      expect(await hasOverflow()).toBe(false);
    }

    // Verify 1-click fatal flaw trigger exists on mobile home tab
    await expect(
      page.getByRole('button', { name: /50.*60/i })
    ).toBeVisible();

    expect(errors).toEqual([]);
  });
});
