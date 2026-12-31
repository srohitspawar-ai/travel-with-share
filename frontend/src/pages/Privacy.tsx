import { Link } from "react-router-dom";

const UPDATED = "29 December 2026";

function H({ children }: { children: React.ReactNode }) {
  return <h2 className="font-heading mt-6 text-lg font-bold text-white">{children}</h2>;
}

/** Public privacy policy + account deletion instructions (linked from the Play Store listing). */
export default function Privacy() {
  return (
    <article className="space-y-3 pb-8 text-sm leading-relaxed text-slate-300" data-testid="privacy-page">
      <h1 className="font-heading text-2xl font-extrabold text-white">Privacy policy</h1>
      <p className="text-xs text-slate-500" data-testid="privacy-updated">Last updated {UPDATED}</p>
      <p>
        TRAVEL WITH SHARE (website and Android / iOS app) helps travellers going the same way share a ride and split the fare. This page explains what we
        collect, why, and how to delete your account.
      </p>
      <H>What we collect</H>
      <ul className="list-disc space-y-1 pl-5">
        <li><b>Account:</b> your name, email address and profile photo from your sign-in (email or Google).</li>
        <li><b>Rides you publish:</b> pickup and destination places, departure time, seats, fare details, vehicle note and optional flight/train number.</li>
        <li><b>Routes you wait for:</b> when you tap "Tell me when a ride comes", the two places and the kind of vehicle, until you tap Stop or 30 days are over. Nobody else sees them.</li>
        <li><b>Location:</b> when you tap "Use my location" or a nearby type (airport, railway station, bus stop), or open a list in Help on the road. To find places near you, that position is sent to our server and the map services below. If you have already allowed location, your rough area (about 1 km) is also used to show close places first while you type; it is remembered only on your phone. We do not track your location in the background.</li>
        <li><b>Goods tracking:</b> while a carrier has a parcel on board and this website or the app is open, the vehicle's latest place is sent to that parcel's sender. The carrier sees a notice and can stop it. Only the latest place is kept, and it is removed on delivery.</li>
        <li><b>Gender (optional, self-declared):</b> used only to offer women-only rides.</li>
        <li><b>Requests, chat messages and ratings</b> you exchange with other travellers, senders and carriers. The person you chat with can see when you have read a message. Once you have a seat on a ride, signed-in people who find that ride see your first name and the area you travel between, not your address.</li>
        <li><b>Goods:</b> carriers give a name, mobile number, truck number and photos of the vehicle, driving licence and RC. Signed-in users can see the vehicle photo and truck number. The licence and RC are seen only by the app's owner and document checkers, and by senders whose parcel the carrier has accepted, until it is delivered. Senders give a parcel photo. After the carrier accepts, they add their own number, seen by the carrier until delivery, and the receiver's name and number, seen by the carrier only while the parcel is on board. Pickup and delivery photos are seen by the sender and carrier. Parcel photos are deleted 30 days after the parcel is delivered or its trip was cancelled, unless the parcel was reported.</li>
        <li><b>Stars for hotels:</b> the stars you give to a food place in Help on the road. Others see only the average and how many people gave stars. Our team can see who gave them, to remove fake ones.</li>
        <li><b>Alert token:</b> from the installed app, or from your browser if you turn on phone alerts.</li>
        <li><b>Safety:</b> your vehicle number (seen only by a confirmed rider), anyone you block, and reports you send. To help you and keep people safe, our team can see your name, email, joining date, number of rides and parcels, active rides and parcels, rating, reports and the messages you send to support, but not your private chats. They can open the mobile number you gave for goods, and each time is recorded. They can send a message or warning, or stop an account.</li>
      </ul>
      <H>How we use it</H>
      <p>
        To match you with travellers on similar routes, show your ride to them, confirm shared rides, send alerts and keep the service
        safe. Other travellers see your display name, ride details and rating — never your email address. We do not sell your data or show ads.
      </p>
      <H>Services we use</H>
      <p>
        Sign-in (Clerk and Google sign-in), hosting and database (our hosting provider), maps, place search and road routes (Google Maps Platform, with OpenStreetMap / Nominatim and OSRM as a
        backup), and push notifications (Expo push service via Firebase / Apple). Cab bookings are made by you in the Ola, Uber or Rapido apps — we do
        not connect to them.
      </p>
      <H>Delete your account</H>
      <p data-testid="privacy-delete-instructions">
        In the app: <b>Profile → Delete my account</b>. On the website: sign in, open <Link to="/profile" className="text-sky-400 underline">My profile</Link>{" "}
        and tap <b>Delete my account</b>. This immediately cancels your open rides and requests, removes your name from past rides and messages,
        deletes your login, profile and alerts, and signs you out everywhere. Anonymous ride records may be kept for the other travellers' history.
      </p>
      <H>Contact</H>
      <p>Questions about your data: contact us through the app's listing on Google Play.</p>
    </article>
  );
}
