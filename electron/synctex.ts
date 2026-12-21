import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import type { ForwardSyncResult, InverseSyncResult, SyncTexRect } from '../shared/types';

interface SyncNode {
  tag: number;
  line: number;
  column: number;
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  isBox: boolean;
}

interface BoxFrame {
  tag: number;
  line: number;
  column: number;
  h: number;
  v: number;
  W: number;
  H: number;
  d: number;
  isHorizontal: boolean;
}

function normalizePathKey(filePath: string): string {
  const resolved = path.resolve(filePath).replace(/\\/g, '/');
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function parseIntSafe(token: string | undefined, fallback = 0): number {
  if (!token) return fallback;
  const n = Number.parseInt(token, 10);
  return Number.isFinite(n) ? n : fallback;
}

function parsePair(token: string | undefined, prevX: number, prevY: number): [number, number] {
  if (!token) return [prevX, prevY];
  const comma = token.indexOf(',');
  if (comma === -1) return [parseIntSafe(token, prevX), prevY];
  const xPart = token.slice(0, comma);
  const yPart = token.slice(comma + 1);
  return [
    xPart === '=' ? prevX : parseIntSafe(xPart, prevX),
    yPart === '=' ? prevY : parseIntSafe(yPart, prevY),
  ];
}

function parseLink(link: string): { tag: number; line: number; column: number } | null {
  const firstComma = link.indexOf(',');
  if (firstComma === -1) return null;
  const tag = parseIntSafe(link.slice(0, firstComma), -1);
  if (tag < 0) return null;
  const rest = link.slice(firstComma + 1);
  const secondComma = rest.indexOf(',');
  if (secondComma === -1) {
    return { tag, line: parseIntSafe(rest, 0), column: 0 };
  }
  const line = parseIntSafe(rest.slice(0, secondComma), 0);
  const col = parseIntSafe(rest.slice(secondComma + 1), 0);
  return { tag, line, column: Math.max(0, col) };
}

function mergeLineRects(rects: SyncTexRect[]): SyncTexRect[] {
  if (rects.length <= 1) return rects;
  const sorted = [...rects].sort((a, b) => {
    if (a.page !== b.page) return a.page - b.page;
    const dy = a.y - b.y;
    if (Math.abs(dy) > 4) return dy;
    return a.x - b.x;
  });

  const merged: SyncTexRect[] = [];
  for (const r of sorted) {
    const last = merged[merged.length - 1];
    if (
      last &&
      last.page === r.page &&
      Math.abs(last.y - r.y) <= 5 &&
      r.x <= last.x + last.width + 18
    ) {
      const left = Math.min(last.x, r.x);
      const top = Math.min(last.y, r.y);
      const right = Math.max(last.x + last.width, r.x + r.width);
      const bottom = Math.max(last.y + last.height, r.y + r.height);
      last.x = left;
      last.y = top;
      last.width = right - left;
      last.height = bottom - top;
    } else {
      merged.push({ ...r });
    }
  }
  return merged;
}

export class SyncTexIndex {
  private readonly projectDir: string;
  private readonly inputTagToPath = new Map<number, string>();
  private readonly normalizedToTags = new Map<string, number[]>();
  private readonly basenameToTags = new Map<string, number[]>();
  private readonly nodesByPage = new Map<number, SyncNode[]>();
  private readonly nodesByTagLine = new Map<string, SyncNode[]>();

  constructor(projectDir: string) {
    this.projectDir = path.resolve(projectDir);
  }

  static fromFile(synctexPath: string, projectDir: string): SyncTexIndex {
    const rawBuffer = fs.readFileSync(synctexPath);
    const content =
      synctexPath.toLowerCase().endsWith('.gz') ||
      (rawBuffer.length >= 2 && rawBuffer[0] === 0x1f && rawBuffer[1] === 0x8b)
        ? zlib.gunzipSync(rawBuffer).toString('utf8')
        : rawBuffer.toString('utf8');
    return SyncTexIndex.parse(content, projectDir);
  }

  static parse(content: string, projectDir: string): SyncTexIndex {
    const index = new SyncTexIndex(projectDir);
    const lines = content.split(/\r?\n/);

    let unit = 1;
    let magnification = 1000;
    let xOffset = 0;
    let yOffset = 0;
    let currentPage = 0;
    let prevH = 0;
    let prevV = 0;
    let inContent = false;

    const boxStack: BoxFrame[] = [];

    const resolveInputPath = (rawPath: string): string => {
      let cleaned = rawPath.trim();
      // Remove optional quotes
      if ((cleaned.startsWith('"') && cleaned.endsWith('"')) || (cleaned.startsWith("'") && cleaned.endsWith("'"))) {
        cleaned = cleaned.slice(1, -1);
      }
      // TeX on Windows sometimes writes C:/foo/./bar.tex
      const normalized = cleaned.replace(/\\/g, '/');
      if (path.isAbsolute(normalized) || /^[a-zA-Z]:\//.test(normalized)) {
        return path.resolve(normalized);
      }
      return path.resolve(index.projectDir, normalized);
    };

    const getFactor = () => (unit / 65781.76) * (magnification / 1000);

    const recordNode = (
      tag: number,
      line: number,
      column: number,
      page: number,
      hRaw: number,
      vRaw: number,
      wRaw: number,
      hgtRaw: number,
      depthRaw: number,
      isBox: boolean
    ) => {
      if (page <= 0 || line <= 0) return;
      const filePath = index.inputTagToPath.get(tag);
      if (!filePath) return;

      const factor = getFactor();
      const x = (hRaw + xOffset) * factor;
      const baselineY = (vRaw + yOffset) * factor;
      const height = Math.max((hgtRaw + depthRaw) * factor, 7);
      const y = baselineY - hgtRaw * factor;
      const width = Math.max(wRaw * factor, 4);

      // Ignore degenerate or wildly out-of-page artifacts
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(width) || !Number.isFinite(height)) return;
      if (width > 2000 || height > 2000) return;

      const node: SyncNode = { tag, line, column, page, x, y, width, height, isBox };
      let pageList = index.nodesByPage.get(page);
      if (!pageList) {
        pageList = [];
        index.nodesByPage.set(page, pageList);
      }
      pageList.push(node);

      const key = `${tag}:${line}`;
      let tlList = index.nodesByTagLine.get(key);
      if (!tlList) {
        tlList = [];
        index.nodesByTagLine.set(key, tlList);
      }
      tlList.push(node);
    };

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line) continue;

      if (!inContent) {
        if (line.startsWith('Input:')) {
          const firstColon = line.indexOf(':', 6);
          if (firstColon !== -1) {
            const tag = parseIntSafe(line.slice(6, firstColon), -1);
            const rawFile = line.slice(firstColon + 1);
            if (tag >= 0 && rawFile) {
              const resolved = resolveInputPath(rawFile);
              index.inputTagToPath.set(tag, resolved);

              const norm = normalizePathKey(resolved);
              const existing = index.normalizedToTags.get(norm) ?? [];
              existing.push(tag);
              index.normalizedToTags.set(norm, existing);

              const base = path.basename(resolved).toLowerCase();
              const baseList = index.basenameToTags.get(base) ?? [];
              baseList.push(tag);
              index.basenameToTags.set(base, baseList);
            }
          }
          continue;
        }
        if (line.startsWith('Magnification:')) {
          magnification = parseIntSafe(line.slice(14), 1000);
          continue;
        }
        if (line.startsWith('Unit:')) {
          unit = parseIntSafe(line.slice(5), 1);
          continue;
        }
        if (line.startsWith('X Offset:')) {
          xOffset = parseIntSafe(line.slice(9), 0);
          continue;
        }
        if (line.startsWith('Y Offset:')) {
          yOffset = parseIntSafe(line.slice(9), 0);
          continue;
        }
        if (line === 'Content:') {
          inContent = true;
          continue;
        }
        continue;
      }

      if (line.startsWith('Postamble:')) break;

      const ch = line[0];

      // Page start: {<page>
      if (ch === '{') {
        currentPage = parseIntSafe(line.slice(1), currentPage);
        boxStack.length = 0;
        prevH = 0;
        prevV = 0;
        continue;
      }
      // Page end: }<page>
      if (ch === '}') {
        boxStack.length = 0;
        continue;
      }

      // Close vbox ']' or hbox ')'
      if (ch === ']' || ch === ')') {
        boxStack.pop();
        continue;
      }

      // Open vbox '[' or hbox '(' or void box 'v' / 'h'
      if (ch === '[' || ch === '(' || ch === 'v' || ch === 'h') {
        const colon = line.indexOf(':');
        if (colon === -1) continue;
        const link = parseLink(line.slice(1, colon));
        if (!link) continue;
        const rest = line.slice(colon + 1);
        const parts = rest.split(':');
        const [h, v] = parsePair(parts[0], prevH, prevV);
        prevH = h;
        prevV = v;
        const [W, H, d] = (() => {
          const whd = (parts[1] ?? '').split(',');
          return [parseIntSafe(whd[0], 0), parseIntSafe(whd[1], 0), parseIntSafe(whd[2], 0)];
        })();

        const isVoid = ch === 'v' || ch === 'h';
        const isHorizontal = ch === '(' || ch === 'h';
        if (!isVoid) {
          boxStack.push({
            tag: link.tag,
            line: link.line,
            column: link.column,
            h,
            v,
            W,
            H,
            d,
            isHorizontal,
          });
        }
        // Record boxes with valid dimensions (especially hboxes & void hboxes which wrap lines)
        if (W > 0 || H > 0) {
          recordNode(link.tag, link.line, link.column, currentPage, h, v, W, H, d, true);
        }
        continue;
      }

      // Current point 'x', kern 'k', glue 'g', math '$'
      if (ch === 'x' || ch === 'k' || ch === 'g' || ch === '$') {
        const colon = line.indexOf(':');
        if (colon === -1) continue;
        const link = parseLink(line.slice(1, colon));
        if (!link) continue;
        const rest = line.slice(colon + 1);
        const parts = rest.split(':');
        const [h, v] = parsePair(parts[0], prevH, prevV);
        prevH = h;
        prevV = v;

        const parent = boxStack[boxStack.length - 1];
        const pointWidth = parts[1] ? parseIntSafe(parts[1], 0) : 0;

        // If inside a parent hbox, compute a clean bounding slice on that line
        const effW =
          pointWidth > 0
            ? pointWidth
            : parent && parent.W > 0
              ? Math.min(Math.max(parent.h + parent.W - h, 10 * 65536), 460 * 65536)
              : 18 * 65536;
        const effH = parent && parent.H > 0 ? parent.H : 10 * 65536;
        const effD = parent && parent.d > 0 ? parent.d : 3 * 65536;

        recordNode(link.tag, link.line, link.column, currentPage, h, v, effW, effH, effD, false);
        continue;
      }
    }

    return index;
  }

  private findTagsForFile(filePath: string): number[] {
    const norm = normalizePathKey(filePath);
    const exact = this.normalizedToTags.get(norm);
    if (exact && exact.length > 0) return exact;

    const base = path.basename(filePath).toLowerCase();
    const byBase = this.basenameToTags.get(base);
    if (byBase && byBase.length > 0) return byBase;

    return [];
  }

  forwardSync(filePath: string, line: number): ForwardSyncResult | null {
    const tags = this.findTagsForFile(filePath);
    if (tags.length === 0) return null;

    const collectForLine = (targetLine: number): SyncNode[] => {
      const found: SyncNode[] = [];
      for (const tag of tags) {
        const list = this.nodesByTagLine.get(`${tag}:${targetLine}`);
        if (list) found.push(...list);
      }
      return found;
    };

    let matchedLine = line;
    let nodes = collectForLine(line);

    if (nodes.length === 0) {
      for (let delta = 1; delta <= 6; delta++) {
        const after = collectForLine(line + delta);
        if (after.length > 0) {
          nodes = after;
          matchedLine = line + delta;
          break;
        }
        if (line - delta >= 1) {
          const before = collectForLine(line - delta);
          if (before.length > 0) {
            nodes = before;
            matchedLine = line - delta;
            break;
          }
        }
      }
    }

    if (nodes.length === 0) return null;

    // Prefer the page with the most nodes for this line
    const pageCounts = new Map<number, number>();
    for (const n of nodes) {
      pageCounts.set(n.page, (pageCounts.get(n.page) ?? 0) + 1);
    }
    let bestPage = nodes[0].page;
    let bestCount = 0;
    for (const [pg, cnt] of pageCounts) {
      if (cnt > bestCount) {
        bestCount = cnt;
        bestPage = pg;
      }
    }

    const pageNodes = nodes.filter((n) => n.page === bestPage);
    // Prefer tighter line-level nodes over giant outer vbox frames when available
    const tightNodes = pageNodes.filter((n) => n.height <= 42 && n.width <= 540);
    const chosen = tightNodes.length > 0 ? tightNodes : pageNodes;

    const rawRects: SyncTexRect[] = chosen.map((n) => ({
      page: n.page,
      x: n.x,
      y: n.y,
      width: Math.min(Math.max(n.width, 8), 540),
      height: Math.min(Math.max(n.height, 10), 60),
    }));

    const rects = mergeLineRects(rawRects)
      .map((r) => ({
        ...r,
        width: Math.min(Math.max(r.width, 8), Math.max(24, 550 - Math.max(0, r.x))),
      }))
      .slice(0, 8);
    const resolvedFile = this.inputTagToPath.get(chosen[0].tag) ?? path.resolve(filePath);

    return {
      page: bestPage,
      rects,
      file: resolvedFile,
      line: matchedLine,
    };
  }

  inverseSync(page: number, xPt: number, yPt: number): InverseSyncResult | null {
    const nodes = this.nodesByPage.get(page);
    if (!nodes || nodes.length === 0) return null;

    // Ignore overly broad page-sized wrappers if smaller candidates exist
    const containing: { node: SyncNode; area: number }[] = [];
    for (const n of nodes) {
      // Allow a small comfortable vertical tolerance of ±3pt
      if (
        xPt >= n.x - 4 &&
        xPt <= n.x + n.width + 4 &&
        yPt >= n.y - 4 &&
        yPt <= n.y + n.height + 4
      ) {
        const area = n.width * n.height;
        containing.push({ node: n, area });
      }
    }

    // Filter to user project files if possible (avoid jumping into .sty packages)
    const isProjectTex = (node: SyncNode): boolean => {
      const f = this.inputTagToPath.get(node.tag);
      if (!f) return false;
      const lower = f.toLowerCase();
      return lower.endsWith('.tex') || lower.endsWith('.ltx');
    };

    const filterPreferProject = <T extends { node: SyncNode }>(arr: T[]): T[] => {
      const proj = arr.filter((item) => {
        const f = this.inputTagToPath.get(item.node.tag);
        return f && isProjectTex(item.node) && normalizePathKey(f).startsWith(normalizePathKey(this.projectDir));
      });
      if (proj.length > 0) return proj;
      const texOnly = arr.filter((item) => isProjectTex(item.node));
      return texOnly.length > 0 ? texOnly : arr;
    };

    let best: SyncNode | null = null;

    if (containing.length > 0) {
      const preferred = filterPreferProject(containing);
      // Prefer point/text records (`!isBox`) with smallest area, or smallest box
      preferred.sort((a, b) => {
        const aScore = a.area * (a.node.isBox ? 1.35 : 1.0);
        const bScore = b.area * (b.node.isBox ? 1.35 : 1.0);
        return aScore - bScore;
      });
      best = preferred[0].node;
    } else {
      // Fallback: nearest node within 48pt
      const candidates: { node: SyncNode; dist: number }[] = [];
      for (const n of nodes) {
        const dx = Math.max(n.x - xPt, 0, xPt - (n.x + n.width));
        const dy = Math.max(n.y - yPt, 0, yPt - (n.y + n.height));
        const dist = Math.hypot(dx, dy);
        if (dist <= 48) {
          candidates.push({ node: n, dist });
        }
      }
      if (candidates.length > 0) {
        const preferred = filterPreferProject(candidates);
        preferred.sort((a, b) => a.dist - b.dist || a.node.width * a.node.height - b.node.width * b.node.height);
        best = preferred[0].node;
      }
    }

    if (!best) return null;
    const file = this.inputTagToPath.get(best.tag);
    if (!file) return null;

    return {
      file,
      line: best.line,
      column: best.column,
      rect: {
        page: best.page,
        x: best.x,
        y: best.y,
        width: Math.min(Math.max(best.width, 8), 540),
        height: Math.min(Math.max(best.height, 10), 60),
      },
    };
  }

  getInputFiles(): string[] {
    return Array.from(this.inputTagToPath.values());
  }
}
