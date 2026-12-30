import {
  LockKeyhole,
  BookOpen,
  Star,
  Check,
  ThumbsUp,
  Target,
  Zap,
  Diamond,
  TriangleAlert,
  CircleAlert,
  X,
} from "lucide-react";
import { labels, type Rating } from "../lib/ratings";
const icons = {
  forced: LockKeyhole,
  "9": Diamond,
  "8": Zap,
  "7": Star,
  "6": ThumbsUp,
  "5": Check,
  "4": BookOpen,
  "3": TriangleAlert,
  "2b": Target,
  "2": CircleAlert,
  "1": X,
};
export function RatingBadge({ rating }: { rating?: Rating }) {
  if (!rating) return null;
  const Icon = icons[rating];
  return (
    <span
      className="rating"
      data-rating={rating}
      title={labels[rating]}
      aria-label={labels[rating]}
      role="img"
    >
      <Icon size={12} strokeWidth={2.7} />
    </span>
  );
}
