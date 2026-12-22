import type { Metadata, Viewport } from "next";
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
          {children}
          <TabBar />
        </CartProvider>
      </body>
    </html>
  );
}
