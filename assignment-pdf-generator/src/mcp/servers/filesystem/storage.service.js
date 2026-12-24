import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, "../../../..");

export const INPUT_DIR = path.join(PROJECT_ROOT, "storage", "input");
export const OUTPUT_DIR = path.join(PROJECT_ROOT, "storage", "output");

const TEXT_EXTENSIONS = new Set([".txt", ".md"]);

/**
 * Resolves a target path inside baseDir and blocks path traversal or empty targets.
 */
function resolveSafePath(baseDir, targetName) {
  if (typeof targetName !== "string" || !targetName.trim()) {
    throw new Error("Target path must be a non-empty string.");
  }

  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, targetName);
  const relative = path.relative(resolvedBase, resolvedTarget);

  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`Access denied: "${targetName}" escapes sandbox directory.`);
  }

  return resolvedTarget;
}

/**
 * Normalizes a user ID or filename stem into a safe filesystem segment.
 */
function sanitizeSegment(value, fallback) {
  const cleaned = String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/\.pdf$/i, "")
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "");

  return cleaned || fallback;
}

/**
 * Lists files in dirPath with size and timestamp metadata, optionally filtered by extension.
 */
async function listFilesInDir(dirPath, allowedExtensions = null) {
  await fs.mkdir(dirPath, { recursive: true });
  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    if (!entry.isFile()) continue;

    const ext = path.extname(entry.name).toLowerCase();
    if (allowedExtensions && !allowedExtensions.has(ext)) continue;

    const fullPath = path.join(dirPath, entry.name);
    const stats = await fs.stat(fullPath);

    files.push({
      fileName: entry.name,
      filePath: fullPath,
      sizeBytes: stats.size,
      updatedAt: stats.mtime.toISOString(),
    });
  }

  return files;
}

/**
 * Lists all files available inside storage/input/.
 */
export async function listInputFiles() {
  const files = await listFilesInDir(INPUT_DIR);
  return {
    inputDir: INPUT_DIR,
    files,
  };
}

/**
 * Reads an assignment file from storage/input/ and returns its text content.
 */
export async function readAssignmentFile(fileName) {
  const safePath = resolveSafePath(INPUT_DIR, fileName);

  let stats;
  try {
    stats = await fs.stat(safePath);
  } catch (err) {
    if (err.code === "ENOENT") {
      throw new Error(`Input file not found: "${fileName}"`);
    }
    throw new Error(`Failed to access "${fileName}": ${err.message}`);
  }

  if (!stats.isFile()) {
    throw new Error(`"${fileName}" is not a regular file.`);
  }

  const extension = path.extname(safePath).toLowerCase();

  if (TEXT_EXTENSIONS.has(extension)) {
    const content = await fs.readFile(safePath, "utf-8");
    return {
      fileName: path.basename(safePath),
      filePath: safePath,
      extension,
      content,
    };
  }

  if (extension === ".pdf") {
    throw new Error(
      `PDF text extraction is not implemented yet for "${fileName}". Use a .txt or .md file for now.`
    );
  }

  throw new Error(`Unsupported file type "${extension}". Supported: .txt, .md, .pdf`);
}

/**
 * Ensures the user's output folder exists and reserves a unique PDF output path.
 */
export async function prepareOutputFile({ assignmentName, userId = "default" }) {
  const safeUserId = sanitizeSegment(userId, "default");
  const safeStem = sanitizeSegment(assignmentName, "assignment");
  const userDir = resolveSafePath(OUTPUT_DIR, safeUserId);

  await fs.mkdir(userDir, { recursive: true });

  let candidateName = `${safeStem}.pdf`;
  let candidatePath = resolveSafePath(userDir, candidateName);

  try {
    await fs.access(candidatePath);
    // Avoid overwriting an existing PDF with the same name.
    candidateName = `${safeStem}_${Date.now()}.pdf`;
    candidatePath = resolveSafePath(userDir, candidateName);
  } catch {
    // File does not exist yet; keep the clean candidateName.
  }

  return {
    filePath: candidatePath,
    fileName: candidateName,
    folder: userDir,
  };
}

/**
 * Lists previously generated PDFs inside storage/output/<userId>/.
 */
export async function listOutputPdfs({ userId = "default" } = {}) {
  const safeUserId = sanitizeSegment(userId, "default");
  const userDir = resolveSafePath(OUTPUT_DIR, safeUserId);
  const files = await listFilesInDir(userDir, new Set([".pdf"]));

  return {
    folder: userDir,
    files,
  };
}

/**
 * Looks up a specific generated PDF in storage/output/<userId>/ by fileName.
 */
export async function getOutputPdf({ fileName, userId = "default" }) {
  const safeUserId = sanitizeSegment(userId, "default");
  const userDir = resolveSafePath(OUTPUT_DIR, safeUserId);
  const safePath = resolveSafePath(userDir, fileName);

  if (path.extname(safePath).toLowerCase() !== ".pdf") {
    throw new Error(`Only .pdf files can be retrieved (got "${fileName}").`);
  }

  let stats;
  try {
    stats = await fs.stat(safePath);
  } catch (err) {
    if (err.code === "ENOENT") {
      throw new Error(`Generated PDF not found: "${fileName}"`);
    }
    throw new Error(`Failed to access "${fileName}": ${err.message}`);
  }

  if (!stats.isFile()) {
    throw new Error(`"${fileName}" is not a regular file.`);
  }

  return {
    filePath: safePath,
    fileName: path.basename(safePath),
    sizeBytes: stats.size,
    updatedAt: stats.mtime.toISOString(),
  };
}
