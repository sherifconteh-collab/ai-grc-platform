'use strict';

// Worker-thread entry for utils/docxText.js. The archive was already
// verified by the parent; this only runs the parser inside the worker's
// heap limit so a failure cannot take the main process down.

const { parentPort, workerData } = require('worker_threads');
const mammoth = require('mammoth');

mammoth
  .extractRawText({ buffer: Buffer.from(workerData.buffer) })
  .then((result) => {
    parentPort.postMessage({
      ok: true,
      value: result.value,
      messages: Array.isArray(result.messages) ? result.messages.map((m) => ({ type: m.type, message: m.message })) : []
    });
  })
  .catch((error) => {
    parentPort.postMessage({ ok: false, error: error && error.message ? error.message : 'DOCX extraction failed' });
  });
