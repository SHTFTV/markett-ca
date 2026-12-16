import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('Command Centre share images use the dashboard asset host', () => {
  const html = readFileSync(new URL('../../command-center.html', import.meta.url), 'utf8');
  for (const key of ['og:image', 'twitter:image']) {
    const tags = html.match(/<meta\b[^>]*>/gi).filter(tag => tag.includes('="' + key + '"'));
    assert.equal(tags.length, 1, key);
    assert.equal(tags[0].match(/content="([^"]+)"/)?.[1],
      'https://markett-ca.vercel.app/assets/command-centre.jpg', key);
  }
});
