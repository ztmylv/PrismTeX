import path from 'node:path';
import type { DiagnosticItem } from '../shared/types';

export function parseCompileLog(logText: string, mainFile: string): DiagnosticItem[] {
  const diagnostics: DiagnosticItem[] = [];
  const seen = new Set<string>();
  const projectDir = path.dirname(mainFile);
  const lines = logText.split(/\r?\n/);

  const pushDiag = (severity: 'error' | 'warning', file: string, line: number, message: string, raw: string) => {
    const resolvedFile = file
      ? path.isAbsolute(file)
        ? path.resolve(file)
        : path.resolve(projectDir, file)
      : path.resolve(mainFile);
    const cleanMsg = message.trim().slice(0, 260);
    if (!cleanMsg) return;
    const key = `${severity}|${resolvedFile.toLowerCase()}|${line}|${cleanMsg}`;
    if (seen.has(key)) return;
    seen.add(key);
    diagnostics.push({
      id: `diag-${diagnostics.length + 1}`,
      severity,
      file: resolvedFile,
      line: Math.max(1, line),
      message: cleanMsg,
      raw,
    });
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // 1. Tectonic format: error: path/to/file.tex:42: message  OR  warning: ...
    const tectonicMatch = /^(error|warning):\s*(?:([^:\r\n]+?\.(?:tex|bib|sty|cls)):(\d+):\s*)?(.+)$/i.exec(line);
    if (tectonicMatch) {
      const sev = tectonicMatch[1].toLowerCase() === 'error' ? 'error' : 'warning';
      const file = tectonicMatch[2] || mainFile;
      let lineNo = tectonicMatch[3] ? Number.parseInt(tectonicMatch[3], 10) : 0;
      const msg = tectonicMatch[4].trim();

      // Look ahead for `l.42` if Tectonic didn't inline the line number
      if (!lineNo) {
        for (let j = i + 1; j < Math.min(i + 6, lines.length); j++) {
          const lm = /^l\.(\d+)\b/.exec(lines[j]);
          if (lm) {
            lineNo = Number.parseInt(lm[1], 10);
            break;
          }
        }
      }
      // Skip noisy generic wrapper lines when a more specific error already exists
      if (/halted on potentially-recoverable error/i.test(msg)) continue;
      if (/something bad happened inside xetex/i.test(msg)) continue;
      if (/unrecoverable error/i.test(msg) && diagnostics.some((d) => d.severity === 'error')) continue;
      if (/compilation failed/i.test(msg) && diagnostics.some((d) => d.severity === 'error')) continue;
      pushDiag(sev, file, lineNo || 1, msg, line);
      continue;
    }

    // 2. -file-line-error format: ./main.tex:42: Undefined control sequence.
    const fleMatch = /^([A-Za-z]:[\\/][^:\r\n]+|\.{0,2}[\\/]?[^:\r\n]+?\.(?:tex|bib|sty|cls)):(\d+):\s*(.+)$/.exec(line);
    if (fleMatch) {
      pushDiag('error', fleMatch[1], Number.parseInt(fleMatch[2], 10), fleMatch[3], line);
      continue;
    }

    // 3. Classic TeX error: ! Undefined control sequence. followed by l.42 ...
    if (line.startsWith('! ')) {
      const msg = line.slice(2).trim();
      let lineNo = 1;
      for (let j = i + 1; j < Math.min(i + 8, lines.length); j++) {
        const lm = /^l\.(\d+)\b/.exec(lines[j]);
        if (lm) {
          lineNo = Number.parseInt(lm[1], 10);
          break;
        }
      }
      pushDiag('error', mainFile, lineNo, msg, line);
      continue;
    }

    // 4. LaTeX Warning / Package Warning
    const warnMatch = /^(?:LaTeX|Package\s+\w+)\s+Warning:\s*(.+?)(?:\s+on input line\s+(\d+))?\.?$/i.exec(line);
    if (warnMatch) {
      let msg = warnMatch[1];
      let lineNo = warnMatch[2] ? Number.parseInt(warnMatch[2], 10) : 0;
      if (!lineNo && i + 1 < lines.length) {
        const nextLineMatch = /on input line\s+(\d+)/i.exec(lines[i + 1]);
        if (nextLineMatch) {
          lineNo = Number.parseInt(nextLineMatch[1], 10);
          msg += ' ' + lines[i + 1].trim();
        }
      }
      pushDiag('warning', mainFile, lineNo || 1, msg, line);
      continue;
    }

    // 5. Overfull / Underfull hbox warnings
    const boxMatch = /^(Overfull|Underfull)\s+\\[hv]box\s+.+at lines?\s+(\d+)/i.exec(line);
    if (boxMatch) {
      pushDiag('warning', mainFile, Number.parseInt(boxMatch[2], 10), line.trim(), line);
    }
  }

  return diagnostics;
}
