'use strict';
jest.mock('../../src/config/database', () => ({query:jest.fn(),connect:jest.fn()}));
const { authorize } = require('../../src/services/cmmcLifecycleRecordsService');
const reqFor = () => ({user:{id:'actor',organization_id:'org',role:'admin',permissions:['*']}});
function database(role,permissions) {
  return {query:jest.fn().mockResolvedValueOnce({rows:role===null?[]:[{role}]}).mockResolvedValueOnce({rows:permissions.map(name=>({name}))})};
}
test('a cached admin request cannot retain revoked authority after the package lock',async()=>{
  const req=reqFor(),db=database('user',['assessments.read']);
  await expect(authorize(db,req,['cmmc.affirm'])).rejects.toMatchObject({status:403});
  expect(db.query.mock.calls.every(call=>call[1][0]==='actor'&&call[1][1]==='org')).toBe(true);
});
test('disabled or foreign organization membership denies before permission resolution',async()=>{
  const db=database(null,[]);
  await expect(authorize(db,reqFor(),['assessments.read'])).rejects.toMatchObject({status:403});
  expect(db.query).toHaveBeenCalledTimes(1);
});
test('explicit restricted roles do not inherit cached or legacy broader permissions',async()=>{
  const req=reqFor(),db=database('auditor',['cmmc.assessor.read']);
  await expect(authorize(db,req,['cmmc.assessor.read','cmmc.affirm'])).rejects.toMatchObject({status:403});
});
test('a scoped assessor can affirm within delegated routes without gaining general assessment access',async()=>{
  const req=reqFor(),permissions=['cmmc.assessor.read','cmmc.affirm'];
  await authorize(database('user',permissions),req,permissions);
  expect(req.user.permissions).toEqual(permissions);
  await expect(authorize(database('user',permissions),req,['assessments.read'])).rejects.toMatchObject({status:403});
});
test('the current organization administrator keeps the existing wildcard behavior',async()=>{
  const req=reqFor();await authorize(database('admin',[]),req,['cmmc.affirm']);
  expect(req.user.permissions).toEqual(['*']);
});

const { disposition, closeoutWindowOpen } = require('../../src/services/cmmcLifecycleRecordsService');
test('conditional closeout stops at the same180dayboundary as expired disposition',()=>{
  const start=Date.parse('2026-01-01T00:00:00Z'),deadline=start+180*86400000;
  const decision={id:'conditional',kind:'decision',assessment_revision:1,created_at:new Date(start).toISOString(),payload:{result:'conditional',assessment_type:'external'}};
  const records=[{kind:'affirmation',assessment_revision:1,created_at:new Date(start+1).toISOString(),payload:{decision_id:decision.id}},decision];
  expect(closeoutWindowOpen(decision,'level_2',deadline-1)).toBe(true);
  expect(closeoutWindowOpen(decision,'level_2',deadline)).toBe(false);
  expect(disposition({level:'level_2',assessment_revision:1},records,deadline).state).toBe('expired');
  expect(closeoutWindowOpen(decision,'level_1',start+1)).toBe(false);
});
test('closeout validity retains conditional status date and annual affirmation can lapse first',()=>{
  const decision={id:'final',kind:'closeout',assessment_revision:2,created_at:'2026-02-01T00:00:00Z',payload:{result:'final',status_date:'2026-01-01T00:00:00Z',assessment_type:'external'}};
  const records=[{kind:'affirmation',assessment_revision:2,created_at:'2026-02-01T00:00:00Z',payload:{decision_id:decision.id}},decision];
  const result=disposition({level:'level_2',assessment_revision:2},records,Date.parse('2027-02-02T00:00:00Z'));
  expect(result.status_date).toBe('2026-01-01T00:00:00.000Z');
  expect(result.expires_at).toBe('2029-01-01T00:00:00.000Z');
  expect(result.state).toBe('affirmation_lapsed');
});
