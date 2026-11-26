import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ТОиР — управление техническим обслуживанием и ремонтом",
  description:
    "Универсальная система поддержки задач управления техническим обслуживанием и ремонтом (ТОиР)",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ru">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
