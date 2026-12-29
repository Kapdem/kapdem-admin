"use server";

import { fetchInstance } from "@/utils/fetch";

export const getAdminData = async () => {
  const response = await fetchInstance("/admin/stats");
  return response;
};

export const getEditorsData = async () => {
  const response = await fetchInstance("/admin/editors");
  return response;
};

export const getProfileData = async () => {
  const response = await fetchInstance("/auth/profile");
  return response;
};

export const getCategoriesList = async () => {
  const response = await fetchInstance("/posts/categories/list");
  return response;
};

export const getAllUsers = async () => {
  const response = await fetchInstance("/admin/users");
  return response;
};

export const getUserById = async (id) => {
  const response = await fetchInstance(`/admin/users/${id}`);
  return response;
};

export const availableAuthors = async () => {
  const response = await fetchInstance("/admin/users/available-authors");
  return response;
};

export const getTeamMembers = async () => {
  const response = await fetchInstance("/admin/team");
  return response;
};

export const getAllNewsletters = async () => {
  const response = await fetchInstance("/newsletter/all");
  return response;
};

export const deleteNewsletter = async (id) => {
  if (!id) {
    throw new Error("Geçersiz abone kimliği");
  }

  const response = await fetchInstance(`/newsletter/${id}`, {
    method: "DELETE",
  });

  if (response?.statusCode && response.statusCode >= 400) {
    throw new Error(response.message || "Abone silinemedi");
  }

  return { success: true };
};

export const getAllStats = async () => {
  const response = await fetchInstance(
    "/admin/analytics/view-stats?period=week",
  );
  return response;
};

export const getViewStats = async (period = "all") => {
  const response = await fetchInstance(
    `/admin/analytics/view-stats?period=${period}`,
  );
  return response;
};

// Günlük + yazı bazlı okunma raporu. from/to: "YYYY-MM-DD" (Türkiye saati, ikisi de dahil).
// Başarısızlıkta fırlatmaz, { success: false, message } döndürür (üretimde server action'dan
// fırlatılan hata mesajı istemciye ulaşmıyor).
export const getViewReport = async ({ from, to, postId } = {}) => {
  const params = new URLSearchParams();
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  if (postId) params.set("postId", postId);
  const qs = params.toString();
  try {
    const response = await fetchInstance(
      `/admin/analytics/view-report${qs ? `?${qs}` : ""}`,
    );
    if (!response || !Array.isArray(response.daily)) {
      return {
        success: false,
        message:
          (Array.isArray(response?.message)
            ? response.message.join(" ")
            : response?.message) || "Okunma raporu alınamadı",
      };
    }
    return response;
  } catch (error) {
    return {
      success: false,
      message: error?.message || "Okunma raporu alınamadı",
    };
  }
};

// Birden çok aboneyi kalıcı olarak siler. Fırlatmaz: { success, deletedCount, message }.
export const bulkDeleteNewsletters = async (ids) => {
  if (!Array.isArray(ids) || ids.length === 0) {
    return { success: false, message: "Silinecek abone seçilmedi" };
  }
  try {
    const response = await fetchInstance(`/newsletter/bulk-delete`, {
      method: "POST",
      body: JSON.stringify({ ids }),
    });
    if (response?.success && typeof response.deletedCount === "number") {
      return { success: true, deletedCount: response.deletedCount };
    }
    const msg = Array.isArray(response?.message)
      ? response.message.join(" ")
      : response?.message;
    return { success: false, message: msg || "Aboneler silinemedi" };
  } catch (error) {
    return { success: false, message: error?.message || "Aboneler silinemedi" };
  }
};
