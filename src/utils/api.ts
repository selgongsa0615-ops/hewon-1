export async function readApiJson<T>(res: Response): Promise<{ data: T | null; error: string | null }> {
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    return {
      data: null,
      error:
        res.status === 404
          ? 'API 경로를 찾을 수 없습니다 (HTTP 404). 최신 코드를 GitHub에 푸시해 Vercel을 재배포해 주세요.'
          : `서버 응답 형식 오류입니다 (HTTP ${res.status}).`,
    };
  }

  try {
    const data = (await res.json()) as T;
    return { data, error: null };
  } catch {
    return { data: null, error: `서버 응답을 해석하지 못했습니다 (HTTP ${res.status}).` };
  }
}
