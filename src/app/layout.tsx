import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ProgressProvider } from "@/components/progress-provider";
import { ServiceWorker } from "@/components/service-worker";
import { Sidebar } from "@/components/sidebar";
import { TopNav } from "@/components/top-nav";
import { getModuleSummaries, getQuestionIds } from "@/lib/data";
import { COLOR_SCHEME_KEY } from "@/lib/theme";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "CineBook Prep: Java 25 & Spring Boot 4.2", template: "%s · CineBook Prep" },
  description:
    "Learn Java 25 and Spring Boot 4.2 by building a movie ticket booking system, then prepare for backend SDE interviews with quizzes, model answers and timed mock interviews.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2f1ed" },
    { media: "(prefers-color-scheme: dark)", color: "#1a1d22" },
  ],
};

// Applies a saved light/dark override before first paint (no flash of the wrong theme).
// Kept tiny on purpose; the toggle itself lives in <ThemeToggle>.
const SCHEME_SCRIPT = `try{var s=localStorage.getItem("${COLOR_SCHEME_KEY}");if(s==="light"||s==="dark")document.querySelector('meta[name="color-scheme"]').content=s}catch(e){}`;

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Both reads are 'use cache' scopes, so the shell is prerendered and served from the edge.
  const [modules, { quizIds, interviewIds }] = await Promise.all([getModuleSummaries(), getQuestionIds()]);

  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <head>
        {/* The inline script may rewrite content before hydration, hence suppressHydrationWarning. */}
        <meta name="color-scheme" content="light dark" suppressHydrationWarning />
        <script dangerouslySetInnerHTML={{ __html: SCHEME_SCRIPT }} />
      </head>
      <body className="min-h-full font-sans">
        <ProgressProvider modules={modules} quizIds={quizIds} interviewIds={interviewIds}>
          <TopNav />
          <div className="flex">
            <Sidebar />
            <main id="main" className="min-w-0 flex-1">
              {children}
            </main>
          </div>
        </ProgressProvider>
        <ServiceWorker />
      </body>
    </html>
  );
}
