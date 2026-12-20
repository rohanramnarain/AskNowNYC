import assert from 'node:assert/strict';

export async function checkMapPreview({ page, context, map, list, name, summary, source, mobile, requests }) {
  const stage = map.locator('.district-map-stage');
  const marker = stage.getByRole('button', { name: `1. ${name}`, exact: true });
  const tooltip = stage.getByRole('tooltip');
  const card = map.getByRole('region', { name, exact: true });
  const mapToggle = page.getByRole('button', { name }).and(page.locator('[aria-pressed]'));
  const row = list.getByRole('listitem').filter({ has: mapToggle });
  const item = row.getByRole('button', { name }).and(mapToggle);
  const requestCount = requests.length;
  await context.setOffline(true);

  if (mobile) {
    await marker.tap();
    assert.equal(await tooltip.count(), 0);
    assert.ok(await card.evaluate(element => {
      const rect = element.getBoundingClientRect();
      const map = element.closest('figure').querySelector('.district-map-stage').getBoundingClientRect();
      return rect.top >= map.bottom && rect.bottom <= innerHeight;
    }), 'The touch details should be visible below the map');
  } else {
    await marker.hover();
    await tooltip.getByText(name, { exact: true }).waitFor();
    for (const expected of summary) assert.match(await tooltip.innerText(), expected);
    assert.equal(await row.getAttribute('data-active'), 'true');
    assert.ok(await tooltip.evaluate(element => {
      const preview = element.getBoundingClientRect();
      const stage = element.parentElement.getBoundingClientRect();
      return preview.left >= stage.left && preview.right <= stage.right && preview.top >= stage.top && preview.bottom <= stage.bottom;
    }), 'The preview must fit inside the map');
    await tooltip.hover();
    await page.waitForTimeout(200);
    assert.ok(await tooltip.isVisible(), 'The pointer can move onto the preview');
    await page.keyboard.press('Escape');
    await tooltip.waitFor({ state: 'hidden' });

    await item.hover();
    assert.equal(await marker.getAttribute('data-active'), 'true');
    await page.mouse.move(0, 0);
    await tooltip.waitFor({ state: 'hidden' });
    await marker.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await tooltip.waitFor();
    assert.equal(await row.getAttribute('data-active'), 'true');
    await marker.press('Enter');
    assert.equal(await card.evaluate(element => document.activeElement === element), true);
  }

  for (const expected of summary) assert.match(await card.innerText(), expected);
  assert.equal(await marker.getAttribute('aria-pressed'), 'true');
  assert.equal(await item.getAttribute('aria-pressed'), 'true');
  assert.equal(await row.getAttribute('data-active'), 'true');
  const sourceLink = card.locator(`a[href="${source}"]`);
  assert.equal(await sourceLink.getAttribute('rel'), 'noreferrer');
  assert.equal(await sourceLink.getAttribute('target'), '_blank');
  if (mobile) await card.getByRole('button', { name: 'Close map details' }).tap();
  else {
    await page.keyboard.press('Escape');
    assert.equal(await marker.evaluate(element => document.activeElement === element), true);
  }
  await card.waitFor({ state: 'hidden' });
  assert.equal(await row.getAttribute('data-active'), 'false');
  assert.equal(await requests.length, requestCount, 'Map previews and details must make no network requests');
  await context.setOffline(false);
}
