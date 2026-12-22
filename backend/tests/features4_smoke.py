"""Women-only, ratings, booked-fare recalculation, public share link. Cleans up after itself."""
import sys; sys.path.insert(0, "/app/backend")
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
R,A=tok("rohit+clerk_test@example.com"),tok("asha+clerk_test@example.com")
print("profiles", call("PUT","/me/profile",A,{"gender":"female"})[1]["gender"], call("PUT","/me/profile",R,{"gender":"male"})[1]["gender"])
dep=(datetime.now(timezone.utc)+timedelta(hours=4)).isoformat()
def ride(t,name,part,mode,lat,lng,**kw):
    b={"owner_name":name,"participation":part,"mode":mode,"seats_total":kw.pop("seats",1),"departure_at":dep,
       "pickup":{"label":"KIA","place_type":"airport","point":{"lat":lat,"lng":lng}},"destination":{"label":"MG Road","place_type":"office","point":{"lat":12.9756,"lng":77.6050}},
       "preferences":{"dest_radius_m":3000,"pickup_radius_m":1500,"max_detour_km":5,"time_window_min":60}, **kw}
    return call("POST","/rides",t,b)
print("male women-only broadcast ->", ride(R,"Rohit","will_book","uber",13.1986,77.7066,estimated_fare=700,women_only=True)[0])
s,aw=ride(A,"Asha","join","none",13.1990,77.7090,women_only=True); print("Asha women-only join",s,aw["women_only"])
s,o=call("GET","/rides/open",R); print("Rohit sees women-only ride?", any(x["id"]==aw["id"] for x in o))
print("Rohit GET women-only ride ->", call("GET",f"/rides/{aw['id']}",R)[0])
print("Rohit interest in women-only ->", call("POST","/connections/interest",R,{"to_ride_id":aw["id"],"owner_name":"Rohit"})[0])
s,rp=ride(R,"Rohit","will_book","uber",13.1986,77.7066,seats=3,estimated_fare=738)
s,m=call("GET",f"/rides/{rp['id']}/matches",R); print("Rohit matches include women-only Asha?", any(x["ride"]["id"]==aw["id"] for x in m))
s,aj=ride(A,"Asha","join","none",13.1991,77.7091)
s,c=call("POST","/connections",A,{"from_ride_id":aj["id"],"to_ride_id":rp["id"]}); cid=c["id"]
call("POST",f"/connections/{cid}/accept",R)
call("POST",f"/connections/{cid}/pickup",R,{"place":{"label":"T1 Pillar 7","place_type":"airport","point":{"lat":13.1989,"lng":77.7068}}}); call("POST",f"/connections/{cid}/pickup/agree",A)
f={"input":{"mode":"uber","trip_distance_km":35,"booked_fare":738,"split_method":"equal","passengers":[{"name":"Rohit","distance_km":35},{"name":"Asha","distance_km":35}]}}
print("rate before confirm ->", call("POST",f"/connections/{cid}/rating",A,{"stars":5})[0])
call("POST",f"/connections/{cid}/fare",R,f); s,cc=call("POST",f"/connections/{cid}/fare/agree",A); print("status",cc["status"],"estimate total",cc["fare_proposal"]["result"]["total"])
s,bk=call("POST",f"/rides/{rp['id']}/booked",R,{"mode":"uber","booked_fare":820}); s,cc=call("GET",f"/connections/{cid}",A)
fp=cc["fare_proposal"]; print("after booking: total",fp["result"]["total"],"prev",fp["previous_total"],"auto",fp["auto_updated"],"estimate?",fp["input"]["fare_is_estimate"],"shares",[x["total"] for x in fp["result"]["shares"]])
print("rate A->R", call("POST",f"/connections/{cid}/rating",A,{"stars":5,"comment":"On time, friendly"})[0], "again ->", call("POST",f"/connections/{cid}/rating",A,{"stars":4})[0])
print("rate R->A", call("POST",f"/connections/{cid}/rating",R,{"stars":4})[0])
s,ub=bapi("/users?email_address="+urllib.parse.quote("rohit+clerk_test@example.com"),method="GET")[0]["id"],None
print("Rohit rating summary", call("GET",f"/users/{s}/rating",A)[1])
s,pub=call("GET",f"/rides/{rp['id']}/public"); print("public (no auth)",s,pub["participation"],pub["fare_label"],pub["owner_rating"],pub["owner_rating_count"], "owner_id leaked?", "owner_id" in pub)
s,opn=call("GET","/rides/open",A); print("open ride rating attached:",[(x["owner_name"],x["owner_rating"]) for x in opn][:2])
from lib.db import db
async def clean():
    for k in ("rides","connections","messages","notifications","ratings"): await db[k].delete_many({})
asyncio.run(clean()); print("cleaned")
