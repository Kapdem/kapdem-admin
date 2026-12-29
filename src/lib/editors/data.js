"use server";
import { fetchInstance } from "@/utils/fetch";

export const getMailsData = async () => {
  const response = await fetchInstance("/contact");
  return response;
};

// Birden çok maili siler. Fırlatmaz: { success, deletedCount, message }.
export const bulkDeleteMails = async (ids) => {
  if (!Array.isArray(ids) || ids.length === 0) {
    return { success: false, message: "Silinecek mail seçilmedi" };
  }
  try {
    const response = await fetchInstance(`/contact/bulk-delete`, {
      method: "POST",
      body: JSON.stringify({ ids }),
    });
    if (response?.success && typeof response.deletedCount === "number") {
      return { success: true, deletedCount: response.deletedCount };
    }
    const msg = Array.isArray(response?.message)
      ? response.message.join(" ")
      : response?.message;
    return { success: false, message: msg || "Mailler silinemedi" };
  } catch (error) {
    return { success: false, message: error?.message || "Mailler silinemedi" };
  }
};

export const deleteMail = async (id) => {
  if (!id) {
    throw new Error("Geçersiz mail kimliği");
  }

  const response = await fetchInstance(`/contact/${id}`, {
    method: "DELETE",
  });

  if (response?.statusCode && response.statusCode >= 400) {
    throw new Error(response.message || "Mail silinemedi");
  }

  return { success: true };
};
