/** 공급사 호출 공통: 에러 메시지에 키·헤더를 담지 않는다. */

export class ProviderHttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ProviderHttpError";
  }
}

/** JSON 응답을 읽는다. 2xx가 아니면 상태 코드와 공급사 에러 코드만 담아 throw. */
export async function readJson(res: Response, providerLabel: string): Promise<unknown> {
  const text = await res.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new ProviderHttpError(res.status, `${providerLabel} 응답이 JSON이 아닙니다 (HTTP ${res.status}).`);
  }
  if (!res.ok) {
    const code =
      typeof body === "object" && body !== null && "error" in body
        ? String((body as { error?: { code?: unknown } }).error?.code ?? "")
        : "";
    throw new ProviderHttpError(res.status, `${providerLabel} 호출 실패 (HTTP ${res.status}${code ? `, ${code}` : ""}).`);
  }
  return body;
}
