"""StudyPilot AI / data service entry point."""

from fastapi import FastAPI
from pydantic import BaseModel

SERVICE_NAME = "studypilot-ai"
VERSION = "0.1.0"

app = FastAPI(title="StudyPilot AI service", version=VERSION)


class Health(BaseModel):
    status: str
    service: str
    version: str


@app.get("/health")
def health() -> Health:
    """Liveness check used by local dev, CI and the hosting platform."""
    return Health(status="ok", service=SERVICE_NAME, version=VERSION)
