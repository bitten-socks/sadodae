import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { CartProvider } from "./_components/cart";
import { TabBar } from "./_components/TabBar";
import "./globals.css";

export const metadata: Metadata = {
  title: "사도돼 (가제)",
  description: "일본 여행에서 지금 사기 좋은 술을 스크롤만으로 찾는 서비스",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <CartProvider>
          {/* 로고 자리. 이름이 정해지면(§8-⑦) 이 글자를 로고로 바꾼다 */}
          <div className="mx-auto flex h-12 w-full max-w-md items-center border-b border-line px-4">
            <Link href="/" className="text-xl font-black tracking-tight">
              사도돼<span className="text-warm">?</span>
            </Link>
          </div>
          {children}
          <TabBar />
        </CartProvider>
      </body>
    </html>
  );
}
