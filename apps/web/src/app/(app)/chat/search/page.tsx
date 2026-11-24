import { Suspense } from "react";
import { SearchView } from "@/components/chat/search-view";

export default function SearchPage() {
  return (
    <Suspense>
      <SearchView />
    </Suspense>
  );
}
