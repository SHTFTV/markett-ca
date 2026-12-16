// Historical records and provider responses can contain infrastructure names.
// Only normalize display copy. Keep identifiers, API data and filter values intact.
(() => {
  const label = value => value
    .replace(/(?:https?:\/\/)?[\w.-]+\.vercel\.app\b[^\s<]*/gi, 'site preview')
    .replace(/(?:https?:\/\/)?(?:[\w-]+\.)*vercel\.com\b[^\s<]*/gi, 'hosting dashboard')
    .replace(/(?:verified\s+)?vercel(?: production)? routes\b/gi, 'pSEO routes')
    .replace(/vercel(?: account)? projects\b/gi, 'sites & apps')
    .replace(/vercel/gi, 'hosting')
    .replace(/\bnetlify\b/gi, 'previous host');
  function clean(node) {
    if (node.nodeType === 3) {
      if (node.parentElement?.closest('script,style,textarea,[contenteditable]')) return;
      const next = label(node.data);
      if (next !== node.data) node.data = next;
      return;
    }
    if (node.nodeType !== 1 || node.matches('script,style,textarea,[contenteditable]')) return;
    for (const attr of ['title','aria-label','alt','placeholder']) {
      const value = node.getAttribute(attr);
      if (value && value !== label(value)) node.setAttribute(attr,label(value));
    }
    if (node.matches('a[href]') && /(^|\.)vercel\.(app|com)$/i.test(node.hostname)) {
      node.removeAttribute('href');
      node.removeAttribute('target');
    }
    for (const child of node.childNodes) clean(child);
  }
  clean(document.body);
  new MutationObserver(changes => {
    for (const change of changes) {
      if (change.type === 'childList') change.addedNodes.forEach(clean);
      else clean(change.target);
    }
  }).observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,
    attributeFilter:['title','aria-label','alt','placeholder','href']});
})();
