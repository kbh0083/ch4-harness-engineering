import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // dev 서버와 build가 같은 .next를 덮어쓰지 않도록 분리한다.
  // (Stop hook이 매 턴 `npm run build`를 실행해 dev 서버의 청크가 404가 되는 문제 방지)
  distDir: process.env.NODE_ENV === "development" ? ".next-dev" : ".next",
};

export default nextConfig;
