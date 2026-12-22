"""Shared helpers for smoke scripts: Clerk test-user tokens + API calls."""
import asyncio, json, urllib.request, urllib.error, urllib.parse
from datetime import datetime, timedelta, timezone
SK=[l.split("=",1)[1].strip().strip('"') for l in open("/app/backend/.env") if l.startswith("CLERK_SECRET_KEY=")][0]
def bapi(path, body=None, method="POST"):
    r=urllib.request.Request("https://api.clerk.com/v1"+path,data=json.dumps(body).encode() if body is not None else None,method=method,headers={"Authorization":"Bearer "+SK,"Content-Type":"application/json","User-Agent":"emergent-test"})
    return json.load(urllib.request.urlopen(r))
def tok(email):
    u=bapi("/users?email_address="+urllib.parse.quote(email),method="GET")[0]
    s=bapi("/sessions",{"user_id":u["id"]}); return bapi(f"/sessions/{s['id']}/tokens",{"expires_in_seconds":900})["jwt"]
def call(m,p,t=None,b=None):
    h={"Content-Type":"application/json"}
    if t: h["Authorization"]="Bearer "+t
    r=urllib.request.Request("http://localhost:8001/api"+p,data=json.dumps(b).encode() if b is not None else None,method=m,headers=h)
    try:
        with urllib.request.urlopen(r,timeout=40) as x: return x.status,json.load(x)
    except urllib.error.HTTPError as e: return e.code,json.loads(e.read() or b"null")
