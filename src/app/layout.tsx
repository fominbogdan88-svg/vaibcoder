import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Старый Бог — Telegram фан-бот",
  description: "Вставь два ключа, и бот заработает.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru">
      <body className="min-h-screen bg-[#111219] text-slate-100 antialiased">{children}</body>
    </html>
  );
}
