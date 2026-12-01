import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Discover & Sentiment Lab — CineMatch AI',
  description: 'Explore 6,010+ movies by genre and test ML sentiment analysis',
};

export default function DiscoverLayout({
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
              <span className="brand-badge">Microfrontend: discover</span>
            </a>
            <nav className="nav-links">
              <a href="/" className="nav-link">
                Recommend
              </a>
              <a href="/discover" className="nav-link active">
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
