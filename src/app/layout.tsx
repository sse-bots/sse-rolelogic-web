import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ThemeProvider } from "@/components/ThemeProvider";
import { TopNavbar } from "@/components/TopNavbar";

export const metadata: Metadata = {
  title: "SSE RoleLogic — Cosmic Discord Role Automation",
  description:
    "Manage Discord Conditional RoleLogic (AND/OR), Autoroles, and persistent Reaction Role panels with a live Role Orbit hierarchy visualizer.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#060a18",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        {/* Apply the saved theme before first paint so light-mode users don't see a dark flash. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              'try{if(localStorage.getItem("sse_rolelogic_theme")==="light"){var c=document.documentElement.classList;c.remove("dark");c.add("light")}}catch(e){}',
          }}
        />
      </head>
      <body className="antialiased">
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
