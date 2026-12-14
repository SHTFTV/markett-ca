import test from 'node:test';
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
