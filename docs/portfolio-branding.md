# Portfolio attribution

Owner instruction, November 10, 2026: all portfolio sites are powered by Industry Army Marketing, linked to https://www.industryarmymarketing.com/.

## IAM site guidelines

Effective December 14, 2026. Apply these defaults to every new IAM site from the first build and to existing sites when editing templates, including static exports and publisher output. This is the shared source for attribution and contributor practice. Keep each publication's identity, existing approved relationships, contact routes and legal wording.

### Footer and link defaults

Use one visible, accessible credit per public page. Keep the words **Powered by Industry Army Marketing**. The canonical IAM domain is **industryarmymarketing.com**. Use this exact destination for the credit.

```html
Powered by <a href="https://www.industryarmymarketing.com/" rel="nofollow">Industry Army Marketing</a>
```

| Placement | Treatment |
| --- | --- |
| Ordinary IAM footer credit | Put `nofollow` directly on the anchor. Retain the design and any necessary existing link attributes. |
| IAM ad, paid profile placement, advertorial or other compensated link | Label the placement visibly and use `rel="sponsored"` on the commercial link. Keep the intended landing page, query string and existing safety tokens. |
| Independent citations, navigation, related articles and internal contributor profiles | Use normal editorial links. Choose references for reader relevance. Keep unrelated links, telephone numbers and email links intact. |
| Unmoderated user links in comments or forums | Use `rel="ugc"` where relevant. An edited expert byline alone does not make a story a paid placement. |

Avoid lists of unrelated portfolio links and keyword-heavy footers. Do not apply page-wide nofollow, noindex, redirects or canonical changes to qualify a single link. Publisher JSON-LD describes identity. It cannot set link attributes. Link annotations are search hints and carry no ranking guarantees.

### Client contributions and local coverage

1. Record the real writer and link their visible byline to a profile with role, business, relevant verified credentials, service area and contributions. Accept an organization byline when the organization wrote the piece. Credit reviewers, project sources and photographers for their actual roles.
2. Collect first-hand evidence and publication rights. Useful inputs include project records, original photographs, local requirements, cost assumptions and dated primary sources. Protect private client details. Label AI illustrations and distinguish them from job photos.
3. Publish useful local information. Explain what changes for this place or reader. Avoid location swaps, unsupported experience claims and repeated promotional pages. Link relevant guides, services, useful tools and city pages together. Keep dates truthful and disclose paid relationships.
4. For financial, insurance, gas-safety or other high-impact claims, use appropriate qualified review and reliable current sources. Record the reviewer and review date when review actually occurred. Keep sales claims separate from independent advice.
5. Match the visible byline to `Article.author` with the correct Person or Organization and profile URL. Identify the actual responsible publication in `publisher`. Use one consistent publisher identity for the same work across templates. Use `parentOrganization` only for a documented relationship. When citing IAM's organization, use `https://www.industryarmymarketing.com/#organization`. Preserve each site's separate identity and avoid parallel conflicting schema blocks.

### New builds and release checks

Start with the [site contract template](completion/contract.template.json). Include this rule by reference in the site's own SOT with the reviewed revision and hash. Record the site's actual publisher, contributor profile pattern, ad locations, local evidence and applicable review process. The [site notes](sites/) identify template-specific checks for existing properties. Use the shared rule even if no site note exists.

Check the homepage, an internal page and each distinct footer, ad, static export and generated article template in scope. Inspect rendered desktop and mobile links for one credit, exact destination, link tokens, intact tracking and visible disclosures. Check that author, reviewer and publisher details agree with the page. Compare the source revision, deployment and live result separately. Record exclusions or untested routes without claiming full coverage. A written policy alone does not establish deployment or worker adoption.

Google Search Central guidance covers [outbound links](https://developers.google.com/search/docs/crawling-indexing/qualify-outbound-links), [link spam and site reputation](https://developers.google.com/search/docs/essentials/spam-policies), [article authors](https://developers.google.com/search/docs/appearance/structured-data/article) and [helpful content](https://developers.google.com/search/docs/fundamentals/creating-helpful-content).

Apitherapy.io is a division of Treatments.tv. Display that relationship and the IAM attribution in its footer, including its guest-post page. This was added to the Vercel upload on November 10. Existing portfolio-wide footer rollout still requires checking each canonical source; this record is an instruction, not a completion receipt.

## Current public brand rule — November 12, 2026

The owner directs removal of the obsolete public name “The Industry Company.” Use **Industry Army Marketing** for current publisher, platform and powered-by attribution. Retire “TIC Network” when it labels that same obsolete public parent/network. This correction supersedes earlier public-parent wording under that retired name.

Use `Powered by Industry Army Marketing`, linked to https://www.industryarmymarketing.com/, for nonlegal publisher attribution. Preserve approved site-specific relationships, including Treatments.tv divisions, and each site's own identity. Do not replace BuildersHaus itself or change a sourced site division merely because the obsolete parent attribution is retired.

Do not infer a registered corporate name, incorporation suffix (including “Inc.”), domain ownership/title, financing issuer or contract party from a footer. Retain exact registered legal wording only when supported by a trusted canonical legal record. If that record is missing, flag the exact legal field for its owner; routine nonlegal attribution uses the approved brand without adding a legal suffix. Do not alter contracts, filings, ownership or financing under this correction.

At every relevant site/template edit, each existing role loads this rule through its normal current shared-standard/site-SOT/role-protocol path and records the actual source revision and content hash. A committed rule is not proof that a worker loaded it. Missing runtime evidence remains unknown; this branding correction creates no new publishing blocker or parallel runtime.

Audit current public footers, parent/network labels, metadata and reusable templates for the retired attribution. Review matches in context: retain unrelated quotations, historical records and legal source documents rather than blindly replacing them. Keep existing URLs/backlinks and route/redirect mappings, DNS, domain registrations, mail and private/authenticated content unchanged. Existing sole site writers own their releases; report exact reviewed scope, source commit, deployment and live footer evidence. Do not claim fleet-wide completion from a bounded search.
