import asyncio
from contextlib import asynccontextmanager, suppress
from fastapi import FastAPI, APIRouter
from dotenv import load_dotenv
from pymongo.errors import PyMongoError
from starlette.middleware.cors import CORSMiddleware
from starlette.middleware.gzip import GZipMiddleware
import os
import logging
from pathlib import Path


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
from lib.db import client, ensure_indexes
from lib.failures import watch
from migrations import run_migrations

try:  # launched as `backend.server` (the default)
    from backend.clerk_auth import clerk_router, require_user  # noqa: F401
except ModuleNotFoundError:  # launched from inside backend/ as `server`
    from clerk_auth import clerk_router, require_user  # noqa: F401

from company import access_routes, admin_routes, project_routes, routes as company_routes, work_routes
from routers import account, auth_mobile, client_errors, connections, fare, food, geo, notifications, profile, push, ride_alerts, rides, safety, support, travel, goods


# Startup runs before the yield, shutdown after it. Add your own setup/teardown here.
async def prepare_database():
    while True:
        try:
            await client.admin.command("ping")
            break
        except PyMongoError as exc:  # type only: the text can hold the address
            logger.critical("DATABASE not reachable (%s). Check MONGO_URL and the network access list in Atlas", type(exc).__name__)
            await asyncio.sleep(30)
    try:
        await ensure_indexes()
        await run_migrations()
        logger.info("Server started, database is ready")
    except Exception:  # nobody waits for this task, so say it here
        logger.exception("DATABASE could not be prepared")


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.index_task = asyncio.create_task(prepare_database())  # background: a big index build must not block boot
    yield
    app.state.index_task.cancel()  # stop a build still running before its client closes
    with suppress(asyncio.CancelledError):
        await app.state.index_task
    client.close()


# Create the main app without a prefix
app = FastAPI(lifespan=lifespan)

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")


# Add your routes to the router instead of directly to app
@api_router.get("/")
async def root():
    return {"message": "Hello World"}

# Feature routers — mounted on api_router so every route stays under /api
for _r in (rides.router, ride_alerts.router, connections.router, fare.router, geo.router, notifications.router, travel.router, profile.router, auth_mobile.router, push.router, account.router, client_errors.router, safety.router, goods.router, admin_routes.router, support.router, food.router, company_routes.router, access_routes.router, work_routes.router, project_routes.router):
    api_router.include_router(_r)

app.include_router(clerk_router)  # /api/clerk/config and /api/__clerk/*

# Include the router in the main app
app.include_router(api_router)

app.add_middleware(GZipMiddleware, minimum_size=1000, compresslevel=5)
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)
watch(app)
