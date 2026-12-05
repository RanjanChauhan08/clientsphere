import "./globals.css";
import { Providers } from "./providers";
import Nav from "@/components/Nav";

export const metadata = { title: "ClientSphere CRM" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>
          <Nav />
          <main className="max-w-6xl mx-auto px-4 py-6">{children}</main>
        </Providers>
      </body>
    </html>
  );
}
