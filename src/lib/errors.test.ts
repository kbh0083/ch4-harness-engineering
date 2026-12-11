import { describe, expect, it } from "vitest";
import type { ErrorCode } from "@/types";
import { AppError, toErrorResponse } from "./errors";

describe("AppError", () => {
  it("code와 message를 가진 Error다", () => {
    const err = new AppError("BAD_REQUEST", "채널을 입력하세요.");
    expect(err).toBeInstanceOf(Error);
    expect(err.code).toBe("BAD_REQUEST");
    expect(err.message).toBe("채널을 입력하세요.");
  });
});

describe("toErrorResponse", () => {
  const cases: [ErrorCode, number][] = [
    ["BAD_REQUEST", 400],
    ["CHANNEL_NOT_FOUND", 404],
    ["QUOTA_EXCEEDED", 429],
    ["MISSING_KEY", 500],
    ["UPSTREAM_ERROR", 502],
  ];

  it.each(cases)("%s → %i", (code, status) => {
    const res = toErrorResponse(new AppError(code, "안내 메시지"));
    expect(res).toEqual({ status, body: { error: { code, message: "안내 메시지" } } });
  });

  it("AppError가 아니면 502 UPSTREAM_ERROR, 원래 메시지·스택을 노출하지 않는다", () => {
    const res = toErrorResponse(new Error("secret-key-abc123 leaked"));
    expect(res.status).toBe(502);
    expect(res.body).toEqual({
      error: {
        code: "UPSTREAM_ERROR",
        message: "외부 서비스 호출 중 오류가 발생했습니다. 잠시 후 다시 시도하세요.",
      },
    });
    expect(JSON.stringify(res.body)).not.toContain("secret-key-abc123");
  });

  it("Error가 아닌 값도 502로 처리한다", () => {
    expect(toErrorResponse("boom").status).toBe(502);
    expect(toErrorResponse(undefined).body.error.code).toBe("UPSTREAM_ERROR");
  });
});
