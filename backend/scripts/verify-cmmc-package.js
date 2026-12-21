#!/usr/bin/env node
'use strict';
const {Readable}=require('node:stream');
const fs=require('node:fs'),crypto=require('node:crypto'),JSZip=require('jszip');
const digest=bytes=>crypto.createHash('sha384').update(bytes).digest('hex');
async function bounded(entry,limit,collect=false){
 if(!entry)throw new Error('Required archive entry is missing');
 const hash=crypto.createHash('sha384'),chunks=[];let length=0;
 for await(const chunk of new Readable({read(){}}).wrap(entry.nodeStream('nodebuffer'))){length+=chunk.length;if(length>limit)throw new Error('Archive entry exceeds verification limits');hash.update(chunk);if(collect)chunks.push(chunk);}
 return {bytes:collect?Buffer.concat(chunks):null,sha384:hash.digest('hex'),length};
}
async function verify(bytes,expectedManifest){
 if(bytes.length>128*1024*1024)throw new Error('Archive exceeds 128 MiB');
 if(expectedManifest&&!/^[a-f0-9]{96}$/i.test(expectedManifest))throw new Error('Expected manifest must be a SHA384 hexadecimal digest');
 const zip=await JSZip.loadAsync(bytes),names=Object.keys(zip.files);
 if(names.length>512||names.some(n=>n.startsWith('/')||n.includes('\\')||n.split('/').includes('..')||zip.files[n].unsafeOriginalName&&zip.files[n].unsafeOriginalName!==n))throw new Error('Unsupported archive paths or entry count');
 const manifest=await bounded(zip.file('manifest.json'),1024*1024,true);
 if(expectedManifest&&manifest.sha384!==expectedManifest.toLowerCase())throw new Error('Manifest differs from the independently supplied digest');
 const record=JSON.parse(manifest.bytes.toString('utf8'));
 if(!['cmmc-preparation.v1','cmmc-assessor.v2'].includes(record.format)||!Array.isArray(record.files)||record.files.length>500)throw new Error('Unsupported CMMC manifest');
 const seen=new Set();let total=0;
 for(const row of record.files){
  if(typeof row.path!=='string'||seen.has(row.path)||!Number.isSafeInteger(row.bytes)||row.bytes<0||! /^(?:[a-f0-9]{96})$/i.test(row.sha384))throw new Error('Invalid manifest entry');
  seen.add(row.path);const actual=await bounded(zip.file(row.path),25*1024*1024);total+=actual.length;
  if(total>128*1024*1024||actual.length!==row.bytes||actual.sha384!==row.sha384)throw new Error('Archive entry integrity verification failed');
 }
 if(names.some(name=>!zip.files[name].dir&&!seen.has(name)&&!['manifest.json','manifest.sha384'].includes(name)))throw new Error('Archive contains an unlisted file');
 const checksum=await bounded(zip.file('manifest.sha384'),1024,true);
 if(checksum.bytes.toString('utf8')!==manifest.sha384+'  manifest.json\n')throw new Error('Manifest checksum receipt differs');
 return {files_verified:seen.size,manifest_sha384:manifest.sha384,archive_sha384:digest(bytes),trust:expectedManifest?'independently pinned manifest digest':'internal consistency only; no independent trusted digest supplied'};
}
if(require.main===module){(async()=>{const filename=process.argv[2];if(!filename)throw new Error('Usage: node scripts/verify-cmmc-package.js <zip> [trusted-manifest-sha384]');if(fs.statSync(filename).size>128*1024*1024)throw new Error('Archive exceeds 128 MiB');console.log(JSON.stringify(await verify(fs.readFileSync(filename),process.argv[3])));})().catch(error=>{console.error(error.message);process.exitCode=1;});}
module.exports={verify};
