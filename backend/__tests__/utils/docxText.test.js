'use strict';

const JSZip = require('jszip');
const { extractDocxText, verifyArchive, DocxRejectedError, MAX_ENTRIES } = require('../../src/utils/docxText');

const CONTENT_TYPES = '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>';
const RELS = '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
const DOCUMENT = '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Access control policy text</w:t></w:r></w:p></w:body></w:document>';

async function buildZip(extra = {}, compression = 'DEFLATE') {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', CONTENT_TYPES);
  zip.file('_rels/.rels', RELS);
  zip.file('word/document.xml', DOCUMENT);
  Object.entries(extra).forEach(([name, content]) => zip.file(name, content));
  return zip.generateAsync({ type: 'nodebuffer', compression, compressionOptions: { level: 1 } });
}

// Rewrites the uncompressed-size field of every central directory entry.
function understateSizes(buffer, size) {
  const copy = Buffer.from(buffer);
  for (let i = 0; i < copy.length - 46; i += 1) {
    if (copy.readUInt32LE(i) === 0x02014b50) copy.writeUInt32LE(size, i + 24);
  }
  return copy;
}

describe('extractDocxText', () => {
  // Compressing 60 MB is the slow part of these tests, and CI runs them with
  // coverage instrumentation on a shared runner, so build the archive once.
  let bomb;
  beforeAll(async () => {
    bomb = await buildZip({ 'word/media/bomb.bin': Buffer.alloc(60 * 1024 * 1024) });
  }, 60000);

  test('extracts text from a normal document', async () => {
    const result = await extractDocxText(await buildZip());
    expect(result.value).toContain('Access control policy text');
  });

  test('rejects an archive whose declared size is over the cap with 413', async () => {
    expect(bomb.length).toBeLessThan(2 * 1024 * 1024);
    await expect(extractDocxText(bomb)).rejects.toMatchObject({ code: 'DOCX_REJECTED', statusCode: 413 });
  });

  test('rejects an archive whose headers understate the real size', async () => {
    const lying = understateSizes(bomb, 1000);
    await expect(extractDocxText(lying)).rejects.toBeInstanceOf(DocxRejectedError);
  });

  test('rejects an archive with too many entries', async () => {
    const files = {};
    for (let i = 0; i <= MAX_ENTRIES; i += 1) files[`word/e${i}.xml`] = 'x';
    // Entry count is rejected from the central directory before decompression.
    // Avoid thousands of unnecessary compression jobs under instrumentation;
    // the independent size/lying-header cases above still use real DEFLATE.
    await expect(extractDocxText(await buildZip(files, 'STORE'))).rejects.toMatchObject({ statusCode: 413 });
  });

  test.each([
    ['empty buffer', Buffer.alloc(0)],
    ['plain text', Buffer.from('this is not a zip file at all, just some plain text bytes')],
    ['legacy binary header', Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(64)])]
  ])('rejects %s with 400', async (_name, buffer) => {
    await expect(extractDocxText(buffer)).rejects.toMatchObject({ code: 'DOCX_REJECTED', statusCode: 400 });
  });

  test('verifyArchive counts entries of a normal document', async () => {
    expect(verifyArchive(await buildZip())).toBeGreaterThanOrEqual(3);
  });

  test('times out instead of hanging', async () => {
    await expect(extractDocxText(await buildZip(), { timeoutMs: 1 })).rejects.toMatchObject({ statusCode: 413 });
  });
});
