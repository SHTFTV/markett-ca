import test from 'node:test';import assert from 'node:assert/strict';import {withCurrentVerification} from './current-portfolio-verification.mjs';
test('manual HTTP200 preserves incident and does not prove automation or replace newer cloud evidence',()=>{
const now=Date.parse('2026-12-09T05:00:00Z'),at='2026-12-09T04:00:00Z';
const row={domain:'example.com',activeIncidents:[{id:'retain'}],httpCheck:{at:'2026-12-09T04:30:00Z',httpStatus:503},lastPublication:{url:'https://example.com/new'},history:[{id:'old'}]};
const snapshot={rows:[{domain:'example.com',https:{checkedAt:at,status:200}}],counts:{domains:1},checkedAt:at};
const out=withCurrentVerification({rows:[row],migrationBacklog:[]},snapshot,[],now);
assert.equal(out.rows[0].httpCheck.httpStatus,503);assert.deepEqual(out.rows[0].activeIncidents,row.activeIncidents);assert.deepEqual(out.rows[0].history,row.history);assert.equal(out.rows[0].automationEvidence.state,'unknown');assert.equal(out.currentVerification.automaticPublicationVerified,0);
});
test('matching scheduled receipt is distinguished from manual execution',()=>{
const at='2026-12-09T04:00:00Z',snap={rows:[],counts:{}},base={rows:[{domain:'a'},{domain:'b'}]};
const out=withCurrentVerification(base,snap,[{domain:'a',event:'schedule',automaticPublicationVerified:true,sourceTimestamp:at},{domain:'b',event:'workflow_dispatch',sourceTimestamp:at}],Date.parse(at));
assert.equal(out.rows[0].automationEvidence.state,'automatic-publication-verified');assert.equal(out.rows[1].automationEvidence.state,'manual-run-observed');assert.equal(out.currentVerification.automaticPublicationVerified,1);
});

test('future receipts and manual flags cannot establish scheduled publishing',()=>{
 const now=Date.parse('2026-12-09T05:00:00Z');
 const out=withCurrentVerification({rows:[{domain:'a'},{domain:'b'}]},{rows:[],counts:{}},[{domain:'a',event:'schedule',automaticPublicationVerified:true,sourceTimestamp:'2026-12-10T05:00:00Z'},{domain:'b',event:'workflow_dispatch',automaticPublicationVerified:true,sourceTimestamp:'2026-12-09T04:00:00Z'}],now);
 assert.equal(out.currentVerification.automaticPublicationVerified,0);
});
