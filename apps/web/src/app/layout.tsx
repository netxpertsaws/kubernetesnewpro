import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "KTT — Kubernetes TroubleShoot Tutor",
  description: "Production-safe Kubernetes troubleshooting assistant"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
