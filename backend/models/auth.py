from typing import Optional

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
    device_token: Optional[str] = None  # native FCM/APNs token (Emergent relay, optional)
    expo_token: Optional[str] = None  # ExponentPushToken[...] (Expo push service, no key needed)


class GoogleIdTokenSignIn(BaseModel):
    """Phone app signed in with YOUR OWN Google OAuth client (expo-auth-session)."""
    id_token: str


class AccountDeleted(BaseModel):
    ok: bool
    cancelled_requests: int
    website_login_removed: bool
