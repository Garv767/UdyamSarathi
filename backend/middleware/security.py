"""Security middleware, rate limiting, input sanitization, and auth helpers."""

from __future__ import annotations

import hashlib
import hmac
import os
import re
import secrets
import time
from collections import defaultdict, deque
from typing import Deque

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse, Response

# Strip HTML tags and dangerous script/style blocks while preserving Devanagari,
# Tamil, INR symbols (₹), and normal punctuation.
_SCRIPT_STYLE_RE = re.compile(r"<(script|style)\b[^>]*>.*?</\1>", re.IGNORECASE | re.DOTALL)
_HTML_TAG_RE = re.compile(r"<[^>]+>")
_CTRL_CHARS_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")

_AI_PATHS = {
    "/api/advisor/stress-test",
    "/api/pitch/generate",
    "/api/ledger/ocr",
    "/api/ledger/voice",
    "/api/voice/transcribe",
    "/api/schemes/match",
}


def sanitize_text(text: str, max_length: int = 4000) -> str:
    """Remove null/control bytes and HTML tags from untrusted form text."""
    if not text:
        return ""
    cleaned = _SCRIPT_STYLE_RE.sub(" ", text)
    cleaned = _HTML_TAG_RE.sub("", cleaned)
    cleaned = _CTRL_CHARS_RE.sub("", cleaned)
    cleaned = cleaned.strip()
    return cleaned[:max_length]


def verify_admin_token(provided: str | None) -> tuple[bool, int, str]:
    """Fail-closed constant-time admin key verification.

    Returns ``(ok, http_status, message)``.
    """
    expected = os.getenv("ADMIN_API_KEY", "").strip()
    if not expected:
        return (
            False,
            503,
            "Admin route is disabled because ADMIN_API_KEY is not configured.",
        )
    if not provided or not hmac.compare_digest(provided.strip(), expected):
        return False, 403, "Invalid or missing X-Admin-Key header."
    return True, 200, "ok"


def hash_password(password: str) -> str:
    """Hash a password using stdlib scrypt with a random 16-byte salt."""
    salt = secrets.token_bytes(16)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=2**14,
        r=8,
        p=1,
        dklen=32,
    )
    return f"scrypt${salt.hex()}${derived.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a password against a hash created by ``hash_password``."""
    try:
        scheme, salt_hex, hash_hex = stored_hash.split("$", 2)
        if scheme != "scrypt":
            return False
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(hash_hex)
        derived = hashlib.scrypt(
            password.encode("utf-8"),
            salt=salt,
            n=2**14,
            r=8,
            p=1,
            dklen=32,
        )
        return hmac.compare_digest(derived, expected)
    except Exception:
        return False


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Attach hardened security headers to every API response."""

    async def dispatch(self, request: Request, call_next) -> Response:
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = (
            "camera=(self), microphone=(self), geolocation=()"
        )
        response.headers["Cross-Origin-Opener-Policy"] = "same-origin"
        response.headers["Strict-Transport-Security"] = (
            "max-age=31536000; includeSubDomains"
        )
        if request.url.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        return response


class RateLimitMiddleware(BaseHTTPMiddleware):
    """Sliding-window IP rate limiter with optional Upstash Redis REST backend.

    When ``UPSTASH_REDIS_REST_URL`` and ``UPSTASH_REDIS_REST_TOKEN`` are set,
    counters are shared across serverless instances via Upstash REST API.
    Otherwise (or if Redis is unreachable), it falls back cleanly to in-memory.
    """

    def __init__(
        self,
        app,
        window_seconds: int = 60,
        general_limit: int = 60,
        ai_limit: int = 15,
    ) -> None:
        super().__init__(app)
        self.window_seconds = window_seconds
        self.general_limit = general_limit
        self.ai_limit = ai_limit
        self._buckets: dict[tuple[str, str], Deque[float]] = defaultdict(deque)

    def _client_ip(self, request: Request) -> str:
        forwarded = request.headers.get("x-forwarded-for", "")
        if forwarded:
            return forwarded.split(",")[0].strip()
        if request.client and request.client.host:
            return request.client.host
        return "unknown"

    def _check_upstash_redis(self, key: str, limit: int) -> tuple[bool, int] | None:
        """Increment fixed-window counter in Upstash Redis; return None on fallback."""
        url = os.getenv("UPSTASH_REDIS_REST_URL", "").strip().rstrip("/")
        token = os.getenv("UPSTASH_REDIS_REST_TOKEN", "").strip()
        if not url or not token:
            return None
        try:
            import httpx

            window_id = int(time.time() // self.window_seconds)
            redis_key = f"us:rl:{key}:{window_id}"
            headers = {"Authorization": f"Bearer {token}"}
            resp = httpx.post(
                f"{url}/pipeline",
                headers=headers,
                json=[
                    ["INCR", redis_key],
                    ["EXPIRE", redis_key, self.window_seconds + 5],
                ],
                timeout=1.5,
            )
            if resp.status_code != 200:
                return None
            data = resp.json()
            count = int(data[0]["result"])
            retry_after = max(1, int(self.window_seconds - (time.time() % self.window_seconds)))
            return (count <= limit, retry_after)
        except Exception:
            return None

    async def dispatch(self, request: Request, call_next) -> Response:
        if os.getenv("DISABLE_RATE_LIMIT", "false").lower() in {"1", "true", "yes"}:
            return await call_next(request)

        path = request.url.path
        if not path.startswith("/api/") or path == "/api/health":
            return await call_next(request)

        tier = "ai" if path in _AI_PATHS else "general"
        limit = self.ai_limit if tier == "ai" else self.general_limit
        ip = self._client_ip(request)

        redis_result = self._check_upstash_redis(f"{tier}:{ip}", limit)
        if redis_result is not None:
            allowed, retry_after = redis_result
            if not allowed:
                return JSONResponse(
                    status_code=429,
                    content={
                        "detail": (
                            f"Rate limit exceeded ({limit} requests per "
                            f"{self.window_seconds}s). Please wait {retry_after}s and retry."
                        )
                    },
                    headers={"Retry-After": str(retry_after)},
                )
            return await call_next(request)

        key = (ip, tier)
        now = time.monotonic()
        cutoff = now - self.window_seconds
        bucket = self._buckets[key]
        while bucket and bucket[0] < cutoff:
            bucket.popleft()

        if len(bucket) >= limit:
            retry_after = max(1, int(self.window_seconds - (now - bucket[0])))
            return JSONResponse(
                status_code=429,
                content={
                    "detail": (
                        f"Rate limit exceeded ({limit} requests per "
                        f"{self.window_seconds}s). Please wait {retry_after}s and retry."
                    )
                },
                headers={"Retry-After": str(retry_after)},
            )

        bucket.append(now)
        return await call_next(request)
