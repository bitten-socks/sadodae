import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    // 제품 이미지는 1단계 수집 때 신라면세점 상품 이미지 주소로 채운다(출처 표시). Vercel이 최적화·캐시해 신라 서버 요청을 줄인다
    remotePatterns: [{ protocol: "https", hostname: "*.shilladfs.com", pathname: "/files/**" }],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
