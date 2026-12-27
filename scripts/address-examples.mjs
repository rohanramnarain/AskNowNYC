import assert from 'node:assert/strict';

export const addressCases = [
  ['Manhattan', '101 Post Av', '101 Post Ave, Manhattan 10034'],
  ['Bronx', '851 Grand Concou', '851 Grand Conc, Bronx 10451'],
  ['Brooklyn', '360 Adams St', '360 Adams St, Brooklyn 11201'],
  ['Queens west', '8927 118th St', '89-27 118 St, Queens 11418'],
  ['Queens east', '21955 67th Ave', '219-55 67 Ave, Queens 11364'],
  ['Staten Island', '10 Richmond Ter', '10 Richmond Ter, Staten Island 10301'],
].map(([label, prompt, evidence]) => ['autocomplete', label, prompt, evidence, 'address']);

export async function selectAddress(page, prompt, evidence) {
  const field = page.getByRole('textbox', { name: 'Your question' });
  const prefix = 'Where can I sit near ';
  await field.fill(prefix);
  await field.pressSequentially(prompt);
  const option = page.getByRole('option', { name: new RegExp(evidence.replace(', ', '.*')) }).first();
  await option.waitFor();
  if (await page.evaluate(() => navigator.maxTouchPoints)) await option.tap();
  else {
    const target = await option.getAttribute('id');
    for (let i = 0; i < 6 && await field.getAttribute('aria-activedescendant') !== target; i++) {
      await field.press('ArrowDown');
    }
    assert.equal(await field.getAttribute('aria-activedescendant'), target);
    await field.press('Enter');
  }
  assert.equal(await field.inputValue(), prefix + evidence);
}
