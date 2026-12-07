import { BrowserSupport } from "@/components/browser-support";
import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "./globals.css";
import "./design.css";
export const metadata: Metadata = {
  title: "TripSplit · Group travel planner",
  description: "Plan each leg and settle shared travel expenses.",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <BrowserSupport />
        {children}
      </body>
    </html>
  );
}
