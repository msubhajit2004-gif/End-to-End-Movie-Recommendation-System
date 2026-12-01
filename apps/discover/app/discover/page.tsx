'use client';

import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Filter,
  MessageSquare,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';

interface CatalogMovie {
  title: string;
  raw_title: string;
  director: string;
  cast: string[];
  genres: string[];
}

const SAMPLE_REVIEWS = [
  'An unforgettable cinematic masterpiece with breathtaking visuals and emotional depth.',
  'Terrible pacing, flat characters, and a predictable plot. Total waste of two hours.',
];

const PER_PAGE = 24;

export default function DiscoverPage() {
  const [movies, setMovies] = useState<CatalogMovie[]>([]);
  const [genres, setGenres] = useState<string[]>([]);
  const [selectedGenre, setSelectedGenre] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [hasPrev, setHasPrev] = useState(false);
  const [hasNext, setHasNext] = useState(false);
  const [totalMovies, setTotalMovies] = useState(0);
  const [matched, setMatched] = useState(0);

  const [reviewText, setReviewText] = useState(SAMPLE_REVIEWS[0]);
  const [sentimentResult, setSentimentResult] = useState<{
    sentiment: string;
    confidence: number;
  } | null>(null);
  const [scoring, setScoring] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({
      page: String(page),
      per_page: String(PER_PAGE),
    });
    if (search.trim()) params.set('q', search.trim());
    if (selectedGenre) params.set('genre', selectedGenre);

    fetch(`/api/ml/movies?${params.toString()}`, { signal: controller.signal })
      .then((res) => res.json())
      .then((data) => {
        setMovies(data.items || []);
        setGenres(data.genres || []);
        setTotalMovies(data.total_movies || 0);
        setMatched(data.matched || 0);
        setTotalPages(data.total_pages || 1);
        setHasPrev(Boolean(data.has_prev));
        setHasNext(Boolean(data.has_next));
      })
      .catch(() => {});

    return () => controller.abort();
  }, [search, selectedGenre, page]);

  async function analyzeReview() {
    if (!reviewText.trim()) return;
    setScoring(true);
    try {
      const res = await fetch('/api/ml/sentiment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: reviewText }),
      });
      const data = await res.json();
      if (res.ok) {
        setSentimentResult({
          sentiment: data.sentiment,
          confidence: data.confidence,
        });
      }
    } finally {
      setScoring(false);
    }
  }

  function renderPagination() {
    if (totalPages <= 1) return null;
    return (
      <div className="pagination">
        <button
          type="button"
          className="page-btn"
          disabled={!hasPrev}
          onClick={() => {
            setPage((p) => Math.max(1, p - 1));
            window.scrollTo({ top: 380, behavior: 'smooth' });
          }}
        >
          <ChevronLeft size={16} /> Previous Page
        </button>
        <span className="page-info">
          Page <strong>{page}</strong> of <strong>{totalPages.toLocaleString()}</strong> (
          {matched.toLocaleString()} movies)
        </span>
        <button
          type="button"
          className="page-btn"
          disabled={!hasNext}
          onClick={() => {
            setPage((p) => p + 1);
            window.scrollTo({ top: 380, behavior: 'smooth' });
          }}
        >
          Next Page <ChevronRight size={16} />
        </button>
      </div>
    );
  }

  return (
    <main className="container">
      <div style={{ marginBottom: 28 }}>
        <h1 style={{ fontSize: '2.1rem', fontWeight: 800, marginBottom: 8 }}>
          Discover &amp; Sentiment Lab
        </h1>
        <p style={{ color: '#9ca3af' }}>
          Browse all <strong>{totalMovies.toLocaleString()}</strong> films across all genres or test the{' '}
          <code>MultinomialNB</code> sentiment classifier live.
        </p>
      </div>

      <section className="panel">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
            marginBottom: 14,
          }}
        >
          <h2 style={{ fontSize: '1.2rem', display: 'flex', alignItems: 'center', gap: 8 }}>
            <MessageSquare size={18} color="#60a5fa" /> Live Review Sentiment Classifier
          </h2>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="genre-pill"
              onClick={() => setReviewText(SAMPLE_REVIEWS[0])}
            >
              Positive sample
            </button>
            <button
              type="button"
              className="genre-pill"
              onClick={() => setReviewText(SAMPLE_REVIEWS[1])}
            >
              Negative sample
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <textarea
            className="textarea"
            rows={3}
            value={reviewText}
            onChange={(e) => setReviewText(e.target.value)}
            placeholder="Paste or type any movie review..."
          />
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-blue"
              disabled={!reviewText.trim() || scoring}
              onClick={() => void analyzeReview()}
            >
              <Sparkles size={14} style={{ marginRight: 6, verticalAlign: 'middle' }} />
              {scoring ? 'Scoring...' : 'Run Sentiment Model'}
            </button>

            {sentimentResult && (
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 14px',
                  borderRadius: 999,
                  background:
                    sentimentResult.sentiment === 'Good'
                      ? 'rgba(16, 185, 129, 0.16)'
                      : 'rgba(239, 68, 68, 0.16)',
                  border:
                    sentimentResult.sentiment === 'Good'
                      ? '1px solid rgba(16, 185, 129, 0.45)'
                      : '1px solid rgba(239, 68, 68, 0.45)',
                  color: sentimentResult.sentiment === 'Good' ? '#34d399' : '#f87171',
                  fontWeight: 700,
                  fontSize: '0.9rem',
                }}
              >
                {sentimentResult.sentiment === 'Good' ? (
                  <ThumbsUp size={15} />
                ) : (
                  <ThumbsDown size={15} />
                )}
                {sentimentResult.sentiment} ({Math.round(sentimentResult.confidence * 100)}%
                confidence)
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="panel">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <h2 style={{ fontSize: '1.2rem', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Filter size={18} color="#f5c518" /> Browse Catalog ({matched.toLocaleString()} matches)
          </h2>
          <input
            className="input"
            style={{ minWidth: 280 }}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Filter by title, director, or actor..."
          />
        </div>

        <div className="genre-pills">
          <button
            type="button"
            className={`genre-pill ${selectedGenre === '' ? 'active' : ''}`}
            onClick={() => {
              setSelectedGenre('');
              setPage(1);
            }}
          >
            All Genres ({genres.length})
          </button>
          {genres.map((g) => (
            <button
              key={g}
              type="button"
              className={`genre-pill ${selectedGenre === g ? 'active' : ''}`}
              onClick={() => {
                setSelectedGenre(g);
                setPage(1);
              }}
            >
              {g}
            </button>
          ))}
        </div>
      </section>

      <section className="catalog-grid">
        {movies.map((m) => (
          <div key={m.raw_title} className="movie-tile">
            <div>
              <h3 style={{ fontSize: '1.05rem', fontWeight: 700, marginBottom: 6 }}>{m.title}</h3>
              <p style={{ fontSize: '0.84rem', color: '#9ca3af', marginBottom: 8 }}>
                Director: <strong style={{ color: '#e5e7eb' }}>{m.director}</strong>
              </p>
              {m.cast.length > 0 && (
                <p style={{ fontSize: '0.8rem', color: '#9ca3af', marginBottom: 10 }}>
                  Cast: {m.cast.join(', ')}
                </p>
              )}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {m.genres.map((g) => (
                  <span
                    key={g}
                    style={{
                      fontSize: '0.72rem',
                      padding: '2px 8px',
                      borderRadius: 999,
                      background: '#1a1a25',
                      border: '1px solid rgba(255,255,255,0.08)',
                      color: '#cbd5e1',
                    }}
                  >
                    {g}
                  </span>
                ))}
              </div>
            </div>

            <a
              href={`/?movie=${encodeURIComponent(m.title)}`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '9px 12px',
                borderRadius: 10,
                background: 'rgba(229, 9, 20, 0.14)',
                border: '1px solid rgba(229, 9, 20, 0.35)',
                color: '#fca5a5',
                fontSize: '0.85rem',
                fontWeight: 600,
              }}
            >
              <span>Get Recommendations</span>
              <ArrowUpRight size={15} />
            </a>
          </div>
        ))}
      </section>

      {renderPagination()}
    </main>
  );
}
