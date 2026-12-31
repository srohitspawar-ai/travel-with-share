"""The website tells us when one of its pages crashed. Otherwise nobody would know."""

import logging
import re
import time
from collections import deque

from fastapi import APIRouter
from pydantic import BaseModel, Field

router = APIRouter(tags=["client errors"])
logger = logging.getLogger("website")
MOST_A_MINUTE = 10
_recent: deque[float] = deque(maxlen=MOST_A_MINUTE)


class PageCrash(BaseModel):
    page: str = Field(max_length=300)
    error: str = Field(max_length=300)
    part: str = Field(default="", max_length=100)


def _line(text: str) -> str:
    return re.sub(r"[^\x20-\x7e]+", " ", text).strip()


def _page(path: str) -> str:
    """Ids and secret links are left out: /requests/8f2c… becomes /requests/:id"""
    parts = path.split("?")[0].strip("/").split("/")
    return "/" + "/".join(p if re.fullmatch(r"[a-z-]{0,16}", p) else ":id" for p in parts[:5])


@router.post("/client-errors", status_code=204)
async def page_crashed(body: PageCrash):
    now = time.monotonic()
    # Open to everyone, also before signing in, so the number is kept small.
    if len(_recent) == MOST_A_MINUTE and now - _recent[0] < 60:
        return
    _recent.append(now)
    logger.error("PAGE CRASH %s: %s (in %s)", _page(body.page), _line(body.error), _line(body.part) or "unknown part")
