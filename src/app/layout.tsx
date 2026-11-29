import type { Metadata } from "next";
import "./globals.css";
import { ThemeProvider } from "@/components/ThemeProvider";
import { TopNavbar } from "@/components/TopNavbar";

export const metadata: Metadata = {
  title: "SSE RoleLogic — Cosmic Discord Role Automation",
  description:
    "Manage Discord Conditional RoleLogic (AND/OR), Autoroles, and persistent Reaction Role panels with a live Role Orbit hierarchy visualizer.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body className="min-h-screen antialiased">
        <ThemeProvider>
          <TopNavbar />
          <div className="mx-auto w-full max-w-7xl px-4 pb-16 pt-6 sm:px-6 lg:px-8">
            {children}
          </div>
        </ThemeProvider>
      </body>
    </html>
  );
}
