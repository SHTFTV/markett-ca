import policy from '../docs/standards/iam-website-standard.v3.json' with { type: 'json' };
import { createHash } from 'node:crypto';
// Shared IAM website operating standard, published once for every site that binds to it.
export default function handler(req, res) {
  const body = JSON.stringify(policy);
  res.setHeader('Cache-Control', 'public, s-maxage=300');
  res.status(200).json({ policy, policyDigest: createHash('sha256').update(body).digest('hex') });
}
