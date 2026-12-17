"""
Test-only environment defaults, applied before any app module is imported. The services require
JWT_SECRET (no fallback in source), so the suite must not depend on a developer's local .env.
setdefault() keeps any value that is already set.
"""
import os

os.environ.setdefault("MONGODB_ATLAS_URI", "mongodb://localhost:27017/?replicaSet=rs0")
os.environ.setdefault("JWT_SECRET", "test-only-jwt-secret-0123456789abcdef0123456789abcdef0123456789abcdef")
