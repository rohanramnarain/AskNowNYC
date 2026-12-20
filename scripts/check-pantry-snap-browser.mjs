import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const local = 'http://127.0.0.1:4248';
const origin = process.argv[2] ? new URL(process.argv[2]).origin : local;
const access = 'https://access.nyc.gov';
const mta = 'https://www.mta.info/elevator-escalator-status';
const program = '/programs/supplemental-nutrition-assistance-program-snap/';
const { version, checkedDate, sourceDate } = JSON.parse(readFileSync(new URL('../public/foodscape/PROVENANCE.json', import.meta.url)));
const sites = ['NEXT STEP COMMUNITY CHURCH', 'THE TEMPLE OF RESTORATION TTOR FOOD PANTRY (FP)', 'FEEDING THE VULNERABLE-FORT GREENE'];
const expected = {
  en: {
    prefix: 'Which food pantries near 360 Adams St',
    remaining: ', Brooklyn, serve on Saturdays, and how do I apply for SNAP?',
    reply: 'Food help near you',
    count: '3 sites match the published schedule',
    empty: 'No matching hours in this snapshot',
    unknown: 'Hours unavailable for this request. Check with the site.',
    hours: [/Saturday · 9 AM–10:30 AM · 2nd, 3rd, and 4th of each month/, /Saturday · 10 AM–1 PM/, /Saturday · 9 AM–1 PM/],
    mismatch: /Call to confirm the location/,
    action: 'Help buying groceries with SNAP',
    station: 'Nearby step-free station',
    share: 'Share',
    shareLink: 'Share link',
    copied: 'Link copied.',
    original: 'Original sources and filters',
    reset: 'New question',
    remoteHeadings: ['How to apply', 'Get help'],
  },
  es: {
    prefix: '¿Qué despensas de alimentos cerca de 360 Adams St',
    remaining: ', Brooklyn, atienden los sábados y cómo solicito SNAP?',
    reply: 'Ayuda alimentaria cerca de ti',
    count: '3 lugares coinciden con el horario publicado',
    empty: 'No hay horarios que coincidan en este directorio',
    unknown: 'Horario no disponible para esta búsqueda. Consulta con el lugar.',
    hours: [/sábado · 9 a\. m\.–10:30 a\. m\. · 2\.º, 3\.º y 4\.º de cada mes/, /sábado · 10 a\. m\.–1 p\. m\./, /sábado · 9 a\. m\.–1 p\. m\./],
    mismatch: /Llama para confirmar la dirección/,
    action: 'Ayuda para comprar alimentos con SNAP',
    station: 'Estación cercana sin escalones',
    share: 'Compartir',
    shareLink: 'Compartir enlace',
    copied: 'Enlace copiado.',
    original: 'Fuentes y filtros del enlace original',
    reset: 'Nueva pregunta',
    remoteHeadings: ['Cómo presentar una solicitud', 'Obtenga ayuda'],
  },
};
const privateText = /360(?:[,+\s]|%20)+adams|brooklyn(?:[,+\s]|%20)+11201|40\.6939|73\.9892|101 post ave|which food pantries|qué despensas/i;
const appAsset = /^\/(?:$|favicon\.ico$|assets\/[\w.-]+$|data\/[\w.-]+$|addresses\/(?:manifest\.json|nyc-oti-[\w.-]+\.tsv\.gz)$|boundaries\/districts\.json$|foodscape\/(?:PROVENANCE\.json|sites-[\da-f]{16}\.json)$|bikestat\/(?:PROVENANCE\.json|map-[\da-f]{16}\.json\.gz)$|step-free\/(?:PROVENANCE\.json|stations-[\da-f]{16}\.json\.gz)$)/;

async function capture(request) {
  return { url: new URL(request.url()), headers: await request.allHeaders(), method: request.method(), body: request.postData() };
}

function verifyRequests(requests, externalOrigin) {
  for (const { url, headers, method, body } of requests) {
    assert.equal(method, 'GET');
    assert.equal(body, null);
    assert.doesNotMatch(decodeURIComponent(url.href) + JSON.stringify(headers), privateText);
    if (!externalOrigin) {
      assert.equal(url.origin, origin);
      assert.equal(url.search, '');
      assert.match(url.pathname, appAsset);
    } else {
      assert.equal(url.origin, externalOrigin);
      assert.equal(url.search, '');
      assert.equal(headers.referer, undefined);
      assert.equal(headers.origin, undefined);
    }
  }
}

async function check(browser, width) {
  const mobile = width < 600;
  const action = mobile ? 'tap' : 'click';
  const context = await browser.newContext({ viewport: { width, height: mobile ? 844 : 960 },
    hasTouch: mobile, isMobile: mobile, serviceWorkers: 'block' });
  try {
    if (!mobile) await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
    await context.addInitScript(isMobile => {
      Object.defineProperty(navigator, 'share', { configurable: true,
        value: isMobile ? async payload => { window.sharedPayload = payload; } : undefined });
      if (isMobile) Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    }, mobile);
    const lookups = [];
    let verifiedHandoffs = 0;
    let publicTarget;
    let verifiedMta = 0;
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.href === publicTarget && request.isNavigationRequest()) {
        // MTA may reject automated browsers. Verify the outbound navigation and its headers independently.
        return publicTarget === mta ? route.fulfill({ status: 200, contentType: 'text/html', body: '' }) : route.continue();
      }
      if (!publicTarget || url.origin === origin) lookups.push(await capture(request));
      return url.origin === origin ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    assert.ok((await page.goto(origin)).ok());
    const input = page.getByRole('textbox', { name: 'Your question' });
    const submit = page.getByRole('button', { name: 'Find food sites', exact: true });

    async function search(language, { autocomplete = false, question } = {}) {
      const copy = expected[language];
      await input.fill(question ?? copy.prefix + copy.remaining);
      if (autocomplete) {
        await input.evaluate((field, caret) => field.setSelectionRange(caret, caret), copy.prefix.length);
        await input.press('ArrowLeft');
        await input.press('ArrowRight');
        const option = page.getByRole('option').filter({ hasText: /^360 Adams St\s*,?\s*Brooklyn 11201$/i });
        await option.waitFor();
        if (mobile) await option.tap();
        else {
          await input.press('ArrowDown');
          await input.press('Enter');
        }
        assert.ok((await input.inputValue()).includes('360 Adams St, Brooklyn 11201'));
        assert.ok((await input.inputValue()).endsWith(copy.remaining.slice(', Brooklyn'.length)));
      }
      await submit[action]();
      const reply = page.getByRole('region', { name: copy.reply });
      await reply.waitFor();
      assert.equal(await reply.getAttribute('lang'), language);
      return reply;
    }

    async function verifyPantries(reply, language) {
      const copy = expected[language];
      await reply.getByText(copy.count, { exact: true }).waitFor();
      const map = reply.locator('.local-results-map');
      await map.locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
      assert.equal(await map.locator('.local-marker').count(), 3);
      const list = reply.locator('.food-location-list');
      assert.deepEqual(await list.locator('.food-location-name strong').allTextContents(), sites);
      const results = list.locator(':scope > ol > li');
      for (const [index, hours] of copy.hours.entries()) {
        await results.nth(index).getByText(hours).waitFor();
        assert.equal(await results.nth(index).locator('a[href^="tel:"]').count(), 1);
      }
      await results.nth(1).getByText(copy.mismatch).waitFor();
      assert.match(await results.nth(1).locator('a[href$="CFC_ACTIVE.pdf"]').getAttribute('href'), /^https:\/\/www\.nyc\.gov\//);
      const templePin = map.locator('.local-marker').nth(1);
      if (mobile) await templePin.tap();
      else await templePin.press('Enter');
      const pinDetails = map.getByRole('region', { name: sites[1] });
      await pinDetails.getByText(copy.mismatch).waitFor();
      assert.equal(await pinDetails.locator('a[href$="CFC_ACTIVE.pdf"]').count(), 1);
      const handoff = reply.getByRole('region', { name: copy.action });
      await handoff.waitFor();
      assert.ok(await handoff.evaluate(section =>
        Boolean(section.compareDocumentPosition(section.parentElement.querySelector('.food-location-list')) & Node.DOCUMENT_POSITION_PRECEDING)));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      return handoff;
    }

    async function verifyLinks(handoff, language) {
      const path = (language === 'es' ? '/es' : '') + program;
      const links = handoff.getByRole('link');
      assert.equal(await links.count(), 2);
      for (const [index, anchor] of ['how-to-apply', 'get-help'].entries()) {
        const href = access + path + '#' + anchor;
        assert.equal(await links.nth(index).getAttribute('href'), href);
        assert.equal(await links.nth(index).getAttribute('rel'), 'noreferrer');
        publicTarget = access + path;
        const [popup, response] = await Promise.all([
          page.waitForEvent('popup'),
          context.waitForEvent('response', res => res.request().isNavigationRequest() && new URL(res.url()).origin === access
            && new URL(res.url()).pathname === path),
          mobile ? links.nth(index).tap() : links.nth(index).press('Enter'),
        ]);
        try {
          assert.equal(response.status(), 200);
          await popup.waitForURL(href);
          assert.equal(await popup.locator('html').getAttribute('lang'), language);
          const heading = await popup.locator(`section[id="${anchor}"]`).getByRole('heading').first().textContent();
          assert.equal(heading.trim(), expected[language].remoteHeadings[index]);
          assert.equal(await popup.evaluate(() => document.referrer), '');
          verifyRequests([await capture(response.request())], access);
          verifiedHandoffs++;
        } finally {
          await popup.close();
          publicTarget = undefined;
        }
      }
    }

    async function verifyTransit(reply, language, openSource) {
      const label = expected[language].station;
      const button = reply.getByRole('button', { name: `${label} · ${sites[0]}` });
      assert.equal(await button.getAttribute('aria-expanded'), 'false');
      assert.equal(await reply.getByRole('button', { name: `${label} · ${sites[1]}` }).count(), 0);
      if (mobile) await button.tap();
      else await button.press('Enter');
      const panel = reply.getByRole('region', { name: `${label} · ${sites[0]}` });
      await panel.getByText('Atlantic Av-Barclays Ctr', { exact: true }).waitFor();
      await panel.getByText('2 / 3 / 4 / 5', { exact: true }).waitFor();
      await panel.getByText(/0\.\d{2} mi/).waitFor();
      const link = panel.getByRole('link');
      assert.equal(await link.getAttribute('href'), mta);
      assert.equal(await link.getAttribute('rel'), 'noreferrer');
      if (openSource) {
        publicTarget = mta;
        const [popup, response] = await Promise.all([
          page.waitForEvent('popup'),
          context.waitForEvent('response', res => res.url() === mta && res.request().isNavigationRequest()),
          mobile ? link.tap() : link.press('Enter'),
        ]);
        try {
          await popup.waitForURL(mta);
          assert.equal(await popup.evaluate(() => document.referrer), '');
          verifyRequests([await capture(response.request())], new URL(mta).origin);
          verifiedMta++;
        } finally {
          await popup.close();
          publicTarget = undefined;
        }
      }
      await button[action]();
      await panel.waitFor({ state: 'hidden' });
    }

    async function verifyShare(reply, language) {
      const copy = expected[language];
      const share = reply.getByRole('button', { name: copy.share, exact: true });
      const originalQuestion = await input.inputValue();
      if (language === 'en') await input.fill('Find food pantries near 101 Post Ave');
      for (const exact of [false, true]) {
        if (mobile) await page.evaluate(() => { window.sharedPayload = undefined; });
        if (exact) await share[action]();
        await share[action]();
        const consent = reply.getByRole('checkbox');
        assert.equal(await consent.isChecked(), false);
        if (exact) await consent[action]();
        const details = reply.locator('.food-source-record');
        assert.equal(await details.locator('code').textContent(), version);
        await details.getByText(language === 'en' ? /Published schedule for Saturday/i : /Horario publicado para sábado/i).waitFor();
        assert.equal(await details.getByRole('link').count(), 3);
        const beforeShare = lookups.length;
        await reply.getByRole('button', { name: copy.shareLink, exact: true })[action]();
        let url;
        if (mobile) {
          await page.waitForFunction(() => Boolean(window.sharedPayload));
          const payload = await page.evaluate(() => window.sharedPayload);
          assert.deepEqual(Object.keys(payload).sort(), ['title', 'url']);
          url = new URL(payload.url);
        } else {
          await reply.getByText(copy.copied, { exact: true }).waitFor();
          url = new URL(await page.evaluate(() => navigator.clipboard.readText()));
        }
        assert.equal(url.origin, origin);
        assert.equal(url.pathname, '/');
        assert.equal(url.search, '');
        assert.equal(lookups.length, beforeShare, 'Sharing should make no request.');
        const decoded = decodeURIComponent(url.hash);
        assert.match(decoded, /^#question-v1=/);
        const payload = JSON.parse(decoded.slice('#question-v1='.length));
        assert.deepEqual(payload.sourceRecord, { version, checkedDate, sourceDate, scope: 'nearby',
          services: ['pantry'], days: [5], language, snap: true });
        if (exact) {
          assert.equal(payload.question, originalQuestion);
          assert.match(payload.place.label, /360 Adams St/);
          assert.equal(payload.place.point.length, 2);
          assert.equal(payload.edit, undefined);
        } else {
          assert.doesNotMatch(decoded, /360 Adams|11201|40\.69|73\.98|101 Post Ave|Schermerhorn|distance|"point"|"place"/i);
          assert.match(payload.question, /\[NYC address\]/);
          assert.equal(payload.edit, true);
        }
        const recipient = await context.newPage();
        try {
          assert.ok((await recipient.goto(url.href)).ok());
          const source = recipient.locator('.food-source-record[data-recipient="true"]');
          await source.getByText(copy.original, { exact: true })[action]();
          await source.getByText(version, { exact: true }).waitFor();
          assert.equal(await source.locator('a[href^="https://access.nyc.gov"]').getAttribute('href'),
            access + (language === 'es' ? '/es' : '') + program + '#how-to-apply');
          if (exact) {
            await recipient.getByText(copy.count, { exact: true }).waitFor();
            await recipient.locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
            assert.equal(await recipient.getByRole('textbox', { name: 'Your question' }).inputValue(), originalQuestion);
          } else {
            assert.equal(await recipient.getByRole('region', { name: copy.reply }).count(), 0);
            const recipientInput = recipient.getByRole('textbox', { name: 'Your question' });
            assert.match(await recipientInput.inputValue(), /\[NYC address\]/);
            await recipient.getByText(language === 'es' ? /El enlace no incluye la ubicación/ : /The shared link omitted the exact location/).waitFor();
            await recipientInput.fill(payload.question.replace('[NYC address]', '360 Adams St, Brooklyn 11201'));
            await recipient.getByRole('button', { name: 'Find food sites', exact: true })[action]();
            await recipient.getByText(copy.count, { exact: true }).waitFor();
            await recipient.locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
            assert.equal(await source.locator('code').textContent(), version);
            assert.equal(recipient.url(), origin + '/');
          }
          assert.ok(await recipient.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        } finally {
          await recipient.close();
        }
        assert.equal(page.url(), origin + '/');
      }
    }

    async function reset(reply, language) {
      await reply.getByRole('button', { name: expected[language].reset })[action]();
      assert.equal(await input.inputValue(), '');
    }

    for (const language of ['en', 'es']) {
      const reply = await search(language, { autocomplete: true });
      await verifyLinks(await verifyPantries(reply, language), language);
      await verifyTransit(reply, language, language === 'en');
      await verifyShare(reply, language);
      await reset(reply, language);
    }

    for (const [language, question, message] of [
      ['en', 'Which food pantries near 360 Adams St, Brooklyn, serve on Saturdays at 2 AM, and how do I apply for SNAP?', expected.en.empty],
      ['es', '¿Qué despensas de alimentos hay en Brooklyn CD 16 los sábados y cómo solicito SNAP?', expected.es.unknown],
    ]) {
      const reply = await search(language, { question });
      await reply.getByText(message, { exact: true }).waitFor();
      await reply.getByRole('region', { name: expected[language].action }).waitFor();
      await reset(reply, language);
    }

    const online = lookups.length;
    await context.setOffline(true);
    for (const language of ['en', 'es']) {
      const reply = await search(language, { autocomplete: true });
      await verifyPantries(reply, language);
      await verifyTransit(reply, language, false);
      await reset(reply, language);
    }
    assert.equal(lookups.length, online);
    assert.equal(verifiedHandoffs, 4);
    assert.equal(verifiedMta, 1);
    verifyRequests(lookups);
    assert.equal(page.url(), origin + '/');
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ width, languages: ['en', 'es'], pantryMatches: 3, guideSections200: verifiedHandoffs,
      mtaNavigations: verifiedMta, station: 'Atlantic Av-Barclays Ctr', shareReplays: 4,
      fixedAssetGets: online, offlineRequests: 0, emptyAndUnknownHours: true }));
  } finally {
    await context.close();
  }
}

let server;
let browser;
try {
  if (origin === local) {
    server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4248', '--strictPort'],
      { stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise((ready, fail) => {
      const timeout = setTimeout(() => fail(new Error('Preview did not start')), 10_000);
      server.stdout.on('data', data => { if (data.toString().includes(local)) { clearTimeout(timeout); ready(); } });
      server.once('exit', code => { clearTimeout(timeout); fail(new Error(`Preview exited ${code}`)); });
    });
  }
  browser = await chromium.launch({ executablePath: process.env.ASKNOWNYC_CHROME || undefined, args: ['--disable-background-networking'] });
  console.log(`Chromium ${browser.version()}`);
  for (const width of [1440, 390]) await check(browser, width);
} finally {
  await browser?.close();
  server?.kill();
}
