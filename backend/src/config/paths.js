// @tier: community
const path = require('path');

// Where uploaded files are stored. Defaults to backend/uploads. The desktop
// app sets UPLOADS_DIR to the user's data folder: its install directory is
// read-only (AppImage, signed macOS bundle, Program Files) and is replaced by
// every update.
const UPLOADS_DIR = process.env.UPLOADS_DIR
  ? path.resolve(process.env.UPLOADS_DIR)
  : path.join(__dirname, '../../uploads');

/**
 * Resolve a stored upload path and refuse one that points outside UPLOADS_DIR,
 * so a path read back from a request or a database row cannot reach other files.
 */
function resolveUploadPath(filePath) {
  const resolved = path.resolve(String(filePath || ''));
  if (!filePath || !resolved.startsWith(`${UPLOADS_DIR}${path.sep}`)) {
    throw new Error('File path is outside the uploads directory');
  }
  return resolved;
}

module.exports = { UPLOADS_DIR, resolveUploadPath };
