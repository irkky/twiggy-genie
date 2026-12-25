import "@fontsource-variable/dm-sans/index.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "@fontsource/noto-sans-devanagari/devanagari-400.css";
import "@/frontend/styles/globals.css";
export const metadata = {
  title: "Twiggy Genie · Your food assistant",
  description:
    "Discover a favourite nearby, build your cart and follow your simulated delivery.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{document.documentElement.dataset.theme=localStorage.getItem("twig-theme")==="dark"?"dark":"light"}catch{}`,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
