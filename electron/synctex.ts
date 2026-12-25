import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import type {
  ForwardSyncResult,
  InverseSyncResult,
  SyncBlockRange,
  SyncTexRect,
} from '../shared/types';
import {
  findBlockInList,
  getLatexBlocks,
  type LatexBlock,
  type StructuralBlockKind,
} from './latexBlocks';

type SyncNodeKind = 'inline' | 'hbox' | 'vbox' | 'void' | 'rule' | 'form' | 'point';
type ColumnZone = 'left' | 'right' | 'span';

interface SyncNode {
  tag: number;
  line: number;
  column: number;
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  kind: SyncNodeKind;
  isBox: boolean;
  isLayoutContainer: boolean;
  columnZone: ColumnZone;
}

interface InlineEvent {
  kind: 'k' | 'g' | 'x' | '$' | 'box';
  tag: number;
  line: number;
  column: number;
  h: number;
  v: number;
  W: number;
  right?: number;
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
  isLineLevelHbox: boolean;
  depth: number;
  childBoxCount: number;
  inlineEvents: InlineEvent[];
  nodeRef: SyncNode | null;
}

export interface PageColumnLayout {
  isTwoColumn: boolean;
  gutterLeft: number;
  gutterRight: number;
  gutterCenter: number;
  pageMinX: number;
  pageMaxX: number;
  pageMinY: number;
  pageMaxY: number;
}

interface PageSpatialIndex {
  layout: PageColumnLayout;
  leftBands: Map<number, SyncNode[]>;
  rightBands: Map<number, SyncNode[]>;
  spanBands: Map<number, SyncNode[]>;
}

interface PageBlock {
  blockKey: string;
  file: string;
  tag: number;
  page: number;
  startLine: number;
  endLine: number;
  kind: StructuralBlockKind;
  envName: string;
  rect: SyncTexRect;
  rects: SyncTexRect[];
  columnZone: ColumnZone;
  area: number;
}

const BAND_HEIGHT = 24;
const SPLITTABLE_BLOCK_ENVS = new Set([
  'longtable',
  'supertabular',
  'xtabular',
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
]);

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

function quantile(sortedValues: number[], q: number): number {
  if (sortedValues.length === 0) return 0;
  const idx = Math.min(
    sortedValues.length - 1,
    Math.max(0, Math.floor((sortedValues.length - 1) * q))
  );
  return sortedValues[idx];
}

function classifyColumnZone(x: number, width: number, layout?: PageColumnLayout): ColumnZone {
  if (!layout || !layout.isTwoColumn) return 'span';
  const right = x + width;
  // Genuinely spans across the gutter
  if (x < layout.gutterLeft - 8 && right > layout.gutterRight + 8) {
    return 'span';
  }
  if (right <= layout.gutterCenter + 4) return 'left';
  if (x >= layout.gutterCenter - 4) return 'right';
  return x + width / 2 < layout.gutterCenter ? 'left' : 'right';
}

function mergeLineRects(rects: SyncTexRect[], layout?: PageColumnLayout): SyncTexRect[] {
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
    let canMerge =
      !!last &&
      last.page === r.page &&
      Math.abs(last.y - r.y) <= 5 &&
      Math.abs(last.height - r.height) <= 10 &&
      r.x <= last.x + last.width + 18;

    if (canMerge && last && layout?.isTwoColumn) {
      const lastZone = classifyColumnZone(last.x, last.width, layout);
      const curZone = classifyColumnZone(r.x, r.width, layout);
      if (lastZone !== curZone && lastZone !== 'span' && curZone !== 'span') {
        canMerge = false;
      } else if (
        lastZone !== 'span' &&
        curZone !== 'span' &&
        last.x + last.width <= layout.gutterCenter + 2 &&
        r.x >= layout.gutterCenter - 2
      ) {
        canMerge = false;
      }
    }

    if (canMerge && last) {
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

function unionRects(rects: Array<{ x: number; y: number; width: number; height: number }>, page: number): SyncTexRect {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const r of rects) {
    if (r.x < minX) minX = r.x;
    if (r.y < minY) minY = r.y;
    if (r.x + r.width > maxX) maxX = r.x + r.width;
    if (r.y + r.height > maxY) maxY = r.y + r.height;
  }
  return {
    page,
    x: minX,
    y: minY,
    width: Math.max(8, maxX - minX),
    height: Math.max(10, maxY - minY),
  };
}

function addToBands(bands: Map<number, SyncNode[]>, node: SyncNode) {
  const bStart = Math.floor(node.y / BAND_HEIGHT);
  const bEnd = Math.floor((node.y + node.height) / BAND_HEIGHT);
  for (let b = bStart; b <= bEnd; b++) {
    let list = bands.get(b);
    if (!list) {
      list = [];
      bands.set(b, list);
    }
    list.push(node);
  }
}

export class SyncTexIndex {
  private readonly projectDir: string;
  private readonly projectDirNorm: string;
  private readonly inputTagToPath = new Map<number, string>();
  private readonly inputTagPriority = new Map<number, number>(); // 2 = project .tex, 1 = other .tex, 0 = .sty/.cls
  private readonly normalizedToTags = new Map<string, number[]>();
  private readonly basenameToTags = new Map<string, number[]>();
  private readonly nodesByPage = new Map<number, SyncNode[]>();
  private readonly nodesByTagLine = new Map<string, SyncNode[]>();

  // Structural blocks & spatial indexes built once at end of parse()
  private readonly blocksByTag = new Map<number, LatexBlock[]>();
  private readonly pageBlocksByPage = new Map<number, PageBlock[]>();
  private readonly pageBlocksByKey = new Map<string, PageBlock[]>();
  private readonly spatialByPage = new Map<number, PageSpatialIndex>();

  constructor(projectDir: string) {
    this.projectDir = path.resolve(projectDir);
    const normDir = normalizePathKey(this.projectDir);
    this.projectDirNorm = normDir.endsWith('/') ? normDir : `${normDir}/`;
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
    let inFormDef = false;
    let currentFormTag = -1;

    const boxStack: BoxFrame[] = [];
    const formDimensions = new Map<number, { W: number; H: number; d: number }>();

    const resolveInputPath = (rawPath: string): string => {
      let cleaned = rawPath.trim();
      if (
        (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
        (cleaned.startsWith("'") && cleaned.endsWith("'"))
      ) {
        cleaned = cleaned.slice(1, -1).trim();
      }
      if (!cleaned) return '';
      // Handle mixed Windows / POSIX slashes and embedded /./ or /../
      const normalized = cleaned.replace(/\\/g, '/');
      let resolved: string;
      if (path.isAbsolute(normalized) || /^[a-zA-Z]:\//.test(normalized)) {
        resolved = path.resolve(normalized);
      } else {
        resolved = path.resolve(index.projectDir, normalized);
      }
      // If TeX omitted the .tex extension on \input{sub/part}, resolve to .tex if present
      if (!fs.existsSync(resolved) && !path.extname(resolved) && fs.existsSync(`${resolved}.tex`)) {
        resolved = `${resolved}.tex`;
      }
      return resolved;
    };

    const registerInputLine = (line: string) => {
      const firstColon = line.indexOf(':', 6);
      if (firstColon === -1) return;
      const tag = parseIntSafe(line.slice(6, firstColon), -1);
      const rawFile = line.slice(firstColon + 1).trim();
      if (tag < 0 || !rawFile) return;

      const resolved = resolveInputPath(rawFile);
      if (!resolved) return;

      index.inputTagToPath.set(tag, resolved);

      const norm = normalizePathKey(resolved);
      const lower = norm.toLowerCase();
      const isTex = lower.endsWith('.tex') || lower.endsWith('.ltx');
      const inProject =
        norm === index.projectDirNorm.slice(0, -1) || norm.startsWith(index.projectDirNorm);
      index.inputTagPriority.set(tag, isTex ? (inProject ? 2 : 1) : 0);

      const existing = index.normalizedToTags.get(norm);
      if (existing) {
        if (!existing.includes(tag)) existing.push(tag);
      } else {
        index.normalizedToTags.set(norm, [tag]);
      }

      const base = path.basename(resolved).toLowerCase();
      const baseList = index.basenameToTags.get(base);
      if (baseList) {
        if (!baseList.includes(tag)) baseList.push(tag);
      } else {
        index.basenameToTags.set(base, [tag]);
      }
    };

    const getFactor = () => (unit / 65781.76) * (magnification / 1000);

    const recordNode = (
      tag: number,
      line: number,
      column: number,
      page: number,
      x: number,
      y: number,
      width: number,
      height: number,
      kind: SyncNodeKind,
      isLayoutContainer = false
    ): SyncNode | null => {
      if (page <= 0 || line <= 0) return null;
      if (!index.inputTagToPath.has(tag)) return null;
      if (
        !Number.isFinite(x) ||
        !Number.isFinite(y) ||
        !Number.isFinite(width) ||
        !Number.isFinite(height)
      ) {
        return null;
      }
      if (width <= 0 || height <= 0 || width > 2000 || height > 2000) return null;

      const node: SyncNode = {
        tag,
        line,
        column,
        page,
        x,
        y,
        width,
        height,
        kind,
        isBox: kind === 'hbox' || kind === 'vbox' || kind === 'void',
        isLayoutContainer,
        columnZone: 'span',
      };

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
      return node;
    };

    const flushHboxInlineEvents = (frame: BoxFrame, page: number) => {
      if (!frame.isLineLevelHbox || frame.inlineEvents.length === 0 || page <= 0) return;

      const factor = getFactor();
      const boxLeft = frame.h;
      const boxRight = frame.h + frame.W;
      const yTop = (frame.v + yOffset - frame.H) * factor;
      const lineHeight = Math.max((frame.H + frame.d) * factor, 8);

      interface RawSlice {
        tag: number;
        line: number;
        column: number;
        leftRaw: number;
        rightRaw: number;
      }

      const rawSlices: RawSlice[] = [];
      let cursor = boxLeft;
      let lastTextLink: { tag: number; line: number; column: number } | null = null;
      let sawTrailingFill = false;

      for (const ev of frame.inlineEvents) {
        if (ev.kind === 'box') {
          const r = ev.right ?? ev.h + ev.W;
          if (r > cursor) cursor = Math.min(boxRight, r);
          if (ev.tag >= 0 && ev.line > 0 && index.inputTagToPath.has(ev.tag)) {
            lastTextLink = { tag: ev.tag, line: ev.line, column: ev.column };
          }
          continue;
        }

        if (ev.kind === 'k') {
          // In SyncTeX, kern `h` is the RIGHT edge of the kern; kern spans [h - W, h].
          const wPos = Math.max(0, ev.W);
          const kernLeft = ev.h - wPos;
          const wPt = wPos * factor;
          const nearBoxRight = Math.abs((ev.h - boxRight) * factor) <= 4;
          const isTrailingFill =
            wPt >= 20 &&
            nearBoxRight &&
            lastTextLink !== null &&
            (lastTextLink.line !== ev.line || lastTextLink.tag !== ev.tag);

          if (isTrailingFill && lastTextLink) {
            // The text word before parfillskip belongs to the previous text link, not `\par`/`\end{document}`
            const wordEnd = Math.min(boxRight, Math.max(boxLeft, kernLeft));
            if (wordEnd > cursor + 1) {
              rawSlices.push({
                tag: lastTextLink.tag,
                line: lastTextLink.line,
                column: lastTextLink.column,
                leftRaw: cursor,
                rightRaw: wordEnd,
              });
            }
            cursor = Math.max(cursor, Math.min(boxRight, ev.h));
            sawTrailingFill = true;
            continue;
          }

          const segRight = Math.min(boxRight, Math.max(boxLeft, ev.h));
          const segLeft =
            segRight > cursor
              ? Math.max(boxLeft, cursor)
              : Math.max(boxLeft, Math.min(kernLeft, segRight));

          if (segRight > segLeft + 1) {
            rawSlices.push({
              tag: ev.tag,
              line: ev.line,
              column: ev.column,
              leftRaw: segLeft,
              rightRaw: segRight,
            });
          } else if (wPos > 0) {
            const kL = Math.max(boxLeft, kernLeft);
            const kR = Math.min(boxRight, ev.h);
            if (kR > kL) {
              rawSlices.push({
                tag: ev.tag,
                line: ev.line,
                column: ev.column,
                leftRaw: kL,
                rightRaw: kR,
              });
            }
          }
          if (segRight > cursor) cursor = segRight;
          lastTextLink = { tag: ev.tag, line: ev.line, column: ev.column };
          continue;
        }

        // Glue 'g', current point 'x', math '$'
        const clampedH = Math.min(boxRight, Math.max(boxLeft, ev.h));
        if (
          ev.kind === 'g' &&
          Math.abs((ev.h - boxRight) * factor) <= 2 &&
          lastTextLink !== null &&
          (lastTextLink.line !== ev.line || lastTextLink.tag !== ev.tag)
        ) {
          // Trailing \parfillskip glue right at boxRight
          sawTrailingFill = true;
          cursor = Math.max(cursor, clampedH);
          continue;
        }

        if (clampedH > cursor + 1) {
          rawSlices.push({
            tag: ev.tag,
            line: ev.line,
            column: ev.column,
            leftRaw: cursor,
            rightRaw: clampedH,
          });
          cursor = clampedH;
        } else if (ev.kind === 'x' || ev.kind === '$') {
          // Point marker at current cursor (e.g. start of inline math)
          const ptRight = Math.min(boxRight, clampedH + Math.round(6 / factor));
          if (ptRight > clampedH) {
            rawSlices.push({
              tag: ev.tag,
              line: ev.line,
              column: ev.column,
              leftRaw: clampedH,
              rightRaw: ptRight,
            });
          }
        }
        lastTextLink = { tag: ev.tag, line: ev.line, column: ev.column };
      }

      // If no trailing parfillskip terminated the line, cover remaining text up to boxRight
      if (!sawTrailingFill && lastTextLink && boxRight - cursor > 1 && (boxRight - cursor) * factor <= 240) {
        rawSlices.push({
          tag: lastTextLink.tag,
          line: lastTextLink.line,
          column: lastTextLink.column,
          leftRaw: cursor,
          rightRaw: boxRight,
        });
      }

      // Merge contiguous same-(tag, line) slices inside this hbox into crisp line segments
      const merged: RawSlice[] = [];
      const gapTolRaw = Math.round(4 / factor);
      for (const s of rawSlices) {
        if (s.rightRaw <= s.leftRaw) continue;
        const prev = merged[merged.length - 1];
        if (
          prev &&
          prev.tag === s.tag &&
          prev.line === s.line &&
          s.leftRaw <= prev.rightRaw + gapTolRaw
        ) {
          prev.rightRaw = Math.max(prev.rightRaw, s.rightRaw);
        } else {
          merged.push({ ...s });
        }
      }

      for (const seg of merged) {
        const x = (seg.leftRaw + xOffset) * factor;
        const w = Math.max((seg.rightRaw - seg.leftRaw) * factor, 4);
        recordNode(
          seg.tag,
          seg.line,
          seg.column,
          page,
          x,
          yTop,
          w,
          lineHeight,
          'inline',
          false
        );
      }
    };

    const closeFrame = () => {
      const frame = boxStack.pop();
      if (!frame) return;

      if (frame.isHorizontal) {
        flushHboxInlineEvents(frame, currentPage);
      }

      // Mark giant outer page/column containers so they never hijack text sync or bloat blocks.
      // Leaf boxes (childBoxCount === 0, e.g. large \includegraphics images) are NEVER layout containers.
      if (frame.nodeRef && frame.childBoxCount > 0) {
        const n = frame.nodeRef;
        if ((n.height > 380 && n.width > 160) || (frame.depth <= 2 && n.height > 280 && n.width > 180)) {
          n.isLayoutContainer = true;
        }
      }
    };

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line) continue;

      // Input: declarations can appear both in preamble AND mid-Content (e.g. \input{sub/part.tex})
      if (line.startsWith('Input:')) {
        registerInputLine(line);
        continue;
      }

      if (!inContent) {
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

      // Form definition blocks in SyncTeX v2: `<formTag` ... `>`
      if (ch === '<') {
        inFormDef = true;
        currentFormTag = parseIntSafe(line.slice(1), -1);
        continue;
      }
      if (ch === '>') {
        inFormDef = false;
        currentFormTag = -1;
        continue;
      }
      if (inFormDef) {
        if (currentFormTag >= 0 && !formDimensions.has(currentFormTag) && (ch === '[' || ch === '(')) {
          const colon = line.indexOf(':');
          if (colon !== -1) {
            const parts = line.slice(colon + 1).split(':');
            const whd = (parts[1] ?? '').split(',');
            const W = parseIntSafe(whd[0], 0);
            const H = parseIntSafe(whd[1], 0);
            const d = parseIntSafe(whd[2], 0);
            if (W > 0 || H + d > 0) {
              formDimensions.set(currentFormTag, { W, H, d });
            }
          }
        }
        continue;
      }

      // Page start: {<page>
      if (ch === '{') {
        while (boxStack.length > 0) closeFrame();
        currentPage = parseIntSafe(line.slice(1), currentPage);
        prevH = 0;
        prevV = 0;
        continue;
      }
      // Page end: }<page>
      if (ch === '}') {
        while (boxStack.length > 0) closeFrame();
        continue;
      }

      // Close vbox ']' or hbox ')'
      if (ch === ']' || ch === ')') {
        closeFrame();
        continue;
      }

      // Form reference: f<formTag>:<h>,<v>
      if (ch === 'f') {
        const colon = line.indexOf(':');
        if (colon !== -1) {
          const formTag = parseIntSafe(line.slice(1, colon), -1);
          const parts = line.slice(colon + 1).split(':');
          const [h, v] = parsePair(parts[0], prevH, prevV);
          prevH = h;
          prevV = v;
          const parent = boxStack[boxStack.length - 1];
          const dim = formDimensions.get(formTag);
          if (parent && dim) {
            const factor = getFactor();
            recordNode(
              parent.tag,
              parent.line,
              parent.column,
              currentPage,
              (h + xOffset) * factor,
              (v + yOffset - dim.H) * factor,
              Math.max(dim.W * factor, 4),
              Math.max((dim.H + dim.d) * factor, 4),
              'form',
              false
            );
          }
        }
        continue;
      }

      // Open vbox '[' or hbox '(' or void box 'v' / 'h' or rule 'r'
      if (ch === '[' || ch === '(' || ch === 'v' || ch === 'h' || ch === 'r') {
        const colon = line.indexOf(':');
        if (colon === -1) continue;
        const link = parseLink(line.slice(1, colon));
        if (!link) continue;
        const rest = line.slice(colon + 1);
        const parts = rest.split(':');
        const [h, v] = parsePair(parts[0], prevH, prevV);
        prevH = h;
        prevV = v;
        const whd = (parts[1] ?? '').split(',');
        const W = parseIntSafe(whd[0], 0);
        const H = parseIntSafe(whd[1], 0);
        const d = parseIntSafe(whd[2], 0);

        const factor = getFactor();
        const x = (h + xOffset) * factor;
        const y = (v + yOffset - H) * factor;
        const width = W * factor;
        const height = (H + d) * factor;

        const parent = boxStack[boxStack.length - 1];

        if (ch === 'r') {
          // Skip 0-width vertical struts and giant column divider rules
          if (width >= 2 && height > 0 && height <= 120) {
            recordNode(link.tag, link.line, link.column, currentPage, x, y, width, Math.max(height, 2), 'rule', false);
          }
          continue;
        }

        const isVoid = ch === 'v' || ch === 'h';
        const isHorizontal = ch === '(' || ch === 'h';

        if (parent) {
          parent.childBoxCount++;
          // Notify line-level parent hbox of child box horizontal extent so inline segments don't cross it
          if (parent.isLineLevelHbox && W > 0 && Math.abs((v - parent.v) * factor) <= 28) {
            parent.inlineEvents.push({
              kind: 'box',
              tag: link.tag,
              line: link.line,
              column: link.column,
              h,
              v,
              W,
              right: h + W,
            });
          }
        }

        let nodeRef: SyncNode | null = null;
        if (isVoid) {
          // Record void boxes only when they carry real 2D area (e.g. graphic/image boxes),
          // skipping 0-height \indent spacers (H=0,d=0) and 0-width markers.
          if (width > 0.5 && height > 0.5) {
            nodeRef = recordNode(
              link.tag,
              link.line,
              link.column,
              currentPage,
              x,
              y,
              width,
              height,
              'void',
              false
            );
          }
        } else {
          if (width > 0.5 && height > 0.5) {
            nodeRef = recordNode(
              link.tag,
              link.line,
              link.column,
              currentPage,
              x,
              y,
              width,
              height,
              isHorizontal ? 'hbox' : 'vbox',
              false
            );
          }
          const isLineLevelHbox = isHorizontal && width > 0.5 && height > 0.5 && height <= 120;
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
            isLineLevelHbox,
            depth: boxStack.length,
            childBoxCount: 0,
            inlineEvents: [],
            nodeRef,
          });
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
        const W = ch === 'k' && parts[1] ? parseIntSafe(parts[1], 0) : 0;

        const top = boxStack[boxStack.length - 1];
        const factor = getFactor();

        if (top && top.isHorizontal && top.isLineLevelHbox && Math.abs((v - top.v) * factor) <= 28) {
          // Buffer inside the enclosing line-level hbox for exact sibling-sliced segment emission
          top.inlineEvents.push({
            kind: ch,
            tag: link.tag,
            line: link.line,
            column: link.column,
            h,
            v,
            W,
          });
        } else if (ch === '$' || ch === 'x') {
          // Standalone math/current-point outside a line-level hbox: NEVER inherit vbox/column height!
          const x = (h + xOffset) * factor;
          const y = (v + yOffset) * factor - 9;
          recordNode(link.tag, link.line, link.column, currentPage, x, y, 12, 12, 'point', false);
        }
        // Ignore k/g directly inside a vbox or giant column-container hbox (inter-column/margin glue)
        continue;
      }
    }

    while (boxStack.length > 0) closeFrame();

    index.finalizeIndex();
    return index;
  }

  private finalizeIndex() {
    // 1. Parse LaTeX structural blocks for all referenced .tex/.ltx files
    for (const [tag, filePath] of this.inputTagToPath) {
      const blocks = getLatexBlocks(filePath);
      if (blocks.length > 0) {
        this.blocksByTag.set(tag, blocks);
      }
    }

    // 2. Detect per-page column layouts (with document-level fallback for sparse pages)
    const rawLayouts = new Map<number, PageColumnLayout>();
    const twoColSamples: PageColumnLayout[] = [];

    for (const [page, nodes] of this.nodesByPage) {
      const layout = this.detectPageColumnLayout(nodes);
      rawLayouts.set(page, layout);
      if (layout.isTwoColumn) {
        twoColSamples.push(layout);
      }
    }

    // Compute median document-level two-column gutter if any page clearly detected two columns
    let docTwoColFallback: { gutterLeft: number; gutterRight: number; gutterCenter: number } | null = null;
    if (twoColSamples.length > 0) {
      const lefts = twoColSamples.map((l) => l.gutterLeft).sort((a, b) => a - b);
      const rights = twoColSamples.map((l) => l.gutterRight).sort((a, b) => a - b);
      const gl = quantile(lefts, 0.5);
      const gr = quantile(rights, 0.5);
      docTwoColFallback = { gutterLeft: gl, gutterRight: gr, gutterCenter: (gl + gr) / 2 };
    }

    // Propagate document two-column gutter to sparse pages (e.g. last page with 1 column filled)
    // unless that page has substantial narrow-to-medium body lines crossing the gutter.
    if (docTwoColFallback) {
      for (const [page, layout] of rawLayouts) {
        if (layout.isTwoColumn) continue;
        const nodes = this.nodesByPage.get(page) ?? [];
        const span = layout.pageMaxX - layout.pageMinX;
        const lineHboxes = nodes.filter(
          (n) =>
            !n.isLayoutContainer &&
            n.kind === 'hbox' &&
            n.height >= 4 &&
            n.height <= 36 &&
            n.width >= 60
        );
        // Lines that are narrower than full-width spanning lines yet cross the gutter indicate genuine 1-col prose
        const crossingNonFull = lineHboxes.filter(
          (b) =>
            b.x < docTwoColFallback!.gutterLeft - 6 &&
            b.x + b.width > docTwoColFallback!.gutterRight + 6 &&
            (span <= 0 || b.width < span * 0.85)
        );
        if (crossingNonFull.length <= 1) {
          layout.isTwoColumn = true;
          layout.gutterLeft = docTwoColFallback.gutterLeft;
          layout.gutterRight = docTwoColFallback.gutterRight;
          layout.gutterCenter = docTwoColFallback.gutterCenter;
        }
      }
    }

    // 3. Classify nodes by column zone and build per-page spatial band indexes
    for (const [page, nodes] of this.nodesByPage) {
      const layout = rawLayouts.get(page)!;
      const leftBands = new Map<number, SyncNode[]>();
      const rightBands = new Map<number, SyncNode[]>();
      const spanBands = new Map<number, SyncNode[]>();

      for (const n of nodes) {
        n.columnZone = classifyColumnZone(n.x, n.width, layout);
        if (n.isLayoutContainer) continue;
        if (layout.isTwoColumn) {
          if (n.columnZone === 'left') addToBands(leftBands, n);
          else if (n.columnZone === 'right') addToBands(rightBands, n);
          else addToBands(spanBands, n);
        } else {
          addToBands(spanBands, n);
        }
      }

      this.spatialByPage.set(page, { layout, leftBands, rightBands, spanBands });
    }

    // 4. Pre-compute unified PDF bounding boxes for every structural block on every page
    this.buildPageBlocks(rawLayouts);
  }

  private detectPageColumnLayout(nodes: SyncNode[]): PageColumnLayout {
    let pageMinX = Number.POSITIVE_INFINITY;
    let pageMaxX = Number.NEGATIVE_INFINITY;
    let pageMinY = Number.POSITIVE_INFINITY;
    let pageMaxY = Number.NEGATIVE_INFINITY;

    for (const n of nodes) {
      if (n.width > 800 || n.height > 1000) continue;
      if (n.x < pageMinX) pageMinX = n.x;
      if (n.x + n.width > pageMaxX) pageMaxX = n.x + n.width;
      if (n.y < pageMinY) pageMinY = n.y;
      if (n.y + n.height > pageMaxY) pageMaxY = n.y + n.height;
    }

    if (!Number.isFinite(pageMinX)) {
      return {
        isTwoColumn: false,
        gutterLeft: 0,
        gutterRight: 0,
        gutterCenter: 0,
        pageMinX: 0,
        pageMaxX: 612,
        pageMinY: 0,
        pageMaxY: 792,
      };
    }

    const span = pageMaxX - pageMinX;
    if (span < 260) {
      return {
        isTwoColumn: false,
        gutterLeft: 0,
        gutterRight: 0,
        gutterCenter: 0,
        pageMinX,
        pageMaxX,
        pageMinY,
        pageMaxY,
      };
    }

    const midGuess = (pageMinX + pageMaxX) / 2;
    const maxColWidth = span * 0.56;

    const lineHboxes = nodes.filter(
      (n) =>
        !n.isLayoutContainer &&
        n.kind === 'hbox' &&
        n.height >= 4 &&
        n.height <= 40 &&
        n.width >= 55 &&
        n.width <= maxColWidth
    );

    const leftBoxes: SyncNode[] = [];
    const rightBoxes: SyncNode[] = [];

    for (const b of lineHboxes) {
      const center = b.x + b.width / 2;
      if (center < midGuess && b.x + b.width <= midGuess + 20) {
        leftBoxes.push(b);
      } else if (center > midGuess && b.x >= midGuess - 20) {
        rightBoxes.push(b);
      }
    }

    if (leftBoxes.length >= 2 && rightBoxes.length >= 2 && leftBoxes.length + rightBoxes.length >= 5) {
      const leftRights = leftBoxes.map((b) => b.x + b.width).sort((a, b) => a - b);
      const rightLefts = rightBoxes.map((b) => b.x).sort((a, b) => a - b);

      // Use 85th / 15th percentiles to resist occasional overfull hbox protrusion
      const gutterLeft = quantile(leftRights, 0.85);
      const gutterRight = quantile(rightLefts, 0.15);
      const gutterWidth = gutterRight - gutterLeft;

      if (
        gutterWidth >= 4 &&
        gutterWidth <= 65 &&
        gutterLeft > pageMinX + 75 &&
        gutterRight < pageMaxX - 75
      ) {
        const gutterCenter = (gutterLeft + gutterRight) / 2;
        const straddling = lineHboxes.filter(
          (b) => b.x < gutterLeft - 6 && b.x + b.width > gutterRight + 6
        );
        if (straddling.length / Math.max(1, lineHboxes.length) < 0.18) {
          return {
            isTwoColumn: true,
            gutterLeft,
            gutterRight,
            gutterCenter,
            pageMinX,
            pageMaxX,
            pageMinY,
            pageMaxY,
          };
        }
      }
    }

    return {
      isTwoColumn: false,
      gutterLeft: 0,
      gutterRight: 0,
      gutterCenter: 0,
      pageMinX,
      pageMaxX,
      pageMinY,
      pageMaxY,
    };
  }

  private buildPageBlocks(layouts: Map<number, PageColumnLayout>) {
    // Group non-container nodes by (fileNorm + startLine, page)
    interface BlockBucket {
      blockKey: string;
      file: string;
      tag: number;
      page: number;
      block: LatexBlock;
      nodes: SyncNode[];
    }

    const buckets = new Map<string, BlockBucket>();

    for (const [page, nodes] of this.nodesByPage) {
      for (const n of nodes) {
        if (n.isLayoutContainer) continue;
        const blocks = this.blocksByTag.get(n.tag);
        if (!blocks || blocks.length === 0) continue;
        const block = findBlockInList(blocks, n.line);
        if (!block) continue;

        const file = this.inputTagToPath.get(n.tag);
        if (!file) continue;
        const fileNorm = normalizePathKey(file);
        const blockKey = `${fileNorm}:${block.startLine}`;
        const bucketKey = `${blockKey}@${page}`;

        let bucket = buckets.get(bucketKey);
        if (!bucket) {
          bucket = { blockKey, file, tag: n.tag, page, block, nodes: [] };
          buckets.set(bucketKey, bucket);
        }
        bucket.nodes.push(n);
      }
    }

    for (const bucket of buckets.values()) {
      const layout = layouts.get(bucket.page);
      const pageHeight = layout ? Math.max(500, layout.pageMaxY - layout.pageMinY) : 720;
      const pageWidth = layout ? Math.max(350, layout.pageMaxX - layout.pageMinX) : 500;

      // Filter out any stray page-sized wrappers that somehow slipped through
      const validNodes = bucket.nodes.filter(
        (n) => !(n.isBox && n.width > pageWidth * 0.92 && n.height > pageHeight * 0.85)
      );
      let usable = validNodes.length > 0 ? validNodes : bucket.nodes;
      if (usable.length === 0) continue;

      // TeX often emits the preceding paragraph's final line / abovedisplayskip glue on an equation's
      // opening line (`\begin{equation}`, `\[`, `$$`) when there is no blank line before it.
      // Exclude stray startLine nodes that sit strictly above the actual displayed formula body.
      if (bucket.block.kind === 'equation') {
        if (bucket.block.endLine > bucket.block.startLine) {
          const bodyNodes = usable.filter((n) => n.line > bucket.block.startLine);
          if (bodyNodes.length > 0) {
            let bodyMinY = Infinity;
            let bodyMaxY = -Infinity;
            for (const bn of bodyNodes) {
              if (bn.y < bodyMinY) bodyMinY = bn.y;
              if (bn.y + bn.height > bodyMaxY) bodyMaxY = bn.y + bn.height;
            }
            const filtered = usable.filter(
              (n) =>
                n.line > bucket.block.startLine ||
                (n.y + n.height >= bodyMinY - 10 && n.y <= bodyMaxY + 10)
            );
            if (filtered.length > 0) usable = filtered;
          }
        } else if (bucket.block.startLine > 1) {
          // Single-line display math (`\[ ... \]` or `$$ ... $$`): drop stray preceding-line glue
          // overlapping the prose line directly above if lower equation nodes exist.
          const prevLineNodes = this.nodesByTagLine.get(`${bucket.tag}:${bucket.block.startLine - 1}`);
          if (prevLineNodes && prevLineNodes.length > 0) {
            const prevOnPage = prevLineNodes.filter((n) => n.page === bucket.page && !n.isLayoutContainer);
            if (prevOnPage.length > 0) {
              let prevMinY = Infinity;
              let prevMaxY = -Infinity;
              for (const pn of prevOnPage) {
                if (pn.y < prevMinY) prevMinY = pn.y;
                if (pn.y + pn.height > prevMaxY) prevMaxY = pn.y + pn.height;
              }
              const nonOverlapping = usable.filter(
                (n) => n.y >= prevMaxY - 1 || n.y + n.height <= prevMinY + 1
              );
              if (nonOverlapping.length > 0) usable = nonOverlapping;
            }
          }
        }
      }

      let rects: SyncTexRect[];

      // Handle longtable/supertabular split across two columns on the same page
      if (layout?.isTwoColumn && SPLITTABLE_BLOCK_ENVS.has(bucket.block.envName)) {
        const leftNodes = usable.filter((n) => n.columnZone === 'left');
        const rightNodes = usable.filter((n) => n.columnZone === 'right');
        const spanNodes = usable.filter((n) => n.columnZone === 'span');
        if (leftNodes.length > 0 && rightNodes.length > 0 && spanNodes.length === 0) {
          rects = [
            { ...unionRects(leftNodes, bucket.page), kind: bucket.block.kind },
            { ...unionRects(rightNodes, bucket.page), kind: bucket.block.kind },
          ];
        } else {
          rects = [{ ...unionRects(usable, bucket.page), kind: bucket.block.kind }];
        }
      } else {
        rects = [{ ...unionRects(usable, bucket.page), kind: bucket.block.kind }];
      }

      const primaryRect = rects[0];
      const columnZone =
        rects.length > 1
          ? 'span'
          : classifyColumnZone(primaryRect.x, primaryRect.width, layout);

      const pageBlock: PageBlock = {
        blockKey: bucket.blockKey,
        file: bucket.file,
        tag: bucket.tag,
        page: bucket.page,
        startLine: bucket.block.startLine,
        endLine: bucket.block.endLine,
        kind: bucket.block.kind,
        envName: bucket.block.envName,
        rect: primaryRect,
        rects,
        columnZone,
        area: primaryRect.width * primaryRect.height,
      };

      let pageList = this.pageBlocksByPage.get(bucket.page);
      if (!pageList) {
        pageList = [];
        this.pageBlocksByPage.set(bucket.page, pageList);
      }
      pageList.push(pageBlock);

      let keyList = this.pageBlocksByKey.get(bucket.blockKey);
      if (!keyList) {
        keyList = [];
        this.pageBlocksByKey.set(bucket.blockKey, keyList);
      }
      keyList.push(pageBlock);
    }

    for (const keyList of this.pageBlocksByKey.values()) {
      keyList.sort((a, b) => a.page - b.page);
    }
  }

  private findTagsForFile(filePath: string): number[] {
    const norm = normalizePathKey(filePath);
    const exact = this.normalizedToTags.get(norm);
    if (exact && exact.length > 0) return exact;

    const base = path.basename(filePath).toLowerCase();
    const byBase = this.basenameToTags.get(base);
    if (!byBase || byBase.length === 0) return [];
    if (byBase.length === 1) return byBase;

    // Disambiguate duplicate basenames by longest common path suffix
    const targetSegs = norm.split('/');
    let bestScore = -1;
    let bestTags: number[] = [];
    for (const tag of byBase) {
      const p = this.inputTagToPath.get(tag);
      if (!p) continue;
      const segs = normalizePathKey(p).split('/');
      let score = 0;
      for (let i = 1; i <= Math.min(targetSegs.length, segs.length); i++) {
        if (targetSegs[targetSegs.length - i] === segs[segs.length - i]) score++;
        else break;
      }
      if (score > bestScore) {
        bestScore = score;
        bestTags = [tag];
      } else if (score === bestScore) {
        bestTags.push(tag);
      }
    }
    return bestTags.length > 0 ? bestTags : byBase;
  }

  private getBlockRangeMeta(pb: PageBlock): SyncBlockRange {
    return {
      startLine: pb.startLine,
      endLine: pb.endLine,
      kind: pb.kind,
      envName: pb.envName,
    };
  }

  forwardSync(filePath: string, line: number): ForwardSyncResult | null {
    const tags = this.findTagsForFile(filePath);
    if (tags.length === 0) return null;

    const resolvedFile = this.inputTagToPath.get(tags[0]) ?? path.resolve(filePath);

    // 1. Unified whole-block forward sync if cursor line is anywhere inside a structural block
    for (const tag of tags) {
      const blocks = this.blocksByTag.get(tag);
      if (!blocks) continue;
      const block = findBlockInList(blocks, line);
      if (!block) continue;

      const fileNorm = normalizePathKey(this.inputTagToPath.get(tag) ?? resolvedFile);
      const blockKey = `${fileNorm}:${block.startLine}`;
      const pageBlocks = this.pageBlocksByKey.get(blockKey);
      if (pageBlocks && pageBlocks.length > 0) {
        // For multi-page blocks (e.g. longtable), prefer the page containing nodes for the cursor's exact line
        let chosen = pageBlocks[0];
        if (pageBlocks.length > 1) {
          const lineNodes = this.nodesByTagLine.get(`${tag}:${line}`);
          if (lineNodes && lineNodes.length > 0) {
            const targetPg = lineNodes[0].page;
            const matchedPg = pageBlocks.find((pb) => pb.page === targetPg);
            if (matchedPg) chosen = matchedPg;
          }
        }
        return {
          page: chosen.page,
          rects: chosen.rects.map((r) => ({ ...r, kind: chosen.kind })),
          file: chosen.file,
          line,
          blockRange: this.getBlockRangeMeta(chosen),
        };
      }
    }

    // 2. Standard line forward sync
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

    // Exclude giant layout containers when non-container nodes exist
    const nonContainers = nodes.filter((n) => !n.isLayoutContainer);
    const pool = nonContainers.length > 0 ? nonContainers : nodes;

    // Prefer the page with the highest weighted node count (inline text segments weighted higher)
    const pageScores = new Map<number, number>();
    for (const n of pool) {
      const w = n.kind === 'inline' ? 3 : 1;
      pageScores.set(n.page, (pageScores.get(n.page) ?? 0) + w);
    }
    let bestPage = pool[0].page;
    let bestScore = -1;
    for (const [pg, sc] of pageScores) {
      if (sc > bestScore) {
        bestScore = sc;
        bestPage = pg;
      }
    }

    const pageNodes = pool.filter((n) => n.page === bestPage);
    // Combine inline text segments with tight hbox/void boxes for this exact line (e.g. display math/fractions/headings),
    // excluding outer vbox containers when tighter elements exist.
    const lineLevelNodes = pageNodes.filter(
      (n) =>
        n.kind === 'inline' ||
        n.kind === 'point' ||
        ((n.kind === 'hbox' || n.kind === 'void') && n.height <= 64 && n.width <= 560)
    );
    const chosen = lineLevelNodes.length > 0 ? lineLevelNodes : pageNodes;

    const layout = this.spatialByPage.get(bestPage)?.layout;
    const rawRects: SyncTexRect[] = chosen.map((n) => ({
      page: n.page,
      x: n.x,
      y: n.y,
      width: Math.max(n.width, 8),
      height: Math.max(n.height, 10),
      kind: 'line',
    }));

    const rects = mergeLineRects(rawRects, layout)
      .map((r) => ({ ...r, kind: 'line' as const }))
      .slice(0, 12);

    const file = this.inputTagToPath.get(chosen[0].tag) ?? resolvedFile;

    return {
      page: bestPage,
      rects,
      file,
      line: matchedLine,
    };
  }

  inverseSync(page: number, xPt: number, yPt: number): InverseSyncResult | null {
    const spatial = this.spatialByPage.get(page);
    if (!spatial) return null;

    const { layout } = spatial;
    const clickCol: 'left' | 'right' =
      layout.isTwoColumn && xPt >= layout.gutterCenter ? 'right' : 'left';

    // 1. Direct unified block hit-test (covers image center, whitespace, rules, table cells, captions)
    const pageBlocks = this.pageBlocksByPage.get(page);
    if (pageBlocks && pageBlocks.length > 0) {
      let bestBlock: { pb: PageBlock; hitRect: SyncTexRect; area: number } | null = null;
      for (const pb of pageBlocks) {
        // Respect two-column affinity so left-column clicks near gutter never clip right-column blocks
        if (layout.isTwoColumn && pb.columnZone !== 'span' && pb.columnZone !== clickCol) {
          continue;
        }
        for (const r of pb.rects) {
          // Clamp horizontal margin so it never crosses gutterCenter
          let minX = r.x - 3;
          let maxX = r.x + r.width + 3;
          if (layout.isTwoColumn && pb.columnZone === 'left') {
            maxX = Math.min(maxX, layout.gutterCenter);
          } else if (layout.isTwoColumn && pb.columnZone === 'right') {
            minX = Math.max(minX, layout.gutterCenter);
          }
          if (xPt >= minX && xPt <= maxX && yPt >= r.y - 3 && yPt <= r.y + r.height + 3) {
            const area = r.width * r.height;
            if (!bestBlock || area < bestBlock.area) {
              bestBlock = { pb, hitRect: r, area };
            }
          }
        }
      }

      if (bestBlock) {
        const { pb, hitRect } = bestBlock;
        const unifiedRect: SyncTexRect = { ...hitRect, kind: pb.kind };
        const allRects: SyncTexRect[] = pb.rects.map((r) => ({ ...r, kind: pb.kind }));
        return {
          file: pb.file,
          line: pb.startLine,
          endLine: pb.endLine,
          column: 0,
          rect: unifiedRect,
          rects: allRects,
          blockRange: this.getBlockRangeMeta(pb),
        };
      }
    }

    // 2. Spatial index query (O(1) band lookup, strictly column-partitioned in two-column mode)
    const eligibleBandMaps: Map<number, SyncNode[]>[] = layout.isTwoColumn
      ? [clickCol === 'left' ? spatial.leftBands : spatial.rightBands, spatial.spanBands]
      : [spatial.spanBands];

    const centerBand = Math.floor(yPt / BAND_HEIGHT);

    const gatherBandNodes = (bandMaps: Map<number, SyncNode[]>[], radiusBands: number): SyncNode[] => {
      const seen = new Set<SyncNode>();
      const out: SyncNode[] = [];
      for (const bm of bandMaps) {
        for (let b = centerBand - radiusBands; b <= centerBand + radiusBands; b++) {
          const list = bm.get(b);
          if (!list) continue;
          for (const n of list) {
            if (!seen.has(n)) {
              seen.add(n);
              out.push(n);
            }
          }
        }
      }
      return out;
    };

    const pickPreferredPriority = <T extends { node: SyncNode }>(items: T[]): T[] => {
      let maxPrio = -1;
      for (const it of items) {
        const p = this.inputTagPriority.get(it.node.tag) ?? 0;
        if (p > maxPrio) maxPrio = p;
      }
      return items.filter((it) => (this.inputTagPriority.get(it.node.tag) ?? 0) === maxPrio);
    };

    // 2a. Exact / tight containment in immediate bands (±1 band = ±24pt)
    const nearNodes = gatherBandNodes(eligibleBandMaps, 1);
    const containing: { node: SyncNode; score: number }[] = [];

    for (const n of nearNodes) {
      let minX = n.x - 2.5;
      let maxX = n.x + n.width + 2.5;
      if (layout.isTwoColumn && n.columnZone === 'left') {
        maxX = Math.min(maxX, layout.gutterCenter);
      } else if (layout.isTwoColumn && n.columnZone === 'right') {
        minX = Math.max(minX, layout.gutterCenter);
      }

      if (xPt >= minX && xPt <= maxX && yPt >= n.y - 3 && yPt <= n.y + n.height + 3) {
        const area = n.width * n.height;
        const centerYDist = Math.abs(yPt - (n.y + n.height / 2));
        // Strongly prefer synthesized inline text segments over enclosing hbox/vbox frames
        const kindWeight =
          n.kind === 'inline'
            ? 0.5
            : n.kind === 'point'
              ? 0.75
              : n.kind === 'hbox'
                ? 1.4
                : 2.2;
        const score = area * kindWeight + centerYDist * 12;
        containing.push({ node: n, score });
      }
    }

    let best: SyncNode | null = null;

    if (containing.length > 0) {
      const preferred = pickPreferredPriority(containing);
      preferred.sort((a, b) => a.score - b.score);
      best = preferred[0].node;
    } else {
      // 2b. Anisotropic nearest-node fallback within the SAME column + spanning elements (±3 bands = ±72pt)
      const fallbackNodes = gatherBandNodes(eligibleBandMaps, 3);
      const candidates: { node: SyncNode; dist: number; area: number }[] = [];

      for (const n of fallbackNodes) {
        const dx = Math.max(n.x - xPt, 0, xPt - (n.x + n.width));
        const dy = Math.max(n.y - yPt, 0, yPt - (n.y + n.height));
        // Anisotropic distance: comfortable vertical tolerance, stricter horizontal preference
        const anisoDist = Math.hypot(dx * 1.45, dy * 1.0);
        if (anisoDist <= 54) {
          // Slight tie-breaker favoring inline segments over container boxes
          const penalty = n.kind === 'inline' ? 0 : n.isBox ? 1.5 : 0.5;
          candidates.push({ node: n, dist: anisoDist + penalty, area: n.width * n.height });
        }
      }

      if (candidates.length > 0) {
        const preferred = pickPreferredPriority(candidates);
        preferred.sort((a, b) => a.dist - b.dist || a.area - b.area);
        best = preferred[0].node;
      }
    }

    if (!best) return null;
    const file = this.inputTagToPath.get(best.tag);
    if (!file) return null;

    // 3. Block lifting: if the matched node's (file, line) belongs to a structural block,
    // return the unified whole-block range and PDF bounding box!
    const blocks = this.blocksByTag.get(best.tag);
    if (blocks && blocks.length > 0) {
      const block = findBlockInList(blocks, best.line);
      if (block) {
        const fileNorm = normalizePathKey(file);
        const blockKey = `${fileNorm}:${block.startLine}`;
        const pbs = this.pageBlocksByKey.get(blockKey);
        const pbOnPage = pbs?.find((p) => p.page === page) ?? pbs?.[0];
        if (pbOnPage) {
          const unifiedRect: SyncTexRect = { ...pbOnPage.rect, kind: pbOnPage.kind };
          const allRects: SyncTexRect[] = pbOnPage.rects.map((r) => ({ ...r, kind: pbOnPage.kind }));
          return {
            file: pbOnPage.file,
            line: pbOnPage.startLine,
            endLine: pbOnPage.endLine,
            column: 0,
            rect: unifiedRect,
            rects: allRects,
            blockRange: this.getBlockRangeMeta(pbOnPage),
          };
        }
        // Even if block had no separate pageBlock entry, still return its blockRange
        const fallbackRect: SyncTexRect = {
          page: best.page,
          x: best.x,
          y: best.y,
          width: Math.max(best.width, 8),
          height: Math.max(best.height, 10),
          kind: block.kind,
        };
        return {
          file,
          line: block.startLine,
          endLine: block.endLine,
          column: 0,
          rect: fallbackRect,
          rects: [fallbackRect],
          blockRange: {
            startLine: block.startLine,
            endLine: block.endLine,
            kind: block.kind,
            envName: block.envName,
          },
        };
      }
    }

    // 4. Standard line result
    const lineRect: SyncTexRect = {
      page: best.page,
      x: best.x,
      y: best.y,
      width: Math.max(best.width, 8),
      height: Math.max(best.height, 10),
      kind: 'line',
    };

    return {
      file,
      line: best.line,
      column: best.column,
      rect: lineRect,
      rects: [lineRect],
    };
  }

  getPageLayout(page: number): PageColumnLayout | null {
    return this.spatialByPage.get(page)?.layout ?? null;
  }

  getInputFiles(): string[] {
    return Array.from(this.inputTagToPath.values());
  }
}
