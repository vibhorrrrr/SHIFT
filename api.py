"""Entry point for local runs: uvicorn api:app --port 8000"""
from shift.server import app

__all__ = ["app"]
