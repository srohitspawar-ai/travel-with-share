"""Ride participation modes end-to-end (planned / booked / join / own car). Cleans up after itself."""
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
def call(m,p,t,b=None):
    r=urllib.request.Request("http://localhost:8001/api"+p,data=json.dumps(b).encode() if b is not None else None,method=m,headers={"Authorization":"Bearer "+t,"Content-Type":"application/json"})
    try:
        with urllib.request.urlopen(r,timeout=40) as x: return x.status,json.load(x)
    except urllib.error.HTTPError as e: return e.code,json.loads(e.read() or b"null")
R,A,V=tok("rohit+clerk_test@example.com"),tok("asha+clerk_test@example.com"),tok("vikram+clerk_test@example.com")
dep=(datetime.now(timezone.utc)+timedelta(hours=4)).isoformat()
def ride(t,name,part,mode,lat,lng,**kw):
    b={"owner_name":name,"participation":part,"mode":mode,"seats_total":kw.get("seats",1),"departure_at":dep,
       "pickup":{"label":"KIA","place_type":"airport","point":{"lat":lat,"lng":lng}},"destination":{"label":"MG Road","place_type":"office","point":{"lat":12.9756,"lng":77.6050}},
       "preferences":{"dest_radius_m":3000,"pickup_radius_m":1500,"max_detour_km":5,"time_window_min":60}}
    b.update({k:v for k,v in kw.items() if k!="seats"}); return call("POST","/rides",t,b)
s,est=call("GET","/fare/estimate?distance_km=35.9&duration_min=55&provider=uber",R); print("estimate",s,est.get("estimated_fare"))
s,x=ride(R,"Rohit","will_book","uber",13.1986,77.7066); print("will_book w/o estimate ->",s)
s,rp=ride(R,"Rohit","will_book","uber",13.1986,77.7066,seats=3,estimated_fare=est["estimated_fare"]); print("Rohit planned",s,rp["participation"])
s,aj=ride(A,"Asha","join","none",13.1990,77.7090,seats=2); print("Asha join",s)
s,vj=ride(V,"Vikram","join","none",13.1980,77.7080); 
s,m=call("GET",f"/rides/{aj['id']}/matches",A); print("Asha(join) matches:",[(x["ride"]["owner_name"],x["ride"]["participation"]) for x in m])
print("join->join request ->",call("POST","/connections",A,{"from_ride_id":aj["id"],"to_ride_id":vj["id"]})[0])
s,o=call("GET","/rides/open?kind=joiners",R); print("Rohit search joiners:",sorted(x["owner_name"] for x in o))
# Interest without own ride: Vikram taps "I'm interested" on Rohit's planned cab
s,cv=call("POST","/connections/interest",V,{"to_ride_id":rp["id"],"owner_name":"Vikram","message":"Lets go together"}); print("interest (auto join ride)",s,cv.get("from_ride",{}).get("participation"))
s,c=call("POST","/connections",A,{"from_ride_id":aj["id"],"to_ride_id":rp["id"]}); print("Asha->Rohit",s)
call("POST",f"/connections/{c['id']}/accept",R)
fare={"input":{"mode":"uber","trip_distance_km":36,"booked_fare":est["estimated_fare"],"split_method":"distance","passengers":[{"name":"Rohit","distance_km":36},{"name":"Asha","distance_km":35}]}}
s,c2=call("POST",f"/connections/{c['id']}/fare",R,fare); r=c2["fare_proposal"]["result"]; print("fare",s,"estimate flag:",c2["fare_proposal"]["input"]["fare_is_estimate"],"|",r["base_source"],"| booker is host:",c2["booker_id"]==rp["owner_id"])
s,c3=call("POST",f"/connections/{c['id']}/fare/agree",A); print("fare agreed, status (needs pickup):",c3["status"])
s,c4=call("POST",f"/connections/{c['id']}/pickup",A,{"place":{"label":"KIA T1 Pillar 7","place_type":"airport","point":{"lat":13.1989,"lng":77.7068}}}); print("pickup proposed",s)
s,c5=call("POST",f"/connections/{c['id']}/pickup/agree",R); print("pickup agreed ->",c5["status"],"party",c5["party_size"])
s,rr=call("GET",f"/rides/{rp['id']}",R); print("Rohit ride after confirm:",rr["participation"],"seats",rr["seats_available"],"/",rr["seats_total"])
s,aa=call("GET",f"/rides/{aj['id']}",A); print("Asha ride:",aa["status"],aa["seats_available"])
s,bk=call("POST",f"/rides/{rp['id']}/booked",R,{"mode":"uber","booked_fare":890}); print("mark booked",s,bk["participation"],bk["booked_fare"])
s,cc=call("GET",f"/connections/{c['id']}",A); print("connection sees host:",cc["to_ride"]["participation"])
s,cx=call("POST",f"/connections/{c['id']}/cancel",A); s,rr=call("GET",f"/rides/{rp['id']}",R); s,aa=call("GET",f"/rides/{aj['id']}",A); print("after cancel: Rohit seats",rr["seats_available"],"Asha",aa["status"],aa["seats_available"])
# two planners choose booker
s,ap=ride(A,"Asha","will_book","undecided",13.1990,77.7090,estimated_fare=800)
s,c=call("POST","/connections",A,{"from_ride_id":ap["id"],"to_ride_id":rp["id"]}); print("booked<->will_book",s)
s,vo=ride(V,"Vikram","own_car","own_car",13.1980,77.7080,fuel_cost_per_km=8)
print("own_car->booked ->",call("POST","/connections",V,{"from_ride_id":vo["id"],"to_ride_id":rp["id"]})[0])
from lib.db import db
async def clean():
    for k in ("rides","connections","messages","notifications"): await db[k].delete_many({})
asyncio.run(clean()); print("cleaned")
