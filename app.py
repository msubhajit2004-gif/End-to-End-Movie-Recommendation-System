import os
import pickle
import re
import requests
import numpy as np
import pandas as pd
from flask import Flask, jsonify, render_template, request
from sklearn.feature_extraction.text import CountVectorizer, TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
ARTIFACTS_DIR = os.path.join(BASE_DIR, "Artifacts")
DATA_PATH = os.path.join(ARTIFACTS_DIR, "main_data.csv")
MOVIES_META_PATH = (
    os.path.join(ARTIFACTS_DIR, "movies_meta.csv")
    if os.path.exists(os.path.join(ARTIFACTS_DIR, "movies_meta.csv"))
    else os.path.join(ARTIFACTS_DIR, "movies.csv")
)
MODEL_PATH = os.path.join(ARTIFACTS_DIR, "nlp_model.pkl")
VECTORIZER_PATH = os.path.join(ARTIFACTS_DIR, "tranform.pkl")
TMDB_API_KEY = os.environ.get("TMDB_API_KEY", "5ce2ef2d7c461dea5b4e04900d1c561e")

# Load sentiment classifier and TF-IDF vectorizer
try:
    with open(MODEL_PATH, "rb") as f:
        clf = pickle.load(f)
    with open(VECTORIZER_PATH, "rb") as f:
        vectorizer = pickle.load(f)
except Exception as exc:
    clf = None
    vectorizer = None
    print(f"Error in loading Artifacts: {exc}")

_data = None
_similarity = None
_mood_vectorizer = None
_mood_matrix = None

FILLER_WORDS = {
    "i", "im", "i'm", "am", "feeling", "feel", "want", "to", "watch", "show",
    "me", "movie", "movies", "film", "films", "like", "something", "a", "an",
    "the", "for", "when", "my", "mood", "is", "vibe", "vibes", "right", "now",
}

MOOD_RULES = [
    {
        "triggers": ["sad", "depressed", "down", "lonely", "heartbroken", "bad day", "cheer me up", "comfort"],
        "expansion": "feel good uplifting comedy friendship family animation heartwarming hope joy laughter",
        "boost_terms": ["friendship", "feel good", "family", "joy", "hope", "heartwarming", "love", "musical", "inside out", "toy story", "finding nemo", "up", "forrest gump", "pursuit of happyness"],
        "genres": ["comedy", "animation", "family", "adventure", "music"],
        "label": "Uplifting & Feel-Good Picks (Cheer Up!)",
    },
    {
        "triggers": ["happy", "joy", "excited", "cheerful", "good mood", "fun", "upbeat", "party"],
        "expansion": "fun comedy adventure musical celebration dance feel good upbeat laugh friendship",
        "boost_terms": ["musical", "dance", "adventure", "party", "celebration", "comedy", "friendship", "frozen", "tangled", "guardians of the galaxy", "toy story", "sing"],
        "genres": ["comedy", "adventure", "animation", "musical", "family"],
        "label": "Fun & Upbeat Picks",
    },
    {
        "triggers": ["superhero", "super hero", "hero", "marvel", "dc", "comic", "superman", "batman", "avengers", "spiderman", "spider-man"],
        "expansion": "superhero superman batman spider-man avengers iron man captain america dc comics marvel comic book mutant superpower",
        "boost_terms": ["superman", "superhero", "dc comics", "marvel comic", "batman", "avengers", "spider-man", "iron man", "x-men", "captain america", "man of steel", "deadpool", "thor", "guardians of the galaxy"],
        "genres": ["action", "adventure", "sci-fi", "fantasy"],
        "label": "Superhero Movies",
    },
    {
        "triggers": ["scary", "horror", "spooky", "ghost", "creepy", "terrifying", "nightmare", "zombie"],
        "expansion": "horror ghost haunted demon killer survival suspense scary nightmare zombie",
        "boost_terms": ["ghost", "haunted", "demon", "horror", "zombie", "nightmare", "conjuring", "insidious", "exorcist"],
        "genres": ["horror", "thriller", "mystery"],
        "label": "Scary & Suspense Picks",
    },
    {
        "triggers": ["love", "romantic", "romance", "date", "crush", "couple", "valentine"],
        "expansion": "romance love relationship wedding couple heart passion romantic comedy",
        "boost_terms": ["romance", "love", "wedding", "relationship", "romantic", "notebook", "la la land", "titanic"],
        "genres": ["romance", "comedy", "drama"],
        "label": "Romantic Picks",
    },
    {
        "triggers": ["cry", "emotional", "tearjerker", "deep", "moving", "melancholy"],
        "expansion": "emotional drama poignant touching tragedy life family loss redemption",
        "boost_terms": ["tragedy", "emotional", "redemption", "loss", "cancer", "family", "green mile", "shawshank", "interstellar"],
        "genres": ["drama", "romance"],
        "label": "Emotional & Moving Dramas",
    },
    {
        "triggers": ["space", "sci-fi", "scifi", "future", "alien", "mind bending", "mind-bending", "time travel"],
        "expansion": "space galaxy alien astronaut time travel future cyberpunk artificial intelligence",
        "boost_terms": ["space", "astronaut", "time travel", "alien", "galaxy", "artificial intelligence", "interstellar", "inception", "matrix"],
        "genres": ["sci-fi", "science", "fiction", "adventure", "mystery"],
        "label": "Sci-Fi & Mind-Bending Picks",
    },
    {
        "triggers": ["funny", "laugh", "hilarious", "comedy", "humor"],
        "expansion": "comedy funny hilarious parody slapstick buddy laugh humor",
        "boost_terms": ["parody", "buddy", "stand-up", "hangover", "superbad", "21 jump street", "step brothers"],
        "genres": ["comedy"],
        "label": "Comedy Picks",
    },
    {
        "triggers": ["action", "adrenaline", "fight", "explosion", "spy", "heist"],
        "expansion": "action explosion spy mission heist martial arts chase battle",
        "boost_terms": ["spy", "heist", "mission", "martial arts", "assassin", "john wick", "mad max", "mission: impossible"],
        "genres": ["action", "thriller", "crime"],
        "label": "High-Octane Action Picks",
    },
    {
        "triggers": ["mystery", "detective", "crime", "plot twist", "whodunit", "thriller"],
        "expansion": "detective investigation murder mystery conspiracy twist thriller suspense",
        "boost_terms": ["detective", "investigation", "murder mystery", "conspiracy", "sherlock", "gone girl", "shutter island"],
        "genres": ["mystery", "crime", "thriller"],
        "label": "Mystery & Thriller Picks",
    },
]


def get_data():
    """Load, enrich with movies.csv metadata, and cache the movie dataset."""
    global _data
    if _data is None:
        df = pd.read_csv(DATA_PATH)
        df["movie_title"] = df["movie_title"].astype(str).str.strip()
        df["genres"] = df["genres"].fillna("").astype(str)
        df["director_name"] = df["director_name"].fillna("Unknown").astype(str)
        df["actor_1_name"] = df["actor_1_name"].fillna("").astype(str)
        df["actor_2_name"] = df["actor_2_name"].fillna("").astype(str)
        df["actor_3_name"] = df["actor_3_name"].fillna("").astype(str)
        df["comb"] = df["comb"].fillna("").astype(str)
        df["_title_norm"] = df["movie_title"].str.lower().str.strip()

        if os.path.exists(MOVIES_META_PATH):
            meta = pd.read_csv(MOVIES_META_PATH)
            meta["_title_norm"] = meta["title"].astype(str).str.lower().str.strip()
            meta = meta.drop_duplicates(subset=["_title_norm"])[
                ["_title_norm", "keywords", "overview", "tagline", "popularity", "vote_average"]
            ]
            df = df.merge(meta, on="_title_norm", how="left")
        else:
            df["keywords"] = ""
            df["overview"] = ""
            df["tagline"] = ""
            df["popularity"] = 0.0
            df["vote_average"] = 0.0

        df["keywords"] = df["keywords"].fillna("").astype(str)
        df["overview"] = df["overview"].fillna("").astype(str)
        df["tagline"] = df["tagline"].fillna("").astype(str)
        df["popularity"] = pd.to_numeric(df["popularity"], errors="coerce").fillna(0.0)
        df["vote_average"] = pd.to_numeric(df["vote_average"], errors="coerce").fillna(0.0)

        df["_rich_text"] = (
            (df["movie_title"] + " ") * 2
            + (df["genres"] + " ") * 2
            + (df["keywords"] + " ") * 2
            + df["tagline"]
            + " "
            + df["overview"]
            + " "
            + df["director_name"]
            + " "
            + df["actor_1_name"]
            + " "
            + df["actor_2_name"]
        )
        _data = df
    return _data


def create_similarity():
    """Load dataset and compute/cache cosine similarity matrix."""
    global _similarity
    data = get_data()
    if _similarity is None:
        cv = CountVectorizer()
        count_matrix = cv.fit_transform(data["comb"])
        _similarity = cosine_similarity(count_matrix)
    return data, _similarity


def get_mood_index():
    """Build and cache TF-IDF index over rich movie metadata for mood/theme queries."""
    global _mood_vectorizer, _mood_matrix
    data = get_data()
    if _mood_vectorizer is None or _mood_matrix is None:
        _mood_vectorizer = TfidfVectorizer(stop_words="english", ngram_range=(1, 2), max_features=30000)
        _mood_matrix = _mood_vectorizer.fit_transform(data["_rich_text"])
    return data, _mood_vectorizer, _mood_matrix


def rcmd(m):
    """Return top 10 similar movie titles for an exact title match."""
    titles, _, _ = rcmd_paginated(m, page=1, per_page=10)
    return titles


def rcmd_paginated(m, page=1, per_page=15):
    """Return paginated similar movie titles for an exact title match."""
    m = m.strip().lower()
    data, similarity = create_similarity()
    matches = data.index[data["_title_norm"] == m].tolist()
    if not matches:
        return (
            "Sorry! The movie you requested is not in our database. "
            "Please check the spelling or try with some other movies"
        ), 0, 0
    idx = matches[0]
    scores = [
        item for item in sorted(enumerate(similarity[idx]), key=lambda x: x[1], reverse=True)
        if item[0] != idx and item[1] > 0
    ]
    total = len(scores)
    total_pages = max(1, (total + per_page - 1) // per_page)
    page = max(1, min(page, total_pages))
    start = (page - 1) * per_page
    end = start + per_page
    top_indices = [item[0] for item in scores[start:end]]
    return [data["movie_title"].iloc[i] for i in top_indices], total, total_pages


def recommend_by_mood(query, page=1, per_page=15):
    """Match a natural-language mood, genre, or theme query against the entire catalog."""
    data, vec, matrix = get_mood_index()
    q_lower = re.sub(r"\s+", " ", query.strip().lower())
    cleaned_tokens = [tok for tok in re.findall(r"[a-z0-9'-]+", q_lower) if tok not in FILLER_WORDS]
    cleaned_query = " ".join(cleaned_tokens) or q_lower

    expanded_parts = [cleaned_query]
    boost_genres = set()
    boost_terms = set(cleaned_tokens)
    matched_labels = []

    for rule in MOOD_RULES:
        if any(trigger in q_lower for trigger in rule["triggers"]):
            expanded_parts.append(rule["expansion"])
            boost_genres.update(rule["genres"])
            boost_terms.update(rule.get("boost_terms", []))
            matched_labels.append(rule["label"])

    expanded_query = " ".join(expanded_parts)
    q_vec = vec.transform([expanded_query])
    sims = cosine_similarity(q_vec, matrix).flatten()

    # Exact term / franchise match boost across title + keywords + overview
    rich_lower = data["_rich_text"].str.lower()
    title_lower = data["_title_norm"]
    title_boost = np.zeros(len(data), dtype=float)
    rich_boost = np.zeros(len(data), dtype=float)
    for term in boost_terms:
        if len(term) < 2:
            continue
        in_title = title_lower.str.contains(term, regex=False).astype(float).values * 0.35
        in_rich = rich_lower.str.contains(term, regex=False).astype(float).values * 0.14
        title_boost = np.maximum(title_boost, in_title)
        rich_boost = np.minimum(rich_boost + in_rich, 0.35)
    term_boost = title_boost + rich_boost

    # Genre match boost (also dampens non-matching parody titles like "Scary Movie" for "scary horror")
    genre_boost = np.zeros(len(data), dtype=float)
    genre_match_mask = np.ones(len(data), dtype=bool)
    if boost_genres:
        genres_lower = data["genres"].str.lower()
        genre_hits = np.zeros(len(data), dtype=float)
        for g in boost_genres:
            genre_hits += genres_lower.str.contains(g, regex=False).astype(float).values
        genre_match_mask = genre_hits > 0
        genre_boost = np.minimum(genre_hits * 0.08, 0.22)

    pop_norm = np.log1p(data["popularity"].values)
    max_pop = pop_norm.max() if pop_norm.max() > 0 else 1.0
    pop_norm = pop_norm / max_pop
    rating_norm = data["vote_average"].values / 10.0

    # If mood rule specifies genres, penalize items outside those genres unless strong title match
    effective_term_boost = np.where(genre_match_mask, term_boost, term_boost * 0.25)
    relevance = (sims * 1.4) + effective_term_boost + genre_boost
    has_signal = relevance > 0.08
    final_scores = np.where(
        has_signal,
        relevance + (0.20 * pop_norm) + (0.10 * rating_norm),
        0.0,
    )

    ranked = [i for i in np.argsort(final_scores)[::-1] if final_scores[i] > 0]
    total = len(ranked)
    total_pages = max(1, (total + per_page - 1) // per_page) if total > 0 else 0
    page = max(1, min(page, total_pages)) if total_pages > 0 else 1
    start = (page - 1) * per_page
    end = start + per_page

    results = []
    for i in ranked[start:end]:
        row = data.iloc[i]
        results.append(
            {
                "title": row["movie_title"].title(),
                "director": row["director_name"],
                "genres": [g for g in row["genres"].split() if g],
                "overview": row["overview"][:180] + ("..." if len(row["overview"]) > 180 else ""),
            }
        )

    mood_label = matched_labels[0] if matched_labels else f'Matches for "{query.strip()}"'
    return mood_label, results, total, total_pages


def convert_to_list(my_list):
    """Convert a JSON-like string array into a Python list of strings."""
    my_list = my_list.split('","')
    my_list[0] = my_list[0].replace('["', "")
    my_list[-1] = my_list[-1].replace('"]', "")
    return my_list


def get_suggestions():
    """Return capitalized movie titles for autocomplete."""
    data = get_data()
    return [t.capitalize() for t in data["movie_title"].tolist()]


def predict_sentiment(text):
    """Classify a review string using the trained MultinomialNB model."""
    if clf is None or vectorizer is None:
        return {"sentiment": "Unknown", "confidence": 0.0}
    vec = vectorizer.transform([text])
    pred = int(clf.predict(vec)[0])
    proba = clf.predict_proba(vec)[0]
    confidence = float(np.max(proba))
    return {
        "sentiment": "Good" if pred == 1 else "Bad",
        "confidence": round(confidence, 4),
    }


def fetch_tmdb_reviews(tmdb_id, movie_title=None):
    """Fetch reviews from TMDB API (resolving ID by title if omitted) and score sentiment."""
    reviews_out = []
    try:
        if not tmdb_id and movie_title:
            search_resp = requests.get(
                "https://api.themoviedb.org/3/search/movie",
                params={"api_key": TMDB_API_KEY, "query": movie_title},
                timeout=6,
            )
            if search_resp.ok:
                results = search_resp.json().get("results", [])
                if results:
                    tmdb_id = results[0].get("id")

        if not tmdb_id:
            return reviews_out

        resp = requests.get(
            f"https://api.themoviedb.org/3/movie/{tmdb_id}/reviews",
            params={"api_key": TMDB_API_KEY, "language": "en-US", "page": 1},
            timeout=6,
        )
        if resp.ok:
            for item in resp.json().get("results", [])[:8]:
                content = (item.get("content") or "").strip()
                if not content:
                    continue
                scored = predict_sentiment(content)
                reviews_out.append(
                    {
                        "author": item.get("author") or "TMDB User",
                        "content": content,
                        "sentiment": scored["sentiment"],
                        "confidence": scored["confidence"],
                        "created_at": (item.get("created_at") or "")[:10],
                    }
                )
    except Exception as exc:
        print(f"Error fetching TMDB reviews: {exc}")
    return reviews_out


app = Flask(__name__)


@app.after_request
def add_cors_headers(response):
    """Allow cross-origin requests from local and Vercel microfrontends."""
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
    response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    return response


@app.route("/")
@app.route("/home")
def home():
    suggestions = get_suggestions()
    return render_template("home.html", suggestions=suggestions)


@app.route("/similarity", methods=["POST"])
def similarity():
    movie = request.form["name"]
    rc = rcmd(movie)
    if isinstance(rc, str):
        return rc
    return "---".join(rc)


@app.route("/recommend", methods=["POST"])
def recommend():
    title = request.form["title"]
    cast_ids = request.form["cast_ids"]
    cast_names = request.form["cast_names"]
    cast_chars = request.form["cast_chars"]
    cast_bdays = request.form["cast_bdays"]
    cast_bios = request.form["cast_bios"]
    cast_places = request.form["cast_places"]
    cast_profiles = request.form["cast_profiles"]
    poster = request.form["poster"]
    genres = request.form["genres"]
    overview = request.form["overview"]
    vote_average = request.form["rating"]
    vote_count = request.form["vote_count"]
    release_date = request.form["release_date"]
    runtime = request.form["runtime"]
    status = request.form["status"]
    rec_movies = request.form["rec_movies"]
    rec_posters = request.form["rec_posters"]
    tmdb_id = request.form.get("tmdb_id")

    rec_movies = convert_to_list(rec_movies)
    rec_posters = convert_to_list(rec_posters)
    cast_names = convert_to_list(cast_names)
    cast_chars = convert_to_list(cast_chars)
    cast_profiles = convert_to_list(cast_profiles)
    cast_bdays = convert_to_list(cast_bdays)
    cast_bios = convert_to_list(cast_bios)
    cast_places = convert_to_list(cast_places)

    cast_ids = cast_ids.split(",")
    cast_ids[0] = cast_ids[0].replace("[", "")
    cast_ids[-1] = cast_ids[-1].replace("]", "")

    for i in range(len(cast_bios)):
        cast_bios[i] = cast_bios[i].replace(r"\n", "\n").replace(r"\"", '"')

    movie_cards = {rec_posters[i]: rec_movies[i] for i in range(len(rec_posters))}
    casts = {
        cast_names[i]: [cast_ids[i], cast_chars[i], cast_profiles[i]]
        for i in range(len(cast_profiles))
    }
    cast_details = {
        cast_names[i]: [
            cast_ids[i],
            cast_profiles[i],
            cast_bdays[i],
            cast_places[i],
            cast_bios[i],
        ]
        for i in range(len(cast_places))
    }

    scored_reviews = fetch_tmdb_reviews(tmdb_id, movie_title=title)
    movie_reviews = {r["content"]: r["sentiment"] for r in scored_reviews}

    return render_template(
        "recommend.html",
        title=title,
        poster=poster,
        overview=overview,
        vote_average=vote_average,
        vote_count=vote_count,
        release_date=release_date,
        runtime=runtime,
        status=status,
        genres=genres,
        movie_cards=movie_cards,
        reviews=movie_reviews,
        casts=casts,
        cast_details=cast_details,
    )


@app.route("/api/health", methods=["GET"])
def api_health():
    data = get_data()
    return jsonify(
        {
            "status": "ok",
            "movies_count": int(len(data)),
            "sentiment_model_loaded": clf is not None and vectorizer is not None,
        }
    )


@app.route("/api/movies", methods=["GET"])
def api_movies():
    data = get_data()
    q = (request.args.get("q") or "").strip().lower()
    genre = (request.args.get("genre") or "").strip().lower()
    page = max(1, int(request.args.get("page", 1)))
    per_page = min(max(1, int(request.args.get("per_page", request.args.get("limit", 24)))), 100)
    include_titles = request.args.get("titles") == "1"

    filtered = data
    if q:
        mask = (
            filtered["movie_title"].str.lower().str.contains(q, regex=False)
            | filtered["director_name"].str.lower().str.contains(q, regex=False)
            | filtered["actor_1_name"].str.lower().str.contains(q, regex=False)
            | filtered["actor_2_name"].str.lower().str.contains(q, regex=False)
            | filtered["actor_3_name"].str.lower().str.contains(q, regex=False)
        )
        filtered = filtered[mask]
    if genre:
        filtered = filtered[filtered["genres"].str.lower().str.contains(genre, regex=False)]

    all_genres = sorted(
        {
            g.strip()
            for raw in data["genres"].tolist()
            for g in raw.split()
            if g.strip()
        }
    )

    matched = int(len(filtered))
    total_pages = max(1, (matched + per_page - 1) // per_page) if matched > 0 else 1
    page = min(page, total_pages)
    start = (page - 1) * per_page
    end = start + per_page

    items = [
        {
            "title": row["movie_title"].title(),
            "raw_title": row["movie_title"],
            "director": row["director_name"],
            "cast": [
                a
                for a in [row["actor_1_name"], row["actor_2_name"], row["actor_3_name"]]
                if a and a.lower() != "unknown"
            ],
            "genres": [g for g in row["genres"].split() if g],
        }
        for _, row in filtered.iloc[start:end].iterrows()
    ]

    payload = {
        "total_movies": int(len(data)),
        "matched": matched,
        "page": page,
        "per_page": per_page,
        "total_pages": total_pages,
        "has_prev": page > 1,
        "has_next": page < total_pages,
        "genres": all_genres,
        "items": items,
    }
    if include_titles:
        payload["suggestions"] = get_suggestions()
    return jsonify(payload)


@app.route("/api/similarity", methods=["GET", "POST", "OPTIONS"])
def api_similarity():
    if request.method == "OPTIONS":
        return ("", 204)
    if request.method == "POST":
        body = request.get_json(silent=True) or {}
        query = (body.get("name") or request.form.get("name") or "").strip()
        page = max(1, int(body.get("page") or request.args.get("page") or 1))
        per_page = min(max(1, int(body.get("per_page") or request.args.get("per_page") or 15)), 40)
    else:
        query = (request.args.get("name") or "").strip()
        page = max(1, int(request.args.get("page") or 1))
        per_page = min(max(1, int(request.args.get("per_page") or 15)), 40)

    if not query:
        return jsonify({"found": False, "error": "Please enter a movie, mood, or theme.", "recommendations": []}), 400

    q_words = set(re.findall(r"[a-z0-9'-]+", query.lower()))
    prefers_mood = bool(
        q_words & {"movie", "movies", "film", "films", "mood", "vibe", "vibes", "im", "i'm", "feeling"}
    ) and any(
        any(trigger in query.lower() for trigger in rule["triggers"]) for rule in MOOD_RULES
    )

    # 1. Exact movie title match (unless user clearly phrased a mood/theme request like "superhero movie")
    if not prefers_mood:
        rc, total, total_pages = rcmd_paginated(query, page=page, per_page=per_page)
        if isinstance(rc, list):
            return jsonify(
                {
                    "found": True,
                    "mode": "movie",
                    "movie": query,
                    "page": page,
                    "per_page": per_page,
                    "total": total,
                    "total_pages": total_pages,
                    "has_prev": page > 1,
                    "has_next": page < total_pages,
                    "recommendations": [t.title() for t in rc],
                }
            )

    # 2. Natural language mood / theme / genre match
    mood_label, mood_items, total, total_pages = recommend_by_mood(query, page=page, per_page=per_page)
    if mood_items:
        return jsonify(
            {
                "found": True,
                "mode": "mood",
                "mood_label": mood_label,
                "query": query,
                "page": page,
                "per_page": per_page,
                "total": total,
                "total_pages": total_pages,
                "has_prev": page > 1,
                "has_next": page < total_pages,
                "recommendations": [item["title"] for item in mood_items],
                "items": mood_items,
            }
        )

    return jsonify(
        {
            "found": False,
            "error": "No matching movies found for that mood or title. Try e.g. 'happy', 'im sad', 'superhero movie', or a movie title.",
            "recommendations": [],
        }
    ), 404


@app.route("/api/reviews", methods=["GET"])
def api_reviews():
    tmdb_id = request.args.get("tmdb_id")
    title = request.args.get("title")
    reviews = fetch_tmdb_reviews(tmdb_id, movie_title=title)
    return jsonify({"reviews": reviews})


@app.route("/api/sentiment", methods=["POST", "OPTIONS"])
def api_sentiment():
    if request.method == "OPTIONS":
        return ("", 204)
    body = request.get_json(silent=True) or {}
    if isinstance(body.get("texts"), list):
        results = []
        for item in body["texts"][:20]:
            t = str(item or "").strip()
            if not t:
                continue
            results.append({"text": t, **predict_sentiment(t)})
        return jsonify({"results": results})
    text = (body.get("text") or "").strip()
    if not text:
        return jsonify({"error": "Missing 'text' or 'texts' field"}), 400
    result = predict_sentiment(text)
    return jsonify({"text": text, **result})


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(debug=True, use_reloader=False, host="0.0.0.0", port=port)
