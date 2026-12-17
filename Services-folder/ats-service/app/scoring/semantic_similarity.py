"""
Real semantic-similarity signal for domain-relevance scoring, using a sentence-embedding model
instead of bag-of-words keyword overlap. The model choice and formula are ported from an external
resume-matcher reference project the user pointed at directly (Streamlit app, all-MiniLM-L6-v2 via
sentence-transformers) — same model, adapted into this service's existing scoring pipeline rather
than its standalone app.

Scoped deliberately narrow: this is used ONLY for domain relevance (`_score_domain` in
ats_engine.py), never for required/preferred skill matching. Embedding similarity between two
short technology names ("Kubernetes" vs "Docker") is a well-known false-positive trap — related
but different tools score deceptively high — so hard-requirement matching stays on the existing
exact/alias dictionary (skills_dictionary.py), which is precise by construction. Domain relevance
is a soft, informational signal where that fuzziness is the point: it should credit a resume whose
overall content is about the same kind of work as the job even when it uses different words for
it (a resume that says "NLP" against a JD that says "Natural Language Processing" is a real match
that pure keyword overlap misses — the exact gap the reference project's README calls out).

The model is loaded once per process (~80MB, a few seconds on cold start) and reused for every
scoring call — see `preload()`, called from main.py's startup lifespan so the first real request
never pays that cost. Encoding is CPU-bound and synchronous; callers running inside the async
event loop (the RabbitMQ consumer, the self-check endpoint) run `score_application` via
`asyncio.to_thread` so one scoring call never blocks other concurrent work.
"""
import logging
import threading

logger = logging.getLogger(__name__)

# Same model the reference project used — small and fast enough for CPU inference on short-to-
# medium text (a resume section, a job description), not the largest or most accurate option
# available; that tradeoff is deliberate for a service scoring requests synchronously.
_MODEL_NAME = "all-MiniLM-L6-v2"

# Encoding cost grows with input length; job descriptions/resumes are capped to this many
# characters before encoding. The model's own tokenizer truncates beyond ~256 word-pieces anyway,
# so nothing beyond a couple of paragraphs would ever be used even if more were passed in.
_MAX_CHARS = 2000

_model = None
_model_lock = threading.Lock()


def _get_model():
    global _model
    if _model is None:
        with _model_lock:
            if _model is None:
                # Imported lazily so the (large) torch/transformers import cost is only ever
                # paid once this module is actually used, not on every ats-service startup path
                # that happens to import the scoring package (e.g. running unrelated tests).
                from sentence_transformers import SentenceTransformer
                logger.info("Loading sentence-transformer model %s (first use only)...", _MODEL_NAME)
                try:
                    # local_files_only first: once the model has been downloaded once, every
                    # later startup should load purely from the on-disk cache with zero network
                    # calls. Without this, SentenceTransformer hits huggingface.co on every load
                    # (even with a warm cache) just to revalidate file hashes — an unnecessary
                    # network dependency this service otherwise doesn't have at startup, and a
                    # single point of failure if that host is briefly unreachable.
                    _model = SentenceTransformer(_MODEL_NAME, local_files_only=True)
                except Exception:
                    logger.info("Model not cached locally yet — downloading from Hugging Face Hub "
                                "(one-time; needs outbound internet access)...")
                    _model = SentenceTransformer(_MODEL_NAME, local_files_only=False)
                logger.info("Sentence-transformer model loaded.")
    return _model


def preload() -> None:
    """Force the model to load now rather than on the first scoring call. Called once from
    main.py's startup lifespan so cold-start latency (a few seconds) never lands on a real
    request or the RabbitMQ consumer's first message."""
    _get_model()


def text_similarity(text_a: str, text_b: str) -> float:
    """
    Cosine similarity between two texts' sentence embeddings, clamped to [0.0, 1.0]. Returns 0.0
    without calling the model if either text is blank — an empty comparison has no meaningful
    similarity, and letting the model guess at one would be exactly the kind of unexplainable
    behavior this engine is built to avoid.
    """
    a = (text_a or "").strip()[:_MAX_CHARS]
    b = (text_b or "").strip()[:_MAX_CHARS]
    if not a or not b:
        return 0.0

    from sentence_transformers import util

    model = _get_model()
    embeddings = model.encode([a, b], convert_to_tensor=True, show_progress_bar=False)
    similarity = float(util.cos_sim(embeddings[0], embeddings[1])[0][0])

    # Cosine similarity is mathematically in [-1, 1]; real short-text pairs from this domain
    # (resume content vs. a job description) essentially never land meaningfully negative, but
    # floating-point noise near 0 should never surface as a negative score in a 0-10 rubric.
    return max(0.0, min(1.0, similarity))
