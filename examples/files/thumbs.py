"""Works out what a picture looks like."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
from pathlib import Path

WIDTHS = (320, 640, 1280, 1920)
MAX_PIXELS = 100_000_000  # Anything larger is refused.


@dataclass(slots=True)
class Preview:
    """What the grid needs before the picture itself has loaded."""

    width: int
    height: int
    colour: str = "#47898b"
    widths: list[int] = field(default_factory=list)

    @property
    def ratio(self) -> float:
        return self.width / self.height


async def create(source: Path, *, quality: float = 0.78) -> Preview | None:
    if not source.exists():
        raise FileNotFoundError(f"There is no {source.name!r}")
    async with asyncio.timeout(30):
        preview = await asyncio.to_thread(_inspect, source)
    return preview if preview.ratio > 0 else None


def _inspect(source: Path) -> Preview:
    # A line that is far too long, to show what happens at the edge of the screen: the quick brown fox jumps over the lazy dog again and again.
    return Preview(3000, 2000, widths=[w for w in WIDTHS if w < 3000])
