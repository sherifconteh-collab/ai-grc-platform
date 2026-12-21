'use strict';

/**
 * Bounded DOCX text extraction.
 *
 * A DOCX is a zip archive, and a few kilobytes of zip can inflate to
 * gigabytes. Handing an uploaded buffer straight to mammoth lets one upload
 * exhaust process memory. Every DOCX upload path goes through
 * extractDocxText(), which:
 *   1. reads the zip central directory and rejects archives with too many
 *      entries or too large a declared uncompressed size,
 *   2. re-inflates each entry with a hard output cap, so an archive whose
 *      headers understate its real size is rejected too,
 *   3. runs the extraction itself in a worker thread with a heap limit and a
 *      wall-clock timeout, so a pathological document cannot stall or kill
 *      the main process.
 */

const zlib = require('zlib');
const path = require('path');
const { Worker } = require('worker_threads');

const MAX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024;
const MAX_ENTRIES = 2000;
const EXTRACTION_TIMEOUT_MS = 20000;
const WORKER_HEAP_MB = 512;

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;

class DocxRejectedError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'DocxRejectedError';
    this.code = 'DOCX_REJECTED';
    this.statusCode = statusCode;
    this.status = statusCode;
  }
}

function tooLarge() {
  return new DocxRejectedError('DOCX file expands to more than the allowed size', 413);
}

function invalid(detail) {
  return new DocxRejectedError(`DOCX file is not a valid archive (${detail})`, 400);
}

function findEndOfCentralDirectory(buffer) {
  const minOffset = Math.max(0, buffer.length - 22 - 0xffff);
  for (let i = buffer.length - 22; i >= minOffset; i -= 1) {
    if (buffer.readUInt32LE(i) === EOCD_SIGNATURE) return i;
  }
  return -1;
}

/**
 * Reads the central directory and returns its entries after enforcing the
 * entry-count and declared-size limits. Throws DocxRejectedError.
 */
function readCentralDirectory(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22) throw invalid('too short');
  const eocd = findEndOfCentralDirectory(buffer);
  if (eocd === -1) throw invalid('no central directory');

  const entryCount = buffer.readUInt16LE(eocd + 10);
  const directorySize = buffer.readUInt32LE(eocd + 12);
  const directoryOffset = buffer.readUInt32LE(eocd + 16);
  if (entryCount === 0xffff || directorySize === 0xffffffff || directoryOffset === 0xffffffff) {
    throw invalid('zip64 archives are not supported');
  }
  if (entryCount > MAX_ENTRIES) throw tooLarge();
  if (directoryOffset + directorySize > buffer.length) throw invalid('directory out of range');

  const entries = [];
  let declaredTotal = 0;
  let pos = directoryOffset;
  for (let i = 0; i < entryCount; i += 1) {
    if (pos + 46 > buffer.length || buffer.readUInt32LE(pos) !== CENTRAL_SIGNATURE) {
      throw invalid('corrupt directory entry');
    }
    const entry = {
      method: buffer.readUInt16LE(pos + 10),
      compressedSize: buffer.readUInt32LE(pos + 20),
      uncompressedSize: buffer.readUInt32LE(pos + 24),
      localOffset: buffer.readUInt32LE(pos + 42)
    };
    declaredTotal += entry.uncompressedSize;
    if (declaredTotal > MAX_UNCOMPRESSED_BYTES) throw tooLarge();
    entries.push(entry);
    pos += 46 + buffer.readUInt16LE(pos + 28) + buffer.readUInt16LE(pos + 30) + buffer.readUInt16LE(pos + 32);
  }
  return entries;
}

function readEntryData(buffer, entry) {
  const at = entry.localOffset;
  if (at + 30 > buffer.length || buffer.readUInt32LE(at) !== LOCAL_SIGNATURE) throw invalid('corrupt entry');
  const start = at + 30 + buffer.readUInt16LE(at + 26) + buffer.readUInt16LE(at + 28);
  const end = start + entry.compressedSize;
  if (end > buffer.length) throw invalid('entry out of range');
  return buffer.subarray(start, end);
}

/**
 * Inflates every entry with an output cap equal to its declared size, so the
 * real total can never exceed the checked declared total.
 */
function verifyArchive(buffer) {
  const entries = readCentralDirectory(buffer);
  for (const entry of entries) {
    const data = readEntryData(buffer, entry);
    if (entry.method === 0) {
      if (data.length !== entry.uncompressedSize) throw invalid('size mismatch');
    } else if (entry.method === 8) {
      let output;
      try {
        output = zlib.inflateRawSync(data, { maxOutputLength: Math.max(1, entry.uncompressedSize) });
      } catch (error) {
        if (error && error.code === 'ERR_BUFFER_TOO_LARGE') throw tooLarge();
        throw invalid('corrupt entry data');
      }
      if (output.length !== entry.uncompressedSize) throw invalid('size mismatch');
    } else {
      throw invalid('unsupported compression');
    }
  }
  return entries.length;
}

function runWorker(buffer, timeoutMs) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(path.join(__dirname, 'docxTextWorker.js'), {
      workerData: { buffer },
      resourceLimits: { maxOldGenerationSizeMb: WORKER_HEAP_MB }
    });
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      worker.terminate().catch(() => {});
      fn(value);
    };
    const timer = setTimeout(() => {
      finish(reject, new DocxRejectedError('DOCX text extraction timed out', 413));
    }, timeoutMs);
    worker.once('message', (message) => {
      if (message && message.ok) finish(resolve, { value: message.value, messages: message.messages });
      else finish(reject, new Error(message && message.error ? message.error : 'DOCX extraction failed'));
    });
    worker.once('error', (error) => {
      if (error && error.code === 'ERR_WORKER_OUT_OF_MEMORY') {
        finish(reject, new DocxRejectedError('DOCX file needs more memory than allowed', 413));
      } else {
        finish(reject, error);
      }
    });
    worker.once('exit', (code) => {
      if (code !== 0) finish(reject, new Error('DOCX extraction worker exited'));
    });
  });
}

/**
 * Extracts raw text from a DOCX buffer. Resolves to { value, messages }
 * (the shape mammoth.extractRawText returns). Rejects with DocxRejectedError
 * (statusCode 400 or 413) for unsafe or malformed archives.
 */
async function extractDocxText(buffer, options = {}) {
  verifyArchive(buffer);
  return runWorker(buffer, options.timeoutMs || EXTRACTION_TIMEOUT_MS);
}

module.exports = {
  extractDocxText,
  verifyArchive,
  DocxRejectedError,
  MAX_UNCOMPRESSED_BYTES,
  MAX_ENTRIES
};
