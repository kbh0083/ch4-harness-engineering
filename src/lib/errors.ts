import type { ApiErrorBody, ErrorCode } from "@/types";

const STATUS: Record<ErrorCode, number> = {
  BAD_REQUEST: 400,
  CHANNEL_NOT_FOUND: 404,
  QUOTA_EXCEEDED: 429,
  MISSING_KEY: 500,
  UPSTREAM_ERROR: 502,
};

const UNKNOWN_MESSAGE = "외부 서비스 호출 중 오류가 발생했습니다. 잠시 후 다시 시도하세요.";

export class AppError extends Error {
  constructor(
    public code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function toErrorResponse(err: unknown): { status: number; body: ApiErrorBody } {
  if (err instanceof AppError) {
    return { status: STATUS[err.code], body: { error: { code: err.code, message: err.message } } };
  }
  return { status: 502, body: { error: { code: "UPSTREAM_ERROR", message: UNKNOWN_MESSAGE } } };
}
