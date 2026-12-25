import { useQuery } from "@tanstack/react-query";
import { MyUpi } from "@/components/Pay";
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
      <MyUpi />
      <ProfileCard />
      <BlockedList />
      <DeleteAccountCard />
    </div>
  );
}
