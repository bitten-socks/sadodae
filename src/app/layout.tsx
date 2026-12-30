import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { CartProvider } from "./_components/cart";
import { Intro, Logo } from "./_components/Logo";
import { TabBar } from "./_components/TabBar";
import "./globals.css";

export const metadata: Metadata = {
  title: "사도돼 (가제)",
  description: "일본 여행에서 지금 사기 좋은 술을 스크롤만으로 찾는 서비스",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f4b04a", // 휴대폰 브라우저의 위쪽 띠도 로고 띠와 같은 색(globals.css의 --amber)
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // data-intro는 첫 화면 스크립트가 React보다 먼저 붙인다
    <html lang="ko" className="h-full antialiased" suppressHydrationWarning>
      <body className="min-h-full flex flex-col">
        <Intro />
        <CartProvider>
          <div className="bg-amber text-on-amber">
            <div className="mx-auto flex h-12 w-full max-w-md items-center px-4">
              <Link href="/" aria-label="사도돼 첫 화면으로">
                <Logo />
              </Link>
            </div>
          </div>
          {children}
          <TabBar />
        </CartProvider>
      </body>
    </html>
  );
}
