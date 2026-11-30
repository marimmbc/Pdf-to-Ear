export class HtmlResponseError extends Error {
  status: number;

  constructor(status: number) {
    super(
      `Server returned an unexpected HTML response (HTTP ${status}). Please retry in a moment.`
    );
    this.name = 'HtmlResponseError';
    this.status = status;
  }
}

export async function parseApiJson<T>(res: Response): Promise<T> {
  const rawText = await res.text();
  if (!rawText) {
    if (!res.ok) {
      throw new Error(`Request failed (${res.status} ${res.statusText})`);
    }
    return {} as T;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    if (rawText.trimStart().startsWith('<')) {
      throw new HtmlResponseError(res.status);
    }
    throw new Error(`Invalid response from server (HTTP ${res.status}).`);
  }

  if (!res.ok) {
    const errMsg =
      typeof parsed === 'object' &&
      parsed !== null &&
      'error' in parsed &&
      typeof (parsed as { error?: unknown }).error === 'string'
        ? (parsed as { error: string }).error
        : `Request failed (${res.status})`;
    throw new Error(errMsg);
  }

  return parsed as T;
}
