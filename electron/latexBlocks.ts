import fs from 'node:fs';
import path from 'node:path';
import type { SyncBlockKind } from '../shared/types';

export type StructuralBlockKind = Exclude<SyncBlockKind, 'line'>;

export interface LatexBlock {
  startLine: number;
  endLine: number;
  kind: StructuralBlockKind;
  envName: string;
}

interface CachedBlocks {
  mtimeMs: number;
  size: number;
  blocks: LatexBlock[];
}

const blockCache = new Map<string, CachedBlocks>();

// Outermost float/wrapper environments and standalone structural environments
const FIGURE_ENVS = new Set([
  'figure',
  'figure*',
  'wrapfigure',
  'sidewaysfigure',
  'SCfigure',
  'floatingfigure',
  'marginfigure',
  'tikzpicture',
  'pgfpicture',
  'subfigure',
  'subcaptionblock',
]);

const TABLE_ENVS = new Set([
  'table',
  'table*',
  'wraptable',
  'sidewaystable',
  'floatingtable',
  'margintable',
  'longtable',
  'tabular',
  'tabular*',
  'tabularx',
  'tabulary',
  'supertabular',
  'xtabular',
  'threeparttable',
  'threeparttablex',
  'subtable',
]);

const EQUATION_ENVS = new Set([
  'equation',
  'equation*',
  'align',
  'align*',
  'alignat',
  'alignat*',
  'flalign',
  'flalign*',
  'gather',
  'gather*',
  'multline',
  'multline*',
  'eqnarray',
  'eqnarray*',
  'displaymath',
  'subequations',
]);

const OTHER_BLOCK_ENVS = new Set([
  'algorithm',
  'algorithm*',
  'algorithm2e',
]);

const VERBATIM_ENVS = new Set([
  'verbatim',
  'verbatim*',
  'comment',
  'lstlisting',
  'minted',
]);

function classifyEnvironment(envName: string): StructuralBlockKind | null {
  if (FIGURE_ENVS.has(envName)) return 'figure';
  if (TABLE_ENVS.has(envName)) return 'table';
  if (EQUATION_ENVS.has(envName)) return 'equation';
  if (OTHER_BLOCK_ENVS.has(envName)) return 'block';
  return null;
}

function isEscapedAt(line: string, index: number): boolean {
  let backslashes = 0;
  for (let i = index - 1; i >= 0 && line[i] === '\\'; i--) {
    backslashes++;
  }
  return backslashes % 2 === 1;
}

function normalizeCacheKey(filePath: string): string {
  const resolved = path.resolve(filePath).replace(/\\/g, '/');
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

/**
 * Strip unescaped `%` comments from a single LaTeX line.
 * Handles `\%` and `\\` accurately (e.g. `\\%` starts a comment, `\%` does not).
 */
export function stripLatexComment(line: string): string {
  let i = 0;
  while (i < line.length) {
    const ch = line[i];
    if (ch === '\\') {
      i += 2;
      continue;
    }
    if (ch === '%') {
      return line.slice(0, i);
    }
    i++;
  }
  return line;
}

interface EnvStackEntry {
  envName: string;
  startLine: number;
  kind: StructuralBlockKind | null;
}

/**
 * Scan the end line of a `\includegraphics` command starting at `(lineIdx, startCol)`.
 * Supports optional `[...]` (including multi-line options) followed by `{...}`.
 */
function findIncludeGraphicsEndLine(cleanLines: string[], startLineIdx: number, afterCmdIdx: number): number {
  let lineIdx = startLineIdx;
  let col = afterCmdIdx;

  // Allow optional `*` right after \includegraphics
  if (cleanLines[lineIdx]?.[col] === '*') {
    col++;
  }

  const skipWhitespace = () => {
    while (lineIdx < cleanLines.length) {
      const s = cleanLines[lineIdx];
      while (col < s.length && /\s/.test(s[col])) col++;
      if (col < s.length) return true;
      lineIdx++;
      col = 0;
    }
    return false;
  };

  if (!skipWhitespace()) return startLineIdx + 1;

  // Optional [...] argument(s), e.g. \includegraphics[width=...]{file} or [bb][trim]{file}
  while (lineIdx < cleanLines.length && cleanLines[lineIdx][col] === '[') {
    let bracketDepth = 0;
    let closed = false;
    while (lineIdx < cleanLines.length && !closed) {
      const s = cleanLines[lineIdx];
      while (col < s.length) {
        const ch = s[col];
        if (ch === '\\') {
          col += 2;
          continue;
        }
        if (ch === '[') bracketDepth++;
        else if (ch === ']') {
          bracketDepth--;
          if (bracketDepth === 0) {
            col++;
            closed = true;
            break;
          }
        }
        col++;
      }
      if (!closed) {
        lineIdx++;
        col = 0;
      }
    }
    if (!skipWhitespace()) return Math.min(lineIdx + 1, cleanLines.length);
  }

  // Required {filename} argument
  if (lineIdx < cleanLines.length && cleanLines[lineIdx][col] === '{') {
    let braceDepth = 0;
    while (lineIdx < cleanLines.length) {
      const s = cleanLines[lineIdx];
      while (col < s.length) {
        const ch = s[col];
        if (ch === '\\') {
          col += 2;
          continue;
        }
        if (ch === '{') braceDepth++;
        else if (ch === '}') {
          braceDepth--;
          if (braceDepth === 0) {
            return lineIdx + 1; // 1-based line number
          }
        }
        col++;
      }
      lineIdx++;
      col = 0;
    }
  }

  return startLineIdx + 1;
}

/**
 * Parse a LaTeX source string into non-overlapping top-level structural blocks.
 * Nested inner structures (e.g. `tabular` inside `table`, `\includegraphics`/`subfigure`/`tikzpicture`
 * inside `figure`, or `align`/`equation` inside `subequations` or floats) are lifted to their
 * outermost enclosing structural block. Standalone display math (`\[...\]`, `$$...$$`, and
 * `equation`/`align`/`gather`/`multline`/`eqnarray`/`displaymath`/`subequations`) is classified
 * as `kind: 'equation'`.
 */
export function parseLatexBlocks(content: string): LatexBlock[] {
  const rawLines = content.split(/\r?\n/);
  const cleanLines = rawLines.map(stripLatexComment);
  const blocks: LatexBlock[] = [];
  const stack: EnvStackEntry[] = [];
  let activeStructuralDepth = 0;
  let verbatimEnv: string | null = null;
  let openDisplayMath: { delim: '\\[' | '$$'; startLine: number } | null = null;

  const tokenRe = /\\(begin|end)\s*\{([^}]+)\}|\\includegraphics(?![A-Za-z@])|\\\[|\\\]|\$\$/g;

  for (let i = 0; i < cleanLines.length; i++) {
    const lineNo = i + 1;
    const line = cleanLines[i];
    if (!line) continue;

    if (verbatimEnv) {
      const endTag = `\\end{${verbatimEnv}}`;
      if (line.includes(endTag)) {
        verbatimEnv = null;
      }
      continue;
    }

    tokenRe.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = tokenRe.exec(line)) !== null) {
      const full = match[0];
      const idx = match.index;

      // Ignore escaped tokens: e.g. `\\[6pt]` is a line break with optional arg, not display math `\[`
      if (isEscapedAt(line, idx)) {
        continue;
      }

      // If currently inside `\[ ... \]` or `$$ ... $$`, wait strictly for its matching close delimiter
      if (openDisplayMath) {
        if (
          (openDisplayMath.delim === '\\[' && full === '\\]') ||
          (openDisplayMath.delim === '$$' && full === '$$')
        ) {
          blocks.push({
            startLine: openDisplayMath.startLine,
            endLine: lineNo,
            kind: 'equation',
            envName: openDisplayMath.delim === '\\[' ? '\\[...\\]' : '$$...$$',
          });
          openDisplayMath = null;
        }
        continue;
      }

      // Opening standalone display math delimiters outside any enclosing structural block
      if (full === '\\[' || full === '$$') {
        if (activeStructuralDepth === 0) {
          openDisplayMath = { delim: full, startLine: lineNo };
        }
        continue;
      }

      // Unmatched `\]` outside display math
      if (full === '\\]') {
        continue;
      }

      // Standalone \includegraphics outside any enclosing structural block
      if (full.startsWith('\\includegraphics')) {
        if (activeStructuralDepth === 0) {
          const endLine = findIncludeGraphicsEndLine(cleanLines, i, idx + full.length);
          blocks.push({
            startLine: lineNo,
            endLine: Math.max(lineNo, endLine),
            kind: 'figure',
            envName: 'includegraphics',
          });
        }
        continue;
      }

      const cmd = match[1];
      const envName = match[2].trim();

      if (cmd === 'begin') {
        if (VERBATIM_ENVS.has(envName)) {
          const restOfLine = line.slice(idx + full.length);
          const sameLineEnd = restOfLine.indexOf(`\\end{${envName}}`);
          if (sameLineEnd === -1) {
            verbatimEnv = envName;
            break;
          }
          tokenRe.lastIndex = idx + full.length + sameLineEnd + `\\end{${envName}}`.length;
          continue;
        }
        const kind = classifyEnvironment(envName);
        if (kind) {
          stack.push({ envName, startLine: lineNo, kind });
          activeStructuralDepth++;
        }
      } else if (cmd === 'end') {
        // Match nearest open structural environment with the same name
        let matchIdx = -1;
        for (let k = stack.length - 1; k >= 0; k--) {
          if (stack[k].envName === envName) {
            matchIdx = k;
            break;
          }
        }
        if (matchIdx !== -1) {
          // Pop any unclosed inner entries down to matchIdx
          const removed = stack.splice(matchIdx);
          const target = removed[0];
          activeStructuralDepth = stack.length;

          // Emit ONLY when this was the outermost structural block (nesting rule!)
          if (activeStructuralDepth === 0 && target.kind) {
            blocks.push({
              startLine: target.startLine,
              endLine: lineNo,
              kind: target.kind,
              envName: target.envName,
            });
          }
        }
      }
    }
  }

  // Sort by startLine and deduplicate/merge any accidental overlap (e.g. same-line multi-graphic)
  blocks.sort((a, b) => a.startLine - b.startLine || b.endLine - a.endLine);
  const merged: LatexBlock[] = [];
  for (const b of blocks) {
    const prev = merged[merged.length - 1];
    if (prev && b.startLine <= prev.endLine) {
      prev.endLine = Math.max(prev.endLine, b.endLine);
    } else {
      merged.push({ ...b });
    }
  }
  return merged;
}

/**
 * Get structural blocks for a `.tex`/`.ltx` file on disk, cached by path + mtime + size.
 */
export function getLatexBlocks(filePath: string): LatexBlock[] {
  const lower = filePath.toLowerCase();
  if (!lower.endsWith('.tex') && !lower.endsWith('.ltx')) {
    return [];
  }

  let stat: fs.Stats;
  try {
    stat = fs.statSync(filePath);
    if (!stat.isFile()) return [];
  } catch {
    return [];
  }

  const key = normalizeCacheKey(filePath);
  const cached = blockCache.get(key);
  if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
    return cached.blocks;
  }

  try {
    const content = fs.readFileSync(filePath, 'utf8');
    const blocks = parseLatexBlocks(content);
    blockCache.set(key, {
      mtimeMs: stat.mtimeMs,
      size: stat.size,
      blocks,
    });
    return blocks;
  } catch {
    return [];
  }
}

/**
 * Binary-search the structural block containing `line` (1-based) in a sorted non-overlapping list.
 */
export function findBlockInList(blocks: LatexBlock[], line: number): LatexBlock | null {
  let lo = 0;
  let hi = blocks.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const b = blocks[mid];
    if (line < b.startLine) {
      hi = mid - 1;
    } else if (line > b.endLine) {
      lo = mid + 1;
    } else {
      return b;
    }
  }
  return null;
}

/**
 * Find the structural block containing `line` (1-based) in `filePath`.
 */
export function findBlockForLine(filePath: string, line: number): LatexBlock | null {
  const blocks = getLatexBlocks(filePath);
  if (blocks.length === 0) return null;
  return findBlockInList(blocks, line);
}

/**
 * Clear the parsed block cache (primarily for tests).
 */
export function clearLatexBlockCache(): void {
  blockCache.clear();
}
