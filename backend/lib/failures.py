"""What the log says when something breaks. One line per problem, no names, emails, places or keys."""

import logging
import secrets
import time

from fastapi import FastAPI, Request
from fastapi.exception_handlers import http_exception_handler
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

logger = logging.getLogger("failures")


class HoldRepeats(logging.Filter):
    """The same warning again within a minute is only counted, so one broken service cannot fill the log."""

    SECONDS = 60

    def __init__(self) -> None:
        super().__init__()
        self.seen: dict[tuple, list] = {}

    def filter(self, record: logging.LogRecord) -> bool:
        if record.levelno < logging.WARNING:
            return True
        now, key = time.monotonic(), (record.name, record.getMessage())
        last = self.seen.get(key)
        if last and now - last[0] < self.SECONDS:
            last[1] += 1
            return False
        if last and last[1]:
            record.msg, record.args = f"{key[1]} (and {last[1]} more times before)", None
        if len(self.seen) > 500:
            self.seen.clear()
        self.seen[key] = [now, 0]
        return True


def _where(request: Request) -> str:
    """The route's pattern, never the real address: that can hold ids and places."""
    return f"{request.method} {getattr(request.scope.get('route'), 'path', 'unknown page')}"


async def _crash(request: Request, exc: Exception) -> JSONResponse:
    # The full trace follows this line: the web server prints it.
    code = secrets.token_hex(2).upper()
    logger.error("CRASH code=%s %s: %s", code, _where(request), type(exc).__name__)
    return JSONResponse({"detail": f"Something went wrong on our side. Try again. Code {code}"}, status_code=500)


async def _refused(request: Request, exc: HTTPException):
    if exc.status_code >= 500:
        logger.error("FAILED %s %s: %s", exc.status_code, _where(request), exc.detail)
    return await http_exception_handler(request, exc)


def watch(app: FastAPI) -> None:
    app.add_exception_handler(Exception, _crash)
    app.add_exception_handler(HTTPException, _refused)
    hold = HoldRepeats()
    for handler in logging.getLogger().handlers:
        handler.addFilter(hold)
