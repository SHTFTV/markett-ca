// Run with page.evaluate(inspectIamCredits) on a settled public page.
// This function only reads the rendered DOM. Do not run it on a sign-in wall.
export function inspectIamCredits() {
  const target = 'https://www.industryarmymarketing.com/';
  const agency = /(^|\.)industryarmy(?:marketing)?\.(com|co|ca)$/i;
  const visible = element => {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return rect.width > 0 && rect.height > 0 && style.visibility === 'visible' && style.display !== 'none';
  };
  const clean = value => (value || '').replace(/\s+/g, ' ').trim();
  const links = [];
  for (const a of document.querySelectorAll('a[href]')) {
    if (!visible(a) || !/^https?:$/.test(a.protocol) || !agency.test(a.hostname)) continue;
    const text = clean(a.innerText);
    const label = clean(a.parentElement?.innerText);
    const credit = /industry\s*army marketing/i.test(text) && /powered by\s*industry\s*army marketing/i.test(label);
    const inFooter = Boolean(a.closest('footer,[role="contentinfo"],[data-iam-credit]'));
    if (!credit && !inFooter) continue;
    const url = new URL(a.href);
    links.push({credit, inFooter, text, destination: url.origin + url.pathname,
      hasQuery: Boolean(url.search), rel: [...a.relList].map(token => token.toLowerCase())});
  }
  const credits = links.filter(link => link.credit);
  const issues = [];
  if (credits.length !== 1) issues.push('Expected one visible IAM credit, found ' + credits.length);
  for (const link of credits) {
    if (link.destination !== target) issues.push('Check the IAM destination');
    if (!link.rel.includes('nofollow')) issues.push('Missing nofollow on the credit');
  }
  const otherLinks = links.filter(link => !link.credit && link.inFooter);
  return {credits, otherLinks, issues};
}
