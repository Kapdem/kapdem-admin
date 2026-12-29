import { getAllNewsletters } from "@/lib/admin/data";
import React from "react";
import SubscribersTable, { type NewsletterSubscriber } from "./SubscribersTable";

export default async function page() {
  const res = await getAllNewsletters();
  const subscribers: NewsletterSubscriber[] = Array.isArray(res) ? res : [];
  const loadError = Array.isArray(res)
    ? null
    : (Array.isArray(res?.message) ? res.message.join(" ") : res?.message) ||
      "Abone listesi alınamadı";

  return (
    <div className="container mx-auto p-6">
      {loadError && (
        <div className="mb-4 p-3 rounded-md bg-red-50 border border-red-200 text-sm text-red-700">
          {loadError}
        </div>
      )}
      <SubscribersTable subscribers={subscribers} />
    </div>
  );
}
