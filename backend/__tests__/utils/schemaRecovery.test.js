'use strict';

jest.mock('../../src/config/database',()=>({query:jest.fn()}));
jest.mock('../../src/utils/logger',()=>({log:jest.fn()}));
let pool,hasPublicColumn;
beforeEach(()=>{
  jest.resetModules();
  pool=require('../../src/config/database');
  ({hasPublicColumn}=require('../../src/utils/schema'));
});

test('confirmed present and absent columns retain their distinct cached results',async()=>{
  pool.query.mockResolvedValueOnce({rows:[{exists:1}]}).mockResolvedValueOnce({rows:[]});
  expect(await hasPublicColumn('users','email_hash')).toBe(true);
  expect(await hasPublicColumn('users','totp_enabled')).toBe(false);
  expect(await hasPublicColumn('users','email_hash')).toBe(true);
  expect(await hasPublicColumn('users','totp_enabled')).toBe(false);
  expect(pool.query).toHaveBeenCalledTimes(2);
  expect(pool.query.mock.calls.map(call=>call[1])).toEqual([['users','email_hash'],['users','totp_enabled']]);
});

test.each(['ECONNRESET','53300','57014'])('an unavailable probe (%s) fails closed and retries without restart',async code=>{
  pool.query.mockRejectedValueOnce(Object.assign(new Error('Private database detail'),{code})).mockResolvedValueOnce({rows:[{exists:1}]});
  await expect(hasPublicColumn('users','email_hash')).rejects.toMatchObject({code:'SCHEMA_CHECK_UNAVAILABLE',message:'Database schema check unavailable'});
  expect(require('../../src/utils/logger').log).toHaveBeenCalledWith('error','schema.probe_unavailable',{table:'users',column:'email_hash',code});
  expect(await hasPublicColumn('users','email_hash')).toBe(true);
  expect(await hasPublicColumn('users','email_hash')).toBe(true);
  expect(pool.query).toHaveBeenCalledTimes(2);
});

test('a failed second-factor schema probe cannot be treated as a confirmed absent column',async()=>{
  pool.query.mockRejectedValueOnce(new Error('Temporary connection failure')).mockResolvedValueOnce({rows:[{exists:1}]});
  await expect(hasPublicColumn('users','totp_enabled')).rejects.toHaveProperty('code','SCHEMA_CHECK_UNAVAILABLE');
  expect(await hasPublicColumn('users','totp_enabled')).toBe(true);
});

test('a late failed probe cannot overwrite a concurrent confirmed positive',async()=>{
  let rejectFirst;
  const firstResult=new Promise((_,reject)=>{rejectFirst=reject;});
  pool.query.mockReturnValueOnce(firstResult).mockResolvedValueOnce({rows:[{exists:1}]});
  const first=hasPublicColumn('users','email_hash');
  const firstAssertion=expect(first).rejects.toHaveProperty('code','SCHEMA_CHECK_UNAVAILABLE');
  expect(await hasPublicColumn('users','email_hash')).toBe(true);
  rejectFirst(new Error('Delayed connection failure'));
  await firstAssertion;
  expect(await hasPublicColumn('users','email_hash')).toBe(true);
  expect(pool.query).toHaveBeenCalledTimes(2);
});
