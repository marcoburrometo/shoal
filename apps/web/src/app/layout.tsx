import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Acquari pubblici viventi",
  description: "Il tuo pesce, in un piccolo mondo vivo da condividere.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="it">
      <body>{children}</body>
    </html>
  );
}
