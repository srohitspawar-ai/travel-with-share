"""Company commands. Run from inside backend/, with the same settings as the server.

  python manage.py migrate                        run the database changes that are not done yet
  python manage.py make-ceo --email a@b.com       give one existing account the CEO role
  python manage.py seed-demo                      sample company for development (refused on a real database)
  python manage.py clear-demo                     remove the sample company again
"""

import argparse
import asyncio
import sys
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).parent / ".env")


async def _run(args) -> str:
    from company.bootstrap import make_ceo
    from company.demo import clear_demo, seed_demo
    from lib.db import ensure_indexes
    from migrations import run_migrations

    if args.command == "migrate":
        await ensure_indexes()
        return f"Done: {', '.join(await run_migrations()) or 'nothing new'}"
    if args.command == "make-ceo":
        await make_ceo(args.email)
        return f"{args.email} is CEO now"
    if args.command == "seed-demo":
        await ensure_indexes()
        await run_migrations()
        return await seed_demo()
    return await clear_demo()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("migrate")
    commands.add_parser("make-ceo").add_argument("--email", required=True)
    commands.add_parser("seed-demo")
    commands.add_parser("clear-demo")
    try:
        print(asyncio.run(_run(parser.parse_args())))
    except (LookupError, PermissionError) as exc:
        print(exc, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
