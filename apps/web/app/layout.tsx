import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'CineMatch AI — Movie Recommendation System',
  description: 'ML-powered movie recommendations & review sentiment analysis on Vercel Microfrontends',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <header className="nav">
          <div className="nav-inner">
            <a href="/" className="brand">
              <span>CineMatch AI</span>
              <span className="brand-badge">Microfrontend: web</span>
            </a>
            <nav className="nav-links">
              <a href="/" className="nav-link active">
                Recommend
              </a>
              <a href="/discover" className="nav-link">
                Discover &amp; Sentiment Lab
              </a>
            </nav>
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
