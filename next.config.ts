import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // 첫 버전의 가격 확인 주소
  redirects: async () => [{ source: "/check", destination: "/", permanent: false }],
  images: {
    // 제품 이미지는 1단계 수집 때 신라면세점 상품 이미지 주소로 채운다(출처 표시). Vercel이 최적화·캐시해 신라 서버 요청을 줄인다
    // 목록이 약 1,000종이라 크기 종류를 줄이고 한 달 캐시한다 (Vercel 이미지 변환 한도·신라 서버 요청 절약)
    imageSizes: [128, 192, 320],
    minimumCacheTTL: 60 * 60 * 24 * 31,
    remotePatterns: [
      { protocol: "https", hostname: "*.shilladfs.com", pathname: "/files/**" },
      // 공개 라이선스 사진 (data/product-images.json)
      { protocol: "https", hostname: "thumb.wikimedia.org", pathname: "/wikipedia/commons/**" },
      { protocol: "https", hostname: "images.openfoodfacts.org", pathname: "/images/products/**" },
    ],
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
