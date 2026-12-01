export type ParsedApsReport = {
  summary: string;
  failedInstruction: string | null;
  suggestedAction: string;
};

/**
 * Strips signed URL query parameters and bearer credentials from an APS execution report
 * before persisting or serving it for download.
 */
export function sanitizeApsReport(raw: string): string {
  return raw
    .replace(/(https?:\/\/[^\s"'<>?]+)\?[^\s"'<>]+/gi, '$1?[REDACTED]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]');
}

const COMMAND_LINE = /^\[[^\]]+\]\s*Command:\s*(.+)$/;
const CONSOLE_ERROR_LINE =
  /^\[[^\]]+\]\s*(;\s*error:.*|Unknown command.*|\*Invalid\*.*|Unable to .*|Error in .*)$/i;
const PHASE_ERROR_LINE = /^\[[^\]]+\]\s*Error:\s*(.+)$/;

function stripTimestamp(line: string): string {
  return line.replace(/^\[[^\]]+\]\s*/, '').trim();
}

/**
 * Extracts a human-readable summary, the failing AutoCAD/AutoLISP instruction when present,
 * and a suggested corrective action from an APS status and sanitized report text.
 */
export function parseApsReport(apsStatus: string, sanitizedReport: string | null): ParsedApsReport {
  const lines = sanitizedReport ? sanitizedReport.split(/\r?\n/) : [];
  let lastCommand: string | null = null;
  let commandFailure: string | null = null;
  let phaseError: string | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const cmdMatch = line.match(COMMAND_LINE);
    if (cmdMatch) {
      const cmd = cmdMatch[1]!.trim();
      if (cmd) lastCommand = cmd;
      continue;
    }
    if (!commandFailure) {
      const errMatch = line.match(CONSOLE_ERROR_LINE);
      if (errMatch) {
        const errText = errMatch[1]!.trim();
        commandFailure = lastCommand ? `${lastCommand} -> ${errText}` : errText;
      }
    }
    if (!phaseError) {
      const phaseMatch = line.match(PHASE_ERROR_LINE);
      if (phaseMatch && !/AutoCAD Core Console output contains error/i.test(phaseMatch[1]!)) {
        phaseError = stripTimestamp(line);
      }
    }
  }

  const failedInstruction = commandFailure ?? phaseError;
  const fullText = sanitizedReport ?? '';

  if (/bad argument type:\s*VLA-OBJECT nil|vlax-get-acad-object/i.test(fullText)) {
    return {
      summary:
        'AutoCAD Core Console failed because ActiveX/COM (vlax-get-acad-object / vla-*) is unavailable in headless execution.',
      failedInstruction,
      suggestedAction:
        'Use native AutoCAD Core Console commands (_.SAVEAS, _.DXFOUT) instead of ActiveX vla-* functions.',
    };
  }

  if (/Non-optional output \[([^\]]+)\] is missing/i.test(fullText)) {
    const missing = fullText.match(/Non-optional output \[([^\]]+)\] is missing/i)?.[1];
    return {
      summary: `Required output file (${missing ?? 'DWG/DXF'}) was not produced by the Core Console script.`,
      failedInstruction,
      suggestedAction:
        'Check the execution report for command errors and confirm SAVEAS/DXFOUT write to (getvar "DWGPREFIX").',
    };
  }

  if (/Unknown command/i.test(fullText)) {
    return {
      summary: 'AutoCAD Core Console rejected an unsupported or misspelled command.',
      failedInstruction,
      suggestedAction:
        'Review the failed instruction in the execution report and verify command syntax for accoreconsole.exe.',
    };
  }

  switch (apsStatus) {
    case 'failedInstructions':
      return {
        summary:
          'Autodesk Design Automation reported failedInstructions while running the Core Console script.',
        failedInstruction,
        suggestedAction:
          'Download the sanitized execution report to inspect the failing AutoCAD command before retrying.',
      };
    case 'failedDownload':
      return {
        summary: 'Autodesk Design Automation failed to download one or more input files from OSS.',
        failedInstruction,
        suggestedAction:
          'Verify input OSS objects and token permissions (data:read) before submitting a new WorkItem.',
      };
    case 'failedUpload':
      return {
        summary: 'Autodesk Design Automation failed to upload required output files to OSS.',
        failedInstruction,
        suggestedAction:
          'Verify output OSS signed/URN permissions (data:write, data:create) and output file names.',
      };
    case 'failedUploadOptional':
      return {
        summary: 'Core CAD generation completed, but an optional output (PDF) was not uploaded.',
        failedInstruction,
        suggestedAction:
          'Download the generated DWG and DXF outputs, or inspect the report if PDF output was expected.',
      };
    case 'success':
      return {
        summary: 'Autodesk Design Automation completed all instructions and uploaded outputs.',
        failedInstruction: null,
        suggestedAction: 'Download and inspect the generated CAD files.',
      };
    default:
      return {
        summary: `APS WorkItem status: ${apsStatus}`,
        failedInstruction,
        suggestedAction:
          'Download the sanitized execution report and inspect the Autodesk WorkItem status.',
      };
  }
}
