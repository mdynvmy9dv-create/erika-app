import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./user-surface.css";

export const metadata: Metadata = {
  title: "Erika",
  description: "Your private companion, chat and photo journal",
};

export const viewport:Viewport = {
  width:"device-width", initialScale:1, viewportFit:"cover",
  themeColor:"#151e25",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en" suppressHydrationWarning
      className="h-full antialiased"
    >
      <head><script dangerouslySetInnerHTML={{__html:"try{const theme=localStorage.getItem('erika-theme');if(theme==='light'||theme==='dark')document.documentElement.dataset.theme=theme}catch{}"}} /></head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
