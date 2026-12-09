import type {
  AgentCitation,
  AgentTriageResult,
  AnalystFeedbackRecord,
  DisputeCase,
  EvidenceDocument,
} from '../types/dispute';
import { extractAndRedactLocally } from './localRedactor';

export interface RepresentmentPacketInput {
  readonly dispute: DisputeCase;
  readonly recommendation: AgentTriageResult;
  readonly draftText: string;
  readonly evidenceDocs: readonly EvidenceDocument[];
  readonly analystFeedback?: AnalystFeedbackRecord | undefined;
  readonly generatedAt?: string;
}

export interface NetworkRepresentmentPacket {
  readonly schemaVersion: 'cardnet-packet-1.0';
  readonly generatedAt: string;
  readonly case: {
    readonly id: string;
    readonly tenantId: string;
    readonly externalReference: string;
    readonly cardNetwork: string;
    readonly reasonCode: string;
    readonly amountCents: number;
    readonly currency: string;
    readonly merchantName: string;
    readonly state: string;
    readonly responseDeadline: string;
    readonly scrubbedCardholderClaim: string;
  };
  readonly recommendation: {
    readonly recommendationId: string;
    readonly decision: string;
    readonly confidenceScore: number;
    readonly groundednessScore: number;
    readonly citationPrecision: number;
    readonly promptVersion: string;
  };
  readonly representmentNarrative: string;
  readonly citations: readonly AgentCitation[];
  readonly evidenceArtifacts: readonly {
    readonly id: string;
    readonly documentType: string;
    readonly fileName: string;
    readonly maskedPanCount: number;
    readonly piiRedactedCount: number;
    readonly redactedExcerpt: string;
  }[];
  readonly analystAudit: {
    readonly action: string;
    readonly targetState: string;
    readonly wasEdited: boolean;
    readonly charDelta: number;
    readonly reviewerId: string;
    readonly submittedAt: string;
  } | null;
}

function scrubText(raw: string): string {
  return extractAndRedactLocally(raw).redactedText;
}

function normalizeAsciiForPdf(raw: string): string {
  const scrubbed = scrubText(raw);
  const replaced = scrubbed
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u00B7/g, '|')
    .replace(/\u2192/g, '->');
  let out = '';
  for (let i = 0; i < replaced.length; i += 1) {
    const code = replaced.charCodeAt(i);
    if (code >= 0x20 && code <= 0x7e) {
      out += replaced.charAt(i);
    } else if (code === 0x0a || code === 0x0d || code === 0x09) {
      out += ' ';
    } else {
      out += '?';
    }
  }
  return out;
}

function escapePdfLiteral(asciiText: string): string {
  return asciiText.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

interface PdfLine {
  readonly text: string;
  readonly bold: boolean;
}

function wrapLine(text: string, maxChars: number, bold = false): readonly PdfLine[] {
  const normalized = normalizeAsciiForPdf(text);
  if (normalized.length === 0) {
    return [{ text: '', bold }];
  }
  const words = normalized.split(/\s+/).filter((w) => w.length > 0);
  if (words.length === 0) {
    return [{ text: '', bold }];
  }
  const lines: PdfLine[] = [];
  let current = '';
  for (const word of words) {
    if (current.length === 0) {
      if (word.length <= maxChars) {
        current = word;
      } else {
        for (let idx = 0; idx < word.length; idx += maxChars) {
          lines.push({ text: word.slice(idx, idx + maxChars), bold });
        }
      }
    } else if (current.length + 1 + word.length <= maxChars) {
      current = `${current} ${word}`;
    } else {
      lines.push({ text: current, bold });
      if (word.length <= maxChars) {
        current = word;
      } else {
        for (let idx = 0; idx < word.length; idx += maxChars) {
          lines.push({ text: word.slice(idx, idx + maxChars), bold });
        }
        current = '';
      }
    }
  }
  if (current.length > 0) {
    lines.push({ text: current, bold });
  }
  return lines;
}

function buildPdfLines(packet: NetworkRepresentmentPacket): readonly PdfLine[] {
  const lines: PdfLine[] = [];
  const amountFormatted = `${(packet.case.amountCents / 100).toFixed(2)} ${packet.case.currency}`;

  lines.push({ text: 'DisputeIQ Representment Packet (Redacted)', bold: true });
  lines.push({
    text: `Schema: ${packet.schemaVersion} | Generated: ${packet.generatedAt}`,
    bold: false,
  });
  lines.push({ text: '', bold: false });

  lines.push({ text: '1. Case Summary', bold: true });
  lines.push(
    ...wrapLine(`Reference: ${packet.case.externalReference} | Case ID: ${packet.case.id}`, 86),
  );
  lines.push(
    ...wrapLine(
      `Merchant: ${packet.case.merchantName} | Amount: ${amountFormatted} | Network: ${packet.case.cardNetwork}`,
      86,
    ),
  );
  lines.push(
    ...wrapLine(
      `Reason Code: ${packet.case.reasonCode} | State: ${packet.case.state} | Deadline: ${packet.case.responseDeadline}`,
      86,
    ),
  );
  lines.push(...wrapLine(`Cardholder Claim: ${packet.case.scrubbedCardholderClaim}`, 86));
  lines.push({ text: '', bold: false });

  lines.push({ text: '2. AI Triage & Representment Narrative', bold: true });
  lines.push(
    ...wrapLine(
      `Decision: ${packet.recommendation.decision} | Confidence: ${(packet.recommendation.confidenceScore * 100).toFixed(0)}% | Groundedness: ${(packet.recommendation.groundednessScore * 100).toFixed(0)}%`,
      86,
    ),
  );
  for (const para of packet.representmentNarrative.split(/\r?\n/)) {
    lines.push(...wrapLine(para, 86));
  }
  lines.push({ text: '', bold: false });

  lines.push({ text: `3. Policy Citations (${String(packet.citations.length)})`, bold: true });
  if (packet.citations.length === 0) {
    lines.push({ text: 'No policy citations attached.', bold: false });
  } else {
    for (const cit of packet.citations) {
      lines.push(...wrapLine(`- [${cit.ruleCode}] ${cit.title}: ${cit.snippet}`, 86));
    }
  }
  lines.push({ text: '', bold: false });

  lines.push({
    text: `4. Redacted Evidence Artifacts (${String(packet.evidenceArtifacts.length)})`,
    bold: true,
  });
  if (packet.evidenceArtifacts.length === 0) {
    lines.push({ text: 'No evidence documents attached.', bold: false });
  } else {
    for (const doc of packet.evidenceArtifacts) {
      lines.push(
        ...wrapLine(
          `- ${doc.fileName} (${doc.documentType}, Masked PANs: ${String(doc.maskedPanCount)}, PII: ${String(doc.piiRedactedCount)})`,
          86,
        ),
      );
      lines.push(...wrapLine(`  Excerpt: ${doc.redactedExcerpt}`, 86));
    }
  }

  if (packet.analystAudit !== null) {
    lines.push({ text: '', bold: false });
    lines.push({ text: '5. Analyst Review Audit', bold: true });
    lines.push(
      ...wrapLine(
        `Action: ${packet.analystAudit.action} -> ${packet.analystAudit.targetState} | Edited: ${packet.analystAudit.wasEdited ? 'Yes' : 'No'} (${String(packet.analystAudit.charDelta)} chars) | Reviewer: ${packet.analystAudit.reviewerId}`,
        86,
      ),
    );
  }

  return lines;
}

function buildPageStream(
  pageLines: readonly PdfLine[],
  pageIndex: number,
  pageCount: number,
): string {
  const cmds: string[] = ['BT'];
  let y = 748;
  for (const line of pageLines) {
    const fontName = line.bold ? '/F2' : '/F1';
    const fontSize = line.bold ? 11 : 9.5;
    cmds.push(`${fontName} ${String(fontSize)} Tf`);
    cmds.push(`1 0 0 1 48 ${String(y)} Tm`);
    cmds.push(`(${escapePdfLiteral(line.text)}) Tj`);
    y -= 13.5;
  }
  cmds.push('/F1 8 Tf');
  cmds.push('1 0 0 1 48 28 Tm');
  cmds.push(
    `(Page ${String(pageIndex + 1)} of ${String(pageCount)} - Zero Raw PAN Redacted Export) Tj`,
  );
  cmds.push('ET');
  return cmds.join('\n');
}

function asciiToBytes(text: string): Uint8Array {
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) {
    bytes[i] = text.charCodeAt(i) & 0xff;
  }
  return bytes;
}

/**
 * Builds a vendor-neutral CardNet (`cardnet-packet-1.0`) JSON representment packet with all PAN/PII scrubbed.
 */
export function buildNetworkRepresentmentJson(
  input: RepresentmentPacketInput,
): NetworkRepresentmentPacket {
  const generatedAt = input.generatedAt ?? new Date().toISOString();
  const effectiveDraft =
    input.draftText.trim().length > 0 ? input.draftText : input.recommendation.representmentDraft;

  return {
    schemaVersion: 'cardnet-packet-1.0',
    generatedAt,
    case: {
      id: input.dispute.id,
      tenantId: input.dispute.tenantId,
      externalReference: input.dispute.externalReference,
      cardNetwork: input.dispute.cardNetwork,
      reasonCode: input.dispute.reasonCode,
      amountCents: input.dispute.amountCents,
      currency: input.dispute.currency,
      merchantName: scrubText(input.dispute.merchantName),
      state: input.dispute.state,
      responseDeadline: input.dispute.responseDeadline,
      scrubbedCardholderClaim: scrubText(input.dispute.cardholderClaim),
    },
    recommendation: {
      recommendationId: input.recommendation.recommendationId,
      decision: input.recommendation.decision,
      confidenceScore: input.recommendation.confidenceScore,
      groundednessScore: input.recommendation.groundednessScore,
      citationPrecision: input.recommendation.citationPrecision,
      promptVersion: input.recommendation.promptVersion,
    },
    representmentNarrative: scrubText(effectiveDraft),
    citations: input.recommendation.citations.map((cit) => ({
      ruleCode: cit.ruleCode,
      title: scrubText(cit.title),
      snippet: scrubText(cit.snippet),
    })),
    evidenceArtifacts: input.evidenceDocs.map((doc) => ({
      id: doc.id,
      documentType: doc.documentType,
      fileName: doc.fileName,
      maskedPanCount: doc.maskedPanCount,
      piiRedactedCount: doc.piiRedactedCount,
      redactedExcerpt: scrubText(doc.redactedText),
    })),
    analystAudit: input.analystFeedback
      ? {
          action: input.analystFeedback.action,
          targetState: input.analystFeedback.targetState,
          wasEdited: input.analystFeedback.wasEdited,
          charDelta: input.analystFeedback.charDelta,
          reviewerId: scrubText(input.analystFeedback.reviewerId ?? 'analyst'),
          submittedAt: input.analystFeedback.submittedAt,
        }
      : null,
  };
}

/**
 * Generates a self-contained, zero-dependency valid PDF 1.4 representment packet (`Uint8Array`)
 * with exact xref byte offsets and redacted evidence/citations.
 */
export function buildRepresentmentPdfBytes(input: RepresentmentPacketInput): Uint8Array {
  const packet = buildNetworkRepresentmentJson(input);
  const allLines = buildPdfLines(packet);
  const linesPerPage = 50;
  const pages: (readonly PdfLine[])[] = [];
  for (let i = 0; i < allLines.length; i += linesPerPage) {
    pages.push(allLines.slice(i, i + linesPerPage));
  }
  if (pages.length === 0) {
    pages.push([{ text: 'DisputeIQ Representment Packet', bold: true }]);
  }

  const pageObjectIds: number[] = [];
  const objectBodies = new Map<number, string>();

  // 3: Helvetica regular, 4: Helvetica-Bold
  objectBodies.set(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  objectBodies.set(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');

  for (let p = 0; p < pages.length; p += 1) {
    const pageObjId = 5 + p * 2;
    const contentObjId = pageObjId + 1;
    pageObjectIds.push(pageObjId);

    const pageLines = pages[p] ?? [];
    const stream = buildPageStream(pageLines, p, pages.length);
    objectBodies.set(
      pageObjId,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${String(contentObjId)} 0 R >>`,
    );
    objectBodies.set(
      contentObjId,
      `<< /Length ${String(stream.length)} >>\nstream\n${stream}\nendstream`,
    );
  }

  const kidsList = pageObjectIds.map((id) => `${String(id)} 0 R`).join(' ');
  objectBodies.set(1, '<< /Type /Catalog /Pages 2 0 R >>');
  objectBodies.set(2, `<< /Type /Pages /Kids [ ${kidsList} ] /Count ${String(pages.length)} >>`);

  const totalObjects = 4 + pages.length * 2;
  const parts: string[] = ['%PDF-1.4\n'];
  let byteOffset = parts[0]?.length ?? 0;
  const offsets: number[] = [0];

  for (let objId = 1; objId <= totalObjects; objId += 1) {
    offsets[objId] = byteOffset;
    const body = objectBodies.get(objId) ?? '';
    const block = `${String(objId)} 0 obj\n${body}\nendobj\n`;
    parts.push(block);
    byteOffset += block.length;
  }

  const xrefOffset = byteOffset;
  const xrefLines: string[] = [`xref\n0 ${String(totalObjects + 1)}\n`, '0000000000 65535 f \n'];
  for (let objId = 1; objId <= totalObjects; objId += 1) {
    const off = offsets[objId] ?? 0;
    xrefLines.push(`${String(off).padStart(10, '0')} 00000 n \n`);
  }
  const trailer = `trailer\n<< /Size ${String(totalObjects + 1)} /Root 1 0 R >>\nstartxref\n${String(xrefOffset)}\n%%EOF\n`;

  parts.push(...xrefLines, trailer);
  return asciiToBytes(parts.join(''));
}
