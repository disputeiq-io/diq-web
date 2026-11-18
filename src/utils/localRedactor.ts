function passesLuhn(digits: string): boolean {
  if (digits.length < 13 || digits.length > 19) {
    return false;
  }
  let sum = 0;
  let alternate = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    const ch = digits.charAt(i);
    let digit = Number.parseInt(ch, 10);
    if (alternate) {
      digit *= 2;
      if (digit > 9) {
        digit -= 9;
      }
    }
    sum += digit;
    alternate = !alternate;
  }
  return sum % 10 === 0;
}

export interface LocalExtractionOutcome {
  readonly redactedText: string;
  readonly maskedPanCount: number;
  readonly piiRedactedCount: number;
  readonly extractedFields: Readonly<Record<string, string>>;
}

export function extractAndRedactLocally(rawText: string): LocalExtractionOutcome {
  let maskedPanCount = 0;
  let piiRedactedCount = 0;

  const panMasked = rawText.replace(/(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g, (candidate) => {
    const digits = candidate.replace(/\D/g, '');
    if (passesLuhn(digits)) {
      maskedPanCount += 1;
      return `****-****-****-${digits.slice(-4)}`;
    }
    return candidate;
  });

  const emailMasked = panMasked.replace(/\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/gi, () => {
    piiRedactedCount += 1;
    return '[REDACTED_EMAIL]';
  });

  const redactedText = emailMasked.replace(
    /(?<![\d*])(?:\+?1[-.\s])?(?:\(\d{3}\)[-.\s]?|\d{3}[-.\s])\d{3}[-.\s]\d{4}(?!\d)/g,
    () => {
      piiRedactedCount += 1;
      return '[REDACTED_PHONE]';
    },
  );

  const fields: Record<string, string> = {};
  const merchantMatch = /^(?:Merchant|Seller|Vendor)\s*:\s*([^\r\n]+)$/im.exec(redactedText);
  if (merchantMatch?.[1] !== undefined) {
    fields.merchant = merchantMatch[1].trim();
  }
  const amountMatch =
    /(?:Total|Amount)\s*:?\s*(?:\$|USD\s*|EUR\s*|GBP\s*)?([0-9]+(?:\.[0-9]{2})?)/i.exec(
      redactedText,
    );
  if (amountMatch?.[1] !== undefined) {
    fields.amount = amountMatch[1].trim();
  }
  const orderMatch = /(?:Order|Invoice|Receipt|Ref)\s*(?:#|ID|No)?\s*:?\s*([A-Z0-9-]{4,32})/i.exec(
    redactedText,
  );
  if (orderMatch?.[1] !== undefined) {
    fields.orderId = orderMatch[1].trim();
  }
  const trackingMatch = /(?:Tracking|AWB|Shipment)\s*(?:#|No|ID)?\s*:?\s*([A-Z0-9-]{6,36})/i.exec(
    redactedText,
  );
  if (trackingMatch?.[1] !== undefined) {
    fields.trackingNumber = trackingMatch[1].trim();
  }
  const panMatch = /(\*{4}-\*{4}-\*{4}-\d{4})/.exec(redactedText);
  if (panMatch?.[1] !== undefined) {
    fields.maskedPan = panMatch[1];
  }

  return {
    redactedText,
    maskedPanCount,
    piiRedactedCount,
    extractedFields: fields,
  };
}
