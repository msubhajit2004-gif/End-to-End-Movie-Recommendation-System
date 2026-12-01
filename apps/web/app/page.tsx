'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Film,
  Loader2,
  Search,
  Sparkles,
  Star,
  ThumbsDown,
  ThumbsUp,
  Users,
  X,
} from 'lucide-react';

const TMDB_API_KEY = '5ce2ef2d7c461dea5b4e04900d1c561e';
const PER_PAGE = 15;

const MOOD_CHIPS = [
  { label: '😔 I am sad (Cheer me up)', query: 'im sad' },
  { label: '😊 Happy vibes', query: 'happy' },
  { label: '🦸 Superhero movie', query: 'superhero movie' },
  { label: '🚀 Mind-bending sci-fi', query: 'mind bending sci-fi' },
  { label: '👻 Scary horror', query: 'scary horror' },
  { label: '❤️ Romantic', query: 'romantic' },
  { label: '😂 Funny comedy', query: 'funny comedy' },
  { label: '💥 Action & heist', query: 'action heist' },
  { label: '🕵️ Mystery & crime', query: 'mystery crime' },
  { label: '🎭 Emotional drama', query: 'emotional drama' },
];
const QUICK_PICKS = ['Avengers: Endgame', 'Inception', 'Superman'];

interface CastMember {
  id: number;
  name: string;
  character: string;
  profilePath: string | null;
}

interface CastBio {
  name: string;
  profilePath: string | null;
  birthday: string;
  placeOfBirth: string;
  biography: string;
}

interface RecommendedMovie {
  title: string;
  posterUrl: string | null;
  rating?: number;
  year?: string;
  director?: string;
  genres?: string[];
  overview?: string;
}

interface ScoredReview {
  author: string;
  content: string;
  createdAt: string;
  sentiment: 'Good' | 'Bad' | 'Unknown';
  confidence: number;
}

interface PaginationState {
  page: number;
  total: number;
  totalPages: number;
  hasPrev: boolean;
  hasNext: boolean;
}

interface MovieDetails {
  id: number;
  title: string;
  tagline: string;
  overview: string;
  posterUrl: string | null;
  voteAverage: number;
  voteCount: number;
  releaseDate: string;
  runtime: string;
  status: string;
  genres: string[];
  cast: CastMember[];
  recommendations: RecommendedMovie[];
  reviews: ScoredReview[];
  pagination: PaginationState;
}

interface MoodResult {
  query: string;
  label: string;
  items: RecommendedMovie[];
  pagination: PaginationState;
}

function formatRuntime(minutes: number): string {
  if (!minutes || Number.isNaN(minutes)) return 'N/A';
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins === 0 ? `${hrs}h` : `${hrs}h ${mins}m`;
}

export default function HomePage() {
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [loading, setLoading] = useState(false);
  const [pageLoading, setPageLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [movie, setMovie] = useState<MovieDetails | null>(null);
  const [moodResult, setMoodResult] = useState<MoodResult | null>(null);
  const [selectedCast, setSelectedCast] = useState<CastBio | null>(null);
  const [castLoading, setCastLoading] = useState(false);

  useEffect(() => {
    fetch('/api/ml/movies?titles=1&per_page=1')
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data.suggestions)) {
          setSuggestions(data.suggestions);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initialMovie = params.get('movie');
    if (initialMovie) {
      setQuery(initialMovie);
      void loadMovie(initialMovie, 1);
    }
  }, []);

  const filteredSuggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    return suggestions.filter((s) => s.toLowerCase().includes(q)).slice(0, 10);
  }, [query, suggestions]);

  async function hydratePosters(
    items: Array<{ title: string; director?: string; genres?: string[]; overview?: string }>
  ): Promise<RecommendedMovie[]> {
    return Promise.all(
      items.map(async (item) => {
        try {
          const r = await fetch(
            `https://api.themoviedb.org/3/search/movie?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(item.title)}`
          );
          const j = await r.json();
          const hit = j.results?.[0];
          return {
            title: item.title,
            posterUrl: hit?.poster_path
              ? `https://image.tmdb.org/t/p/w500${hit.poster_path}`
              : null,
            rating: hit?.vote_average ? Number(hit.vote_average.toFixed(1)) : undefined,
            year: hit?.release_date ? String(hit.release_date).slice(0, 4) : undefined,
            director: item.director,
            genres: item.genres,
            overview: item.overview || hit?.overview,
          } satisfies RecommendedMovie;
        } catch {
          return {
            title: item.title,
            posterUrl: null,
            director: item.director,
            genres: item.genres,
            overview: item.overview,
          } satisfies RecommendedMovie;
        }
      })
    );
  }

  async function loadPage(targetPage: number) {
    const activeQuery = moodResult ? moodResult.query : movie?.title;
    if (!activeQuery) return;

    setPageLoading(true);
    try {
      const simRes = await fetch('/api/ml/similarity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: activeQuery, page: targetPage, per_page: PER_PAGE }),
      });
      const simData = await simRes.json();
      if (!simRes.ok || !simData.found) return;

      const pagination: PaginationState = {
        page: simData.page || targetPage,
        total: simData.total || 0,
        totalPages: simData.total_pages || 1,
        hasPrev: Boolean(simData.has_prev),
        hasNext: Boolean(simData.has_next),
      };

      if (simData.mode === 'mood' && moodResult) {
        const hydrated = await hydratePosters(simData.items || []);
        setMoodResult({
          ...moodResult,
          items: hydrated,
          pagination,
        });
        window.scrollTo({ top: 260, behavior: 'smooth' });
      } else if (movie) {
        const recTitles: string[] = simData.recommendations || [];
        const recPosters = await hydratePosters(recTitles.map((title) => ({ title })));
        setMovie({
          ...movie,
          recommendations: recPosters,
          pagination,
        });
      }
    } finally {
      setPageLoading(false);
    }
  }

  async function loadMovie(movieOrMood: string, page = 1) {
    const trimmed = movieOrMood.trim();
    if (!trimmed) return;

    setLoading(true);
    setError(null);
    setShowDropdown(false);

    try {
      const simRes = await fetch('/api/ml/similarity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmed, page, per_page: PER_PAGE }),
      });
      const simData = await simRes.json();

      if (!simRes.ok || !simData.found) {
        setError(simData.error || 'No matches found. Try a mood like "im sad", "happy", or a movie title.');
        setMovie(null);
        setMoodResult(null);
        setLoading(false);
        return;
      }

      const pagination: PaginationState = {
        page: simData.page || 1,
        total: simData.total || (simData.recommendations?.length ?? 0),
        totalPages: simData.total_pages || 1,
        hasPrev: Boolean(simData.has_prev),
        hasNext: Boolean(simData.has_next),
      };

      if (simData.mode === 'mood') {
        const hydrated = await hydratePosters(simData.items || []);
        setMovie(null);
        setMoodResult({
          query: trimmed,
          label: simData.mood_label || `Picks for "${trimmed}"`,
          items: hydrated,
          pagination,
        });
        setLoading(false);
        return;
      }

      setMoodResult(null);

      const searchRes = await fetch(
        `https://api.themoviedb.org/3/search/movie?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(trimmed)}`
      );
      const searchJson = await searchRes.json();
      const topMatch = searchJson.results?.[0];

      if (!topMatch) {
        setError('Movie found in ML dataset, but TMDB metadata could not be loaded.');
        setLoading(false);
        return;
      }

      const tmdbId = topMatch.id as number;
      const [detailsRes, creditsRes, reviewsRes] = await Promise.all([
        fetch(`https://api.themoviedb.org/3/movie/${tmdbId}?api_key=${TMDB_API_KEY}`),
        fetch(`https://api.themoviedb.org/3/movie/${tmdbId}/credits?api_key=${TMDB_API_KEY}`),
        fetch(`https://api.themoviedb.org/3/movie/${tmdbId}/reviews?api_key=${TMDB_API_KEY}`),
      ]);

      const detailsJson = await detailsRes.json();
      const creditsJson = await creditsRes.json();
      const reviewsJson = await reviewsRes.json();

      const recTitles: string[] = simData.recommendations || [];
      const recPosters = await hydratePosters(recTitles.map((title) => ({ title })));

      const rawReviews: Array<{ author: string; content: string; created_at?: string }> =
        (reviewsJson.results || []).slice(0, 6);

      let scoredReviews: ScoredReview[] = [];
      if (rawReviews.length > 0) {
        try {
          const sentRes = await fetch('/api/ml/sentiment', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ texts: rawReviews.map((r) => r.content) }),
          });
          const sentJson = await sentRes.json();
          const results = sentJson.results || [];
          scoredReviews = rawReviews.map((r, idx) => ({
            author: r.author || 'TMDB Reviewer',
            content: r.content,
            createdAt: (r.created_at || '').slice(0, 10),
            sentiment: results[idx]?.sentiment || 'Unknown',
            confidence: results[idx]?.confidence || 0,
          }));
        } catch {
          scoredReviews = rawReviews.map((r) => ({
            author: r.author || 'TMDB Reviewer',
            content: r.content,
            createdAt: (r.created_at || '').slice(0, 10),
            sentiment: 'Unknown',
            confidence: 0,
          }));
        }
      }

      setMovie({
        id: tmdbId,
        title: detailsJson.title || topMatch.original_title || trimmed,
        tagline: detailsJson.tagline || '',
        overview: detailsJson.overview || 'No overview available.',
        posterUrl: detailsJson.poster_path
          ? `https://image.tmdb.org/t/p/w500${detailsJson.poster_path}`
          : null,
        voteAverage: Number((detailsJson.vote_average || 0).toFixed(1)),
        voteCount: detailsJson.vote_count || 0,
        releaseDate: detailsJson.release_date || 'Unknown',
        runtime: formatRuntime(detailsJson.runtime),
        status: detailsJson.status || 'Released',
        genres: (detailsJson.genres || []).map((g: { name: string }) => g.name),
        cast: (creditsJson.cast || []).slice(0, 10).map((c: {
          id: number;
          name: string;
          character: string;
          profile_path: string | null;
        }) => ({
          id: c.id,
          name: c.name,
          character: c.character || 'Cast',
          profilePath: c.profile_path
            ? `https://image.tmdb.org/t/p/w500${c.profile_path}`
            : null,
        })),
        recommendations: recPosters,
        reviews: scoredReviews,
        pagination,
      });
    } catch {
      setError('Failed to reach the recommendation API. Ensure the Flask backend is running on port 5000.');
    } finally {
      setLoading(false);
    }
  }

  async function openCastModal(member: CastMember) {
    setCastLoading(true);
    setSelectedCast({
      name: member.name,
      profilePath: member.profilePath,
      birthday: 'Loading...',
      placeOfBirth: 'Loading...',
      biography: 'Fetching biography from TMDB...',
    });
    try {
      const res = await fetch(
        `https://api.themoviedb.org/3/person/${member.id}?api_key=${TMDB_API_KEY}`
      );
      const data = await res.json();
      setSelectedCast({
        name: data.name || member.name,
        profilePath: member.profilePath,
        birthday: data.birthday || 'N/A',
        placeOfBirth: data.place_of_birth || 'N/A',
        biography: data.biography || 'No biography available.',
      });
    } catch {
      setSelectedCast((prev) =>
        prev ? { ...prev, biography: 'Could not load biography from TMDB.' } : null
      );
    } finally {
      setCastLoading(false);
    }
  }

  const positivePct = useMemo(() => {
    if (!movie || movie.reviews.length === 0) return null;
    const good = movie.reviews.filter((r) => r.sentiment === 'Good').length;
    return Math.round((good / movie.reviews.length) * 100);
  }, [movie]);

  function renderPagination(p: PaginationState) {
    if (p.totalPages <= 1) return null;
    return (
      <div className="pagination">
        <button
          type="button"
          className="page-btn"
          disabled={!p.hasPrev || pageLoading}
          onClick={() => void loadPage(p.page - 1)}
        >
          <ChevronLeft size={16} /> Previous Page
        </button>
        <span className="page-info">
          Page <strong>{p.page}</strong> of <strong>{p.totalPages.toLocaleString()}</strong> (
          {p.total.toLocaleString()} movies)
        </span>
        <button
          type="button"
          className="page-btn"
          disabled={!p.hasNext || pageLoading}
          onClick={() => void loadPage(p.page + 1)}
        >
          {pageLoading ? 'Loading...' : 'Next Page'} <ChevronRight size={16} />
        </button>
      </div>
    );
  }

  return (
    <main className="container">
      <section className="hero">
        <h1>Movie Recommendation System</h1>
        <p>
          Type your mood (e.g. <strong>&ldquo;im sad&rdquo;</strong>, <strong>&ldquo;happy&rdquo;</strong>), a theme
          (<strong>&ldquo;superhero movie&rdquo;</strong>), or any movie title to browse all matching recommendations.
        </p>

        <div className="search-wrap">
          <form
            className="search-form"
            onSubmit={(e) => {
              e.preventDefault();
              void loadMovie(query, 1);
            }}
          >
            <div className="search-input-box">
              <Search size={18} color="#9ca3af" />
              <input
                type="text"
                className="search-input"
                value={query}
                placeholder='Try "im sad", "happy", "superhero movie", or "Inception"...'
                onFocus={() => setShowDropdown(true)}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setShowDropdown(true);
                }}
              />
            </div>
            <button type="submit" className="btn-primary" disabled={!query.trim() || loading}>
              {loading ? <Loader2 size={16} /> : <Sparkles size={16} />}
              {loading ? 'Finding...' : 'Recommend'}
            </button>
          </form>

          {showDropdown && filteredSuggestions.length > 0 && (
            <div className="autocomplete-list">
              {filteredSuggestions.map((item) => (
                <button
                  key={item}
                  type="button"
                  className="autocomplete-item"
                  onClick={() => {
                    setQuery(item);
                    void loadMovie(item, 1);
                  }}
                >
                  <span>{item}</span>
                  <span style={{ color: '#9ca3af', fontSize: '0.75rem' }}>Movie</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="chips">
          {MOOD_CHIPS.map((item) => (
            <button
              key={item.query}
              type="button"
              className="chip"
              onClick={() => {
                setQuery(item.query);
                void loadMovie(item.query, 1);
              }}
            >
              {item.label}
            </button>
          ))}
          {QUICK_PICKS.map((title) => (
            <button
              key={title}
              type="button"
              className="chip"
              onClick={() => {
                setQuery(title);
                void loadMovie(title, 1);
              }}
            >
              🎬 {title}
            </button>
          ))}
        </div>

        {error && <div className="alert-error">{error}</div>}
      </section>

      {moodResult && (
        <section>
          <div className="section-title">
            <span>
              {moodResult.label} ({moodResult.pagination.total.toLocaleString()} matches)
            </span>
            <span className="section-sub">
              Page {moodResult.pagination.page} of {moodResult.pagination.totalPages} • Click any movie for full details
            </span>
          </div>
          <div className="grid-cards">
            {moodResult.items.map((item) => (
              <button
                key={item.title}
                type="button"
                className="card"
                onClick={() => {
                  setQuery(item.title);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                  void loadMovie(item.title, 1);
                }}
              >
                <img
                  src={
                    item.posterUrl ||
                    'https://via.placeholder.com/300x450/1a1a25/9ca3af?text=Poster'
                  }
                  alt={item.title}
                />
                <div className="card-body">
                  <div className="card-title">{item.title}</div>
                  <div className="card-sub">
                    {item.year || 'Movie'}
                    {item.rating ? ` • ★ ${item.rating}` : ''}
                  </div>
                  {item.genres && item.genres.length > 0 && (
                    <div className="card-sub" style={{ marginTop: 4 }}>
                      {item.genres.slice(0, 3).join(' · ')}
                    </div>
                  )}
                </div>
              </button>
            ))}
          </div>
          {renderPagination(moodResult.pagination)}
        </section>
      )}

      {movie && (
        <>
          <section className="spotlight">
            <div>
              {movie.posterUrl ? (
                <img src={movie.posterUrl} alt={movie.title} className="poster-main" />
              ) : (
                <div
                  className="poster-main"
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  <Film size={48} color="#6b7280" />
                </div>
              )}
            </div>

            <div>
              <h2 style={{ fontSize: '2rem', fontWeight: 800, letterSpacing: '-0.02em' }}>
                {movie.title}
              </h2>
              {movie.tagline && (
                <p style={{ color: '#f5c518', fontStyle: 'italic', marginTop: 4 }}>
                  &ldquo;{movie.tagline}&rdquo;
                </p>
              )}

              <div className="meta-row">
                <span className="pill pill-gold">
                  <Star size={14} fill="#f5c518" /> {movie.voteAverage}/10 (
                  {movie.voteCount.toLocaleString()} votes)
                </span>
                <span className="pill">{movie.releaseDate}</span>
                <span className="pill">{movie.runtime}</span>
                <span className="pill">{movie.status}</span>
              </div>

              <div className="meta-row" style={{ marginTop: 0 }}>
                {movie.genres.map((g) => (
                  <span key={g} className="pill">
                    {g}
                  </span>
                ))}
              </div>

              <p style={{ color: '#d1d5db', fontSize: '1rem', maxWidth: '72ch' }}>
                {movie.overview}
              </p>
            </div>
          </section>

          {movie.cast.length > 0 && (
            <section>
              <div className="section-title">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <Users size={20} color="#f5c518" /> Top Cast
                </span>
                <span className="section-sub">Click any actor to view TMDB biography</span>
              </div>
              <div className="grid-cards">
                {movie.cast.map((member) => (
                  <button
                    key={member.id}
                    type="button"
                    className="card"
                    onClick={() => void openCastModal(member)}
                  >
                    <img
                      src={
                        member.profilePath ||
                        'https://via.placeholder.com/300x450/1a1a25/9ca3af?text=No+Photo'
                      }
                      alt={member.name}
                    />
                    <div className="card-body">
                      <div className="card-title">{member.name}</div>
                      <div className="card-sub">{member.character}</div>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          <section>
            <div className="section-title">
              <span>TMDB User Reviews &amp; ML Sentiment</span>
              {positivePct !== null && (
                <span className="pill pill-gold">{positivePct}% Positive</span>
              )}
            </div>
            {movie.reviews.length > 0 ? (
              <div className="reviews-grid">
                {movie.reviews.map((rev, i) => (
                  <article key={`${rev.author}-${i}`} className="review-card">
                    <div className="review-header">
                      <div>
                        <div style={{ fontWeight: 600, fontSize: '0.92rem' }}>{rev.author}</div>
                        {rev.createdAt && (
                          <div style={{ fontSize: '0.75rem', color: '#9ca3af' }}>
                            {rev.createdAt}
                          </div>
                        )}
                      </div>
                      <span
                        className={`sentiment-pill ${
                          rev.sentiment === 'Good' ? 'sentiment-good' : 'sentiment-bad'
                        }`}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                      >
                        {rev.sentiment === 'Good' ? (
                          <ThumbsUp size={12} />
                        ) : (
                          <ThumbsDown size={12} />
                        )}
                        {rev.sentiment} ({Math.round(rev.confidence * 100)}%)
                      </span>
                    </div>
                    <p className="review-text">{rev.content}</p>
                  </article>
                ))}
              </div>
            ) : (
              <p style={{ color: '#9ca3af', marginBottom: 40 }}>
                No TMDB user reviews found for this title. You can test custom reviews in the{' '}
                <a href="/discover" style={{ color: '#f5c518', textDecoration: 'underline' }}>
                  Discover &amp; Sentiment Lab
                </a>{' '}
                microfrontend.
              </p>
            )}
          </section>

          <section>
            <div className="section-title">
              <span>
                Recommended Movies For You ({movie.pagination.total.toLocaleString()} matches)
              </span>
              <span className="section-sub">
                Page {movie.pagination.page} of {movie.pagination.totalPages} • Click any poster to pivot
              </span>
            </div>
            <div className="grid-cards">
              {movie.recommendations.map((rec) => (
                <button
                  key={rec.title}
                  type="button"
                  className="card"
                  onClick={() => {
                    setQuery(rec.title);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                    void loadMovie(rec.title, 1);
                  }}
                >
                  <img
                    src={
                      rec.posterUrl ||
                      'https://via.placeholder.com/300x450/1a1a25/9ca3af?text=Poster'
                    }
                    alt={rec.title}
                  />
                  <div className="card-body">
                    <div className="card-title">{rec.title}</div>
                    <div className="card-sub">
                      {rec.year || 'Movie'}
                      {rec.rating ? ` • ★ ${rec.rating}` : ''}
                    </div>
                  </div>
                </button>
              ))}
            </div>
            {renderPagination(movie.pagination)}
          </section>
        </>
      )}

      {selectedCast && (
        <div className="modal-backdrop" onClick={() => setSelectedCast(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 16,
              }}
            >
              <h3 style={{ fontSize: '1.4rem', fontWeight: 700 }}>{selectedCast.name}</h3>
              <button
                type="button"
                onClick={() => setSelectedCast(null)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#9ca3af',
                  cursor: 'pointer',
                }}
              >
                <X size={20} />
              </button>
            </div>
            <div className="modal-grid">
              <img
                src={
                  selectedCast.profilePath ||
                  'https://via.placeholder.com/300x450/1a1a25/9ca3af?text=No+Photo'
                }
                alt={selectedCast.name}
                style={{ width: '100%', borderRadius: 12, objectFit: 'cover' }}
              />
              <div>
                <p style={{ marginBottom: 8, fontSize: '0.9rem' }}>
                  <strong>Birthday:</strong> {selectedCast.birthday}
                </p>
                <p style={{ marginBottom: 12, fontSize: '0.9rem' }}>
                  <strong>Place of Birth:</strong> {selectedCast.placeOfBirth}
                </p>
                <p style={{ color: '#d1d5db', fontSize: '0.9rem', lineHeight: 1.6 }}>
                  {castLoading ? 'Loading biography...' : selectedCast.biography}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
