import { Outfit } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";
import Navbar from "@/components/Navbar";

const font = Outfit({ subsets: ["latin"] });

export const metadata = {
  title: "PunchCut AI — Image to Punchy Video",
  description:
    "Turn one image into a storyboard of hard-cutting AI video shots. Veo 3.1, Seedance 2.0 and Wan 2.7 image-to-video in one studio.",
};

export default function RootLayout({ children }) {
  const theme = process.env.NEXT_PUBLIC_THEME || "violet";

  return (
    <html
      lang="en"
      className="h-full w-full transition-colors duration-500"
      data-theme={theme}
      style={{ colorScheme: "dark" }}
    >
      <body className={`${font.className} min-h-full w-full flex flex-col antialiased transition-colors duration-500`}>
        <Providers>
          <Navbar />
          <div className="flex-1 flex flex-col">{children}</div>
        </Providers>
      </body>
    </html>
  );
}
