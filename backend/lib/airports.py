"""Indian passenger airports, kept in the app so finding one never depends on a map server.

Data: OurAirports (public domain), airports in India with scheduled flights, December 2026.
"""

import re
from typing import Optional

from lib.geo import haversine_km

NEARBY_KM = 250

# (code, name, city, lat, lng, other names)
AIRPORTS = [
    ('AGR', 'Agra Airport', 'Agra', 27.15798, 77.96103, 'kheria airport  pandit deen dayal upadhyay airport  raf agra'),
    ('AGX', 'Agatti Airport', 'Agatti', 10.8237, 72.176, ''),
    ('AHA', 'Maa Mahamaya Airport', 'Ambikapur', 22.98753, 83.19612, 'ambikapur  darima'),
    ('AIP', 'Adampur Airport', 'Adampur', 31.4338, 75.7588, 'adampur air force station'),
    ('AJL', 'Lengpui Airport', 'Aizawl', 23.8406, 92.6197, ''),
    ('AMD', 'Sardar Vallabh Patel International Airport', 'Ahmedabad', 23.0772, 72.6347, 'gandhinagar air force station'),
    ('ATQ', 'Sri Guru Ram Das Ji International Airport', 'Amritsar', 31.7096, 74.7973, 'amritsar air force station'),
    ('AVR', 'Amravati Airport', 'Amravati', 20.81461, 77.71776, ''),
    ('AYJ', 'Maharshi Valmiki International Airport', 'Faizabad', 26.74774, 82.16366, 'maharishi valmiki international'),
    ('BBI', 'Biju Patnaik International Airport', 'Bhubaneswar', 20.25102, 85.81475, ''),
    ('BDQ', 'Vadodara International Airport', 'Vadodara', 22.3362, 73.2263, 'civil airport harni'),
    ('BEK', 'Bareilly Air Force Station', 'Bareilly', 28.4221, 79.4508, 'trishul air base'),
    ('BHJ', 'Bhuj Airport', 'Bhuj', 23.2878, 69.6702, 'bhuj rudra mata air force station  shyamji krishna verma  bhuj airport'),
    ('BHO', 'Raja Bhoj International Airport', 'Bhopal', 23.2875, 77.3374, ''),
    ('BHU', 'Bhavnagar Airport', 'Bhavnagar', 21.7522, 72.1852, ''),
    ('BLR', 'Kempegowda International Airport Bengaluru', 'Bengaluru', 13.1979, 77.7063, 'bangalore'),
    ('BOM', 'Chhatrapati Shivaji Maharaj International Airport', 'Mumbai', 19.0887, 72.8679, 'bombay  sahar international airport'),
    ('CCJ', 'Calicut International Airport', 'Calicut', 11.136, 75.95515, ''),
    ('CCU', 'Netaji Subhash Chandra Bose International Airport', 'Kolkata', 22.65401, 88.44765, 'calcutta  kolkatta  dum dum air force station'),
    ('CDP', 'Kadapa Airport', 'Kadapa', 14.51315, 78.76918, 'cuddapah'),
    ('CJB', 'Coimbatore International Airport', 'Coimbatore', 11.03, 77.0434, ''),
    ('CNN', 'Kannur International Airport', 'Kannur', 11.91634, 75.54498, ''),
    ('COK', 'Cochin International Airport', 'Kochi', 10.15105, 76.40084, 'cochin'),
    ('DBR', 'Darbhanga Airport', 'Darbhanga', 26.1928, 85.9169, ''),
    ('DED', 'Dehradun Jolly Grant Airport', 'Dehradun', 30.18924, 78.17665, 'jauligrant  jolly grant'),
    ('DEL', 'Indira Gandhi International Airport', 'New Delhi', 28.55563, 77.09519, 'palam air force station'),
    ('DGH', 'Deoghar Airport', 'Deoghar', 24.44684, 86.70495, ''),
    ('DHM', 'Kangra Airport', 'Kangra', 32.1649, 76.26302, 'dharamshala  gaggal'),
    ('DIB', 'Dibrugarh Airport', 'Dibrugarh', 27.4839, 95.0169, 'mohanbari air force station'),
    ('DIU', 'Diu Airport', 'Diu', 20.71419, 70.92185, 'va1p'),
    ('DMU', 'Dimapur Airport', 'Dimapur', 25.8839, 93.7711, ''),
    ('DXN', 'Noida International Airport', 'Gautam Buddha Nagar', 28.17987, 77.61184, 'jewar delhi ncr'),
    ('GAU', 'Lokpriya Gopinath Bordoloi International Airport', 'Guwahati', 26.10665, 91.58523, 'borjhar airport  mountain shadow air force station'),
    ('GAY', 'Gaya Airport', 'Gaya', 24.7443, 84.9512, ''),
    ('GBI', 'Kalaburagi Airport', 'Kalaburagi', 17.30815, 76.96525, 'gulbarga'),
    ('GDB', 'Gondia Airport', 'Gondia', 21.52682, 80.29035, 'birsi'),
    ('GOI', 'Goa Dabolim International Airport', 'Vasco da Gama', 15.38006, 73.83333, 'goa airport  dabolim navy airbase  दाबोळी विमानतळ'),
    ('GOP', 'Gorakhpur Airport', 'Gorakhpur', 26.7397, 83.4497, 'gorakhpur air force station'),
    ('GOX', 'Manohar International Airport', 'Mopa', 15.74426, 73.86062, 'goa north goa mopa international'),
    ('GWL', 'Gwalior Airport', 'Gwalior', 26.2933, 78.2278, 'maharajpur air force station'),
    ('HBX', 'Hubballi Airport', 'Hubballi', 15.36108, 75.0821, 'hubli  vahb'),
    ('HDO', 'Hindon Airport', 'Ghaziabad', 28.7077, 77.3589, ''),
    ('HGI', 'Itanagar Donyi Polo Hollongi Airport', 'Hollongi', 26.96683, 93.63879, ''),
    ('HJR', 'Khajuraho Airport', 'Khajuraho', 24.8172, 79.9186, 'vakj'),
    ('HSR', 'Rajkot International Airport', 'Rajkot', 22.37882, 71.03939, 'hirasar airport'),
    ('HSS', 'Maharaja Agrasen International Airport', 'Hisar', 29.18606, 75.74142, 'hisar'),
    ('HWR', 'Halwara International Airport', 'Halwara', 30.7485, 75.6298, 'ludhiana international airport  halwara air force station'),
    ('HYD', 'Rajiv Gandhi International Airport', 'Hyderabad', 17.23132, 78.42986, 'shamshabad  hyderabad'),
    ('IDR', 'Devi Ahilya Bai Holkar International Airport', 'Indore', 22.7214, 75.80051, ''),
    ('IMF', 'Bir Tikendrajit International Airport', 'Imphal', 24.76, 93.8967, 'imphal'),
    ('ISK', 'Nashik International Airport', 'Nashik', 20.1191, 73.9129, 'va35'),
    ('IXA', 'Agartala - Maharaja Bir Bikram Airport', 'Agartala', 23.887, 91.2404, 'singerbhil airport  agartala air force station'),
    ('IXB', 'Bagdogra Airport', 'Siliguri', 26.6812, 88.3286, 'bagdogra air force station'),
    ('IXC', 'Shaheed Bhagat Singh International Airport', 'Chandigarh', 30.6735, 76.7885, 'chandigarh air force station'),
    ('IXD', 'Prayagraj Airport', 'Allahabad', 25.4401, 81.7339, 'vial  allahabad bamrauli airport  bamrauli air force station'),
    ('IXE', 'Mangaluru International Airport', 'Mangaluru', 12.95471, 74.88681, 'bajpe airport'),
    ('IXG', 'Belagavi Airport', 'Belgaum', 15.8593, 74.6183, 'vabm'),
    ('IXI', 'Lilabari North Lakhimpur Airport', 'Lilabari', 27.29568, 94.09727, ''),
    ('IXJ', 'Jammu Airport', 'Jammu', 32.68885, 74.83815, 'satwari airport'),
    ('IXK', 'Keshod Airport', 'Keshod', 21.3171, 70.2704, ''),
    ('IXL', 'Leh Kushok Bakula Rimpochee Airport', 'Leh', 34.1359, 77.5465, 'leh air force station'),
    ('IXM', 'Madurai Airport', 'Madurai', 9.83451, 78.0934, 'madurai air force station'),
    ('IXP', 'Pathankot Airport', 'Pathankot', 32.23361, 75.63444, ''),
    ('IXR', 'Birsa Munda Airport', 'Ranchi', 23.3143, 85.3217, ''),
    ('IXS', 'Silchar Airport', 'Silchar', 24.9129, 92.9787, 'kumbhigram air force station'),
    ('IXU', 'Aurangabad Airport', 'Aurangabad', 19.86287, 75.39631, 'chhatrapati sambhajinagar chikkalthana airport  chhatrapati sambhajinagar'),
    ('IXY', 'Kandla Airport', 'Kandla', 23.1127, 70.1003, ''),
    ('IXZ', 'Veer Savarkar International Airport', 'Port Blair', 11.64019, 92.72902, 'port blair airport  port blair air force station'),
    ('JAI', 'Jaipur International Airport', 'Jaipur', 26.8242, 75.8122, ''),
    ('JDH', 'Jodhpur Airport', 'Jodhpur', 26.2511, 73.0489, 'jodhpur air force station'),
    ('JGA', 'Jamnagar Airport', 'Jamnagar', 22.4655, 70.0126, 'jamnagar air force station'),
    ('JGB', 'Jagdalpur Airport', 'Jagdalpur', 19.0743, 82.0368, ''),
    ('JLG', 'Jalgaon Airport', 'Jalgaon', 20.96268, 75.62749, 'va47'),
    ('JLR', 'Jabalpur Airport', 'Jabalpur', 23.1778, 80.052, ''),
    ('JRG', 'Jharsuguda Airport', 'Jharsuguda', 21.9135, 84.0504, ''),
    ('JRH', 'Jorhat Airport', 'Jorhat', 26.73046, 94.17542, 'rowriah airport  jorhat air force station'),
    ('JSA', 'Jaisalmer Airport', 'Jaisalmer', 26.8887, 70.865, 'jaisalmer air force station'),
    ('KJB', 'Kurnool Airport', 'Orvakal', 15.71629, 78.16923, 'orvakal'),
    ('KLH', 'Kolhapur Airport', 'Kolhapur', 16.6647, 74.2894, ''),
    ('KNU', 'Kanpur Airport', 'Kanpur', 26.4043, 80.4101, 'vecx (iaf stn)  vicx  ganesh shankar vidyarthi airport  chakeri air force station'),
    ('KQH', 'Kishangarh Airport Ajmer', 'Ajmer', 26.59101, 74.81296, ''),
    ('KUU', 'Kullu Manali Airport', 'Bhuntar', 31.8767, 77.1544, ''),
    ('LKO', 'Chaudhary Charan Singh International Airport', 'Lucknow', 26.7606, 80.8893, 'amausi international airport'),
    ('LTU', 'Murod Kond Airport', 'Latur', 18.4115, 76.4647, ''),
    ('MAA', 'Chennai International Airport', 'Chennai', 12.99001, 80.1693, 'madras'),
    ('MYQ', 'Mysore Airport', 'Mysore', 12.22975, 76.65368, 'mysuru  mandakalli airport'),
    ('MZS', 'Moradabad Airport', 'Moradabad', 28.81746, 78.92187, ''),
    ('NAG', 'Dr. Babasaheb Ambedkar International Airport', 'Nagpur', 21.0922, 79.0472, 'sonegaon airport  sonegaon air force station'),
    ('NDC', 'Nanded Airport', 'Nanded', 19.1833, 77.3167, ''),
    ('NMI', 'Navi Mumbai International Airport', 'Navi Mumbai', 18.9846, 73.06525, 'd. b. patil  new airport'),
    ('PAB', 'Bilaspur Airport', 'Bilaspur', 21.9884, 82.111, 'vabi'),
    ('PAT', 'Jay Prakash Narayan Airport', 'Patna', 25.5913, 85.088, 'lok nayah jayprakash'),
    ('PBD', 'Porbandar Airport', 'Porbandar', 21.64952, 69.65641, ''),
    ('PGH', 'Pantnagar Airport', 'Pantnagar', 29.0334, 79.4737, 'panthnagar'),
    ('PNQ', 'Pune International Airport', 'Pune', 18.5821, 73.9197, 'lohegaon airport  lohegaon air force station'),
    ('PNY', 'Pondicherry Airport', 'Puducherry', 11.968, 79.812, ''),
    ('RDP', 'Kazi Nazrul Islam Airport', 'Durgapur', 23.6225, 87.243, 'andal airport  durgapur airport'),
    ('REW', 'Rewa Airport, Chorhata, REWA', 'Rewa', 24.5034, 81.2203, ''),
    ('RJA', 'Rajahmundry Airport', 'Madhurapudi', 17.1058, 81.8132, ''),
    ('RPR', 'Swami Vivekananda Airport', 'Raipur', 21.1804, 81.7388, 'varp  mana airport  raipur airport'),
    ('SAG', 'Shirdi International Airport', 'Kakadi', 19.68921, 74.37365, 'ahmednagar  saibaba'),
    ('SDW', 'Sindhudurg Airport', 'Chipi', 16.00255, 73.52985, 'va85'),
    ('SHL', 'Shillong Airport', 'Shillong', 25.7036, 91.9787, 'barapani airport  barapani air force station  umroi airport'),
    ('STV', 'Surat International Airport', 'Surat', 21.11553, 72.74325, ''),
    ('SXR', 'Srinagar International Airport', 'Srinagar', 33.9871, 74.7742, 'srinagar air force station'),
    ('TCR', 'Tuticorin Airport', 'Vagaikulam', 8.72424, 78.0258, 'vo80  tuticorin southwest airport  thoothukudi'),
    ('TEZ', 'Tezpur Airport', 'Tezpur', 26.7091, 92.7847, 'salonibari airport  tezpur air force station'),
    ('TIR', 'Tirupati International Airport', 'Tirupati', 13.63199, 79.53987, ''),
    ('TRV', 'Thiruvananthapuram International Airport', 'Thiruvananthapuram', 8.48189, 76.92003, 'thiruvananthapuram international airport  trivandrum air force station'),
    ('TRZ', 'Tiruchirappalli International Airport', 'Tiruchirappalli', 10.76291, 78.71774, 'trichy  trichinopoly  raf kajamalai'),
    ('UDR', 'Maharana Pratap Airport', 'Udaipur', 24.6177, 73.8961, 'dabok airport'),
    ('UKE', 'Utkela Airport', 'Bhawanipatna', 20.09778, 83.18333, ''),
    ('VGA', 'Vijayawada International Airport', 'Vijayawada', 16.53001, 80.80489, ''),
    ('VNS', 'Lal Bahadur Shastri International Airport', 'Varanasi', 25.45217, 82.86255, 'vibn  babatpur airport  varanasi airport'),
    ('VSV', 'Shravasti Airport', 'Shravasti', 27.49973, 82.03293, ''),
    ('VTZ', 'Alluri Sitarama Raju International Airport (Vizag)', 'Visakhapatnam', 17.97151, 83.50362, 'vizag  visakhapatnam'),
]


def _place(a: tuple) -> dict:
    code, name, city, lat, lng, _ = a
    label = f"{name} ({code})"
    return {"label": label if not city or city.lower() in name.lower() else f"{label}, {city}", "name": label, "lat": lat, "lng": lng, "place_type": "airport"}


def _words(text: str) -> list[str]:
    return re.findall(r"[a-z0-9]+", text.lower())


def nearest(lat: float, lng: float, limit: int = 5) -> list[dict]:
    """Closest airports first. Always at least one, however far."""
    ranked = sorted(((haversine_km((lng, lat), (a[4], a[3])), a) for a in AIRPORTS), key=lambda x: x[0])
    return [{**_place(a), "distance_km": round(km, 1)} for i, (km, a) in enumerate(ranked[:limit]) if i == 0 or km <= NEARBY_KM]


def search(q: str, near: Optional[tuple[float, float]] = None, limit: int = 3) -> list[dict]:
    """Airports whose name, city or code starts with every typed word. `near` is (lng, lat)."""
    typed = _words(q)
    if not typed:
        return []
    hits = []
    for a in AIRPORTS:
        words = _words(f"{a[0]} {a[1]} {a[2]} {a[5]}")
        if all(any(w.startswith(t) for w in words) for t in typed):
            in_city = any(w.startswith(t) for t in typed for w in _words(a[2]))
            hits.append((not in_city, haversine_km(near, (a[4], a[3])) if near else 0, a[2], a))
    hits.sort(key=lambda h: h[:3])
    if near and all("airport".startswith(t) for t in typed):  # just "airport": the closest ones
        hits.sort(key=lambda h: h[1])
    return [_place(h[3]) for h in hits[:limit]]


def asks_for_airport(q: str) -> bool:
    typed = _words(q)
    return any(len(t) >= 3 and "airport".startswith(t) for t in typed) or q.strip().upper() in {a[0] for a in AIRPORTS}


def add_airports(q: str, places: list[dict], near: Optional[tuple[float, float]] = None, limit: int = 8) -> list[dict]:
    """Search results with matching airports: on top when one was asked for, else at the end."""
    air = search(q, near)
    rest = [p for p in places if not (p["place_type"] == "airport" and any(haversine_km((p["lng"], p["lat"]), (a["lng"], a["lat"])) < 4 for a in air))]
    return (air + rest)[:limit] if asks_for_airport(q) else rest[: limit - len(air)] + air
