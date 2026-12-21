'use strict';
const JSZip=require('jszip'),crypto=require('crypto');
const {verify}=require('../../scripts/verify-cmmc-package');
const hash=b=>crypto.createHash('sha384').update(b).digest('hex');
async function fixture(edit){const zip=new JSZip(),bytes=Buffer.from('Original synthetic evidence'),manifest=Buffer.from(JSON.stringify({format:'cmmc-assessor.v2',files:[{path:'evidence/original.bin',bytes:bytes.length,sha384:hash(bytes)}]}));zip.file('evidence/original.bin',bytes);zip.file('manifest.json',manifest);zip.file('manifest.sha384',hash(manifest)+'  manifest.json\n');if(edit)edit(zip);return {bytes:await zip.generateAsync({type:'nodebuffer'}),digest:hash(manifest)};}
test('independently pinned manifest verifies actual bytes and archive hash',async()=>{const f=await fixture();expect(await verify(f.bytes,f.digest)).toMatchObject({files_verified:1,manifest_sha384:f.digest,archive_sha384:hash(f.bytes),trust:'independently pinned manifest digest'});});
test('unpinned consistency is explicitly distinguished from trusted origin',async()=>{const f=await fixture();expect((await verify(f.bytes)).trust).toMatch('internal consistency only');});
test('wrong independently supplied digest fails',async()=>{const f=await fixture();await expect(verify(f.bytes,'0'.repeat(96))).rejects.toThrow('independently');});
test('altered evidence fails without changing manifest',async()=>{const f=await fixture(zip=>zip.file('evidence/original.bin','tampered'));await expect(verify(f.bytes,f.digest)).rejects.toThrow('integrity');});
test('missing and unlisted files fail closed',async()=>{for(const edit of [zip=>zip.remove('evidence/original.bin'),zip=>zip.file('extra.txt','unlisted')]){const f=await fixture(edit);await expect(verify(f.bytes,f.digest)).rejects.toThrow();}});
