import test from 'node:test';
import {inspectIamCredits} from './inspect-iam-credits.mjs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = path => readFileSync(new URL('../../docs/' + path, import.meta.url), 'utf8');
const policy = JSON.parse(read('completion/contract.template.json')).portfolioGuidelines;
test('new site contract carries the shared IAM link policy', () => {
  assert.equal(policy.source, 'https://github.com/SHTFTV/markett-ca/blob/main/docs/portfolio-branding.md');
  assert.deepEqual(policy.footer, {
    text: 'Powered by Industry Army Marketing',
    href: 'https://www.industryarmymarketing.com/',
    rel: 'nofollow'
  });
  assert.equal(policy.advertisingRel, 'sponsored');
  assert.equal(policy.editorialLinks, 'standard');
  const rule = read('portfolio-branding.md');
  assert.ok(rule.includes('href="' + policy.footer.href + '" rel="' + policy.footer.rel + '"'));
  assert.ok(rule.includes('rel="' + policy.advertisingRel + '"'));
  for (const path of ['operations/SITE-INTEGRATION.md', 'completion/OPERATING-STANDARD.md']) {
    assert.ok(read(path).includes('../portfolio-branding.md#iam-site-guidelines'), path);
  }
});
test('each reviewed site points back to the shared rule and lists its templates', () => {
  for (const site of ['plowwow.com','gasfitter.ca','insurancebrokers.io','steelstud.ca','weddings.io','financialadvisors.io','theminingminute.com','loveourlistings.com']) {
    const record = JSON.parse(read('sites/' + site.replaceAll('.', '-') + '/site-sot.json'));
    assert.equal(record.site, site);
    assert.ok(record.references.some(r => r.url === policy.source), site);
    assert.ok(record.requirements.templateReview && record.requirements.sampleRoutes.includes('/'), site);
  }
});

test('the custom-domain register resolves to existing site records and the common policy', () => {
  const coverage = JSON.parse(read('sites/portfolio-coverage.json'));
  assert.equal(coverage.guidelines.url, policy.source);
  const {projects, vercelOnly, temporaryHostname, customDomain} = coverage.census;
  assert.equal(projects, vercelOnly + temporaryHostname + customDomain);
  assert.equal(coverage.sites.length, customDomain);
  assert.equal(new Set(coverage.sites.map(s => s.domain)).size, customDomain);
  for (const {domain, homepage, record} of coverage.sites) {
    const site = JSON.parse(read('sites/' + record));
    assert.equal(site.site, domain);
    assert.equal(new URL(homepage).hostname.replace(/^www\./, ''), domain);
    assert.ok(site.references.some(r => r.url.endsWith('/docs/portfolio-branding.md')), domain);
  }
});

test('rendered credit checks distinguish visible links from hidden duplicates and other links', () => {
  const item = (href, relList, width = 50, innerText = 'Industry Army Marketing') => {
    const {protocol, hostname} = new URL(href);
    return {href, protocol, hostname, innerText, relList, closest: () => ({}),
      parentElement: {innerText: 'Powered by ' + innerText},
      getBoundingClientRect: () => ({width, height: 12})};
  };
  const inspect = links => runInNewContext('(' + inspectIamCredits.toString() + ')()', {
    URL, document: {querySelectorAll: () => links},
    getComputedStyle: () => ({visibility: 'visible', display: 'inline'})
  });
  const good = item(policy.footer.href, ['noopener','nofollow']);
  const promo = item(policy.footer.href + 'contact?campaign=sample', ['sponsored'], 80, 'Advertise with us');
  const pass = inspect([good, item(policy.footer.href, [], 0), promo]);
  assert.equal(pass.issues.length, 0);
  assert.equal(pass.otherLinks.length, 1);
  assert.equal(pass.otherLinks[0].hasQuery, true);
  assert.equal(pass.otherLinks[0].destination, policy.footer.href + 'contact');
  assert.equal(inspect([]).issues.length, 1);
  assert.equal(inspect([good,good]).issues.length, 1);
  assert.equal(inspect([item('https://industryarmy.com/', [])]).issues.length, 2);
  assert.equal(inspect([item(policy.footer.href, ['noreferrer'])]).issues.length, 1);
});
