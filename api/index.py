"""Vercel serverless entry point: the same FastAPI app, minus the static UI (served by Vercel)."""
from shift.server import app

__all__ = ["app"]
