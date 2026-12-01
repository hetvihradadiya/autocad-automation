import { describe, expect, it } from 'vitest';
import { parseApsReport, sanitizeApsReport } from './report.js';

describe('APS report sanitization and parsing', () => {
  it('strips signed S3 query strings and bearer tokens', () => {
    const raw = [
      'Authorization: Bearer secret-jwt-token',
      '"reportUrl": "https://dasprod-store.s3.us-east-1.amazonaws.com/workItem/abc/report?X-Amz-Security-Token=SECRET&X-Amz-Signature=SIG"',
    ].join('\n');
    const clean = sanitizeApsReport(raw);
    expect(clean).not.toContain('secret-jwt-token');
    expect(clean).not.toContain('X-Amz-Security-Token');
    expect(clean).not.toContain('SIG');
    expect(clean).toContain(
      'https://dasprod-store.s3.us-east-1.amazonaws.com/workItem/abc/report?[REDACTED]',
    );
    expect(clean).toContain('Bearer [REDACTED]');
  });

  it('identifies the failing Core Console ActiveX instruction', () => {
    const report = [
      '[12/01/2026 12:50:57] Command: (load "design.lsp")',
      '[12/01/2026 12:50:57] AI_CAD_ENTITIES=132',
      '[12/01/2026 12:50:57] Command: (setq aiCadDoc (vla-get-ActiveDocument (vlax-get-acad-object)))',
      '[12/01/2026 12:50:57] ; error: bad argument type: VLA-OBJECT nil',
      '[12/01/2026 12:50:58] Error: Non-optional output [design.dwg] is missing.',
    ].join('\n');
    const parsed = parseApsReport('failedInstructions', report);
    expect(parsed.failedInstruction).toBe(
      '(setq aiCadDoc (vla-get-ActiveDocument (vlax-get-acad-object))) -> ; error: bad argument type: VLA-OBJECT nil',
    );
    expect(parsed.summary).toContain('ActiveX/COM');
    expect(parsed.suggestedAction).toContain('_.SAVEAS');
  });
});
