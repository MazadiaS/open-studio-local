import { ClerkProvider } from "@clerk/nextjs";
import { shadcn } from "@clerk/ui/themes";
import type { Metadata } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "OpenStudio",
    template: "%s · OpenStudio",
  },
  description: "AI video, image and audio generation.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${spaceGrotesk.variable} dark h-full antialiased`}
    >
      <body className="flex h-full flex-col">
        <ClerkProvider
          appearance={{ theme: shadcn }}
          taskUrls={{
            "choose-organization": "/session-tasks/choose-organization",
          }}
        >
          {children}
        </ClerkProvider>
      </body>
    </html>
  );
}
