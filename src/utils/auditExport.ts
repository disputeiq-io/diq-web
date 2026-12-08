import type { DisputeCase } from '../types/dispute';

function escapeCsvCell(rawValue: string): string {
  if (
    rawValue.includes(',') ||
    rawValue.includes('"') ||
    rawValue.includes('\n') ||
    rawValue.includes('\r')
  ) {
    return `"${rawValue.replace(/"/g, '""')}"`;
  }
  return rawValue;
}

/**
 * Formats selected or filtered disputes as an RFC-4180 CSV audit export.
 */
export function buildAuditCsv(disputes: readonly DisputeCase[]): string {
  const header =
    'id,externalReference,tenantId,cardNetwork,reasonCode,amountCents,currency,merchantName,state,responseDeadline,createdAt,cardholderClaim';
  const rows = disputes.map((item) =>
    [
      item.id,
      item.externalReference,
      item.tenantId,
      item.cardNetwork,
      item.reasonCode,
      String(item.amountCents),
      item.currency,
      item.merchantName,
      item.state,
      item.responseDeadline,
      item.createdAt,
      item.cardholderClaim,
    ]
      .map(escapeCsvCell)
      .join(','),
  );
  return [header, ...rows].join('\n');
}

/**
 * Formats selected or filtered disputes as a structured JSON audit export.
 */
export function buildAuditJson(
  disputes: readonly DisputeCase[],
  tenantId: string,
  tenantName: string,
  exportedAt: string = new Date().toISOString(),
): string {
  return JSON.stringify(
    {
      exportedAt,
      tenantId,
      tenantName,
      count: disputes.length,
      cases: disputes,
    },
    null,
    2,
  );
}

/**
 * Triggers a browser file download from string or binary data safely.
 */
export function triggerBrowserDownload(
  fileName: string,
  content: string | Uint8Array,
  mimeType: string,
): void {
  if (typeof URL.createObjectURL !== 'function') {
    return;
  }
  const normalizedBytes =
    typeof content === 'string' ? new TextEncoder().encode(content) : new Uint8Array(content);
  const blob = new Blob([normalizedBytes], { type: mimeType });
  const objectUrl = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = fileName;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  } finally {
    if (typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(objectUrl);
    }
  }
}
