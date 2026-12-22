from pydantic import BaseModel


class SessionExchange(BaseModel):
    session_id: str


class AuthUser(BaseModel):
    user_id: str
    email: str | None = None
    name: str | None = None
    picture: str | None = None


class SessionResult(BaseModel):
    session_token: str
    user: AuthUser


class PushRegistration(BaseModel):
    platform: str  # "android" | "ios"
    device_token: str


class AccountDeleted(BaseModel):
    ok: bool
    cancelled_requests: int
    website_login_removed: bool
