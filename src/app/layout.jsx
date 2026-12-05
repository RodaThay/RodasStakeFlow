import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { PwaRegistration } from "@/components/layout/PwaRegistration";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

export const metadata = {
  title: "RodasFlow · Gestão de banca",
  description: "Acompanhe suas apostas, seus resultados e sua banca.",
  manifest: "/manifest.json",
  appleWebApp: { capable: true, title: "RodasFlow", statusBarStyle: "default" },
  icons: { icon: { url: "/icon.svg", type: "image/svg+xml" }, apple: "/icons/icon-192.png" },
};

const themeScript = "try{document.documentElement.dataset.theme=localStorage.getItem('stakeflow-theme')||(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light')}catch{}";

export default function RootLayout({ children }) {
  return <html lang="pt-BR" suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
    <body className={jakarta.className + " antialiased tabular-nums"}><PwaRegistration />{children}</body>
  </html>;
}
