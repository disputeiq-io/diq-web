/**
 * Streams Server-Sent Events (SSE) over Fetch (supporting both GET and POST + Authorization headers)
 * and parses event names, ids, and multi-line data payloads incrementally.
 */
export async function consumeSseStream(
  url: string,
  init: RequestInit,
  onEvent: (eventName: string, data: string, id?: string) => void,
): Promise<void> {
  const response = await fetch(url, init);
  if (!response.ok || response.body === null) {
    throw new Error(`SSE stream failed with HTTP ${String(response.status)}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) {
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop() ?? '';
      for (const frame of frames) {
        dispatchFrame(frame, onEvent);
      }
    }
    if (buffer.trim().length > 0) {
      dispatchFrame(buffer, onEvent);
    }
  } finally {
    await reader.cancel().catch(() => {
      // Stream already closed.
    });
  }
}

function dispatchFrame(
  rawFrame: string,
  onEvent: (eventName: string, data: string, id?: string) => void,
): void {
  const lines = rawFrame.split(/\r?\n/);
  let eventName = 'message';
  let eventId: string | undefined;
  const dataLines: string[] = [];

  for (const line of lines) {
    if (line.startsWith(':') || line.length === 0) {
      continue;
    }
    if (line.startsWith('event:')) {
      eventName = line.slice(6).trim();
    } else if (line.startsWith('id:')) {
      eventId = line.slice(3).trim();
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trimStart());
    }
  }

  if (dataLines.length > 0) {
    onEvent(eventName, dataLines.join('\n'), eventId);
  }
}
