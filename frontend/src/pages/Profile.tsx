import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, LifeBuoy } from "lucide-react";
import BlockedList from "@/components/BlockedList";
import DeleteAccountCard from "@/components/DeleteAccountCard";
import ProfileCard from "@/components/ProfileCard";
import ReviewsButton from "@/components/Reviews";
import { apiGet } from "@/lib/api";
import type { ReviewList } from "@/lib/types";

export default function Profile() {
  const reviews = useQuery({ queryKey: ["reviews", "/me/reviews"], queryFn: () => apiGet<ReviewList>("/me/reviews") });
  return (
    <div className="space-y-4" data-testid="profile-page">
      <h1 className="font-heading text-2xl font-extrabold text-white">My profile</h1>
      {reviews.data?.average != null && (
        <p className="flex items-center gap-2 text-sm text-slate-300">
          Your rating: <ReviewsButton path="/me/reviews" average={reviews.data.average} count={reviews.data.count} name="you" testId="profile-reviews" />
        </p>
      )}
      <Link to="/contact-support" data-testid="profile-contact" className="flex min-h-16 items-center gap-4 rounded-2xl border border-slate-800 bg-[#111827] px-4 py-3 transition-colors hover:border-slate-600">
        <LifeBuoy className="size-7 shrink-0 text-sky-400" />
        <span className="min-w-0 flex-1"><b className="block text-white">Contact support</b><span className="block text-sm text-slate-300">Tell us your problem</span></span>
        <ChevronRight className="size-5 shrink-0 text-slate-400" />
      </Link>
      <ProfileCard />
      <BlockedList />
      <DeleteAccountCard />
    </div>
  );
}
