"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "react-toastify";
import Swal from "sweetalert2";
import { ChevronLeft, ChevronRight, Search, Trash2, X } from "lucide-react";
import { bulkDeleteNewsletters, deleteNewsletter } from "@/lib/admin/data";

export type NewsletterSubscriber = {
  _id: string;
  email: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

type Props = { subscribers: NewsletterSubscriber[] };

const PAGE_SIZE = 100;
const CHUNK = 1000;

const istanbulDay = (iso: string) =>
  iso
    ? new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(
        new Date(iso),
      )
    : "";

const formatDate = (iso: string) =>
  iso
    ? new Date(iso).toLocaleString("tr-TR", {
        timeZone: "Europe/Istanbul",
        year: "numeric",
        month: "long",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "-";

export default function SubscribersTable({ subscribers }: Props) {
  // En yeni kayıt üstte: spam dalgaları bir arada görünür.
  const [items, setItems] = useState<NewsletterSubscriber[]>(() =>
    [...subscribers].sort((a, b) =>
      (b.createdAt || "").localeCompare(a.createdAt || ""),
    ),
  );
  const [query, setQuery] = useState("");
  const [fromDay, setFromDay] = useState("");
  const [toDay, setToDay] = useState("");
  const [status, setStatus] = useState<"all" | "active" | "passive">("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const headerCheckbox = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("tr-TR");
    return items.filter((s) => {
      if (q && !(s.email || "").toLocaleLowerCase("tr-TR").includes(q))
        return false;
      if (status === "active" && !s.isActive) return false;
      if (status === "passive" && s.isActive) return false;
      if (fromDay || toDay) {
        const day = istanbulDay(s.createdAt);
        if (fromDay && day < fromDay) return false;
        if (toDay && day > toDay) return false;
      }
      return true;
    });
  }, [items, query, status, fromDay, toDay]);

  const hasFilter = !!(query.trim() || fromDay || toDay || status !== "all");
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageItems = filtered.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  // Filtre değişince sayfa başına dön.
  useEffect(() => setPage(1), [query, status, fromDay, toDay]);

  const selectedInFilter = filtered.filter((s) => selected.has(s._id)).length;
  const allFilteredSelected =
    filtered.length > 0 && selectedInFilter === filtered.length;

  useEffect(() => {
    if (headerCheckbox.current) {
      headerCheckbox.current.indeterminate =
        selectedInFilter > 0 && !allFilteredSelected;
    }
  }, [selectedInFilter, allFilteredSelected]);

  const toggleOne = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // Başlıktaki kutu: filtreye uyan (tüm sayfalardaki) kayıtları seçer / bırakır.
  const toggleAllFiltered = () =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) filtered.forEach((s) => next.delete(s._id));
      else filtered.forEach((s) => next.add(s._id));
      return next;
    });

  const removeLocally = (ids: Set<string>) => {
    setItems((prev) => prev.filter((s) => !ids.has(s._id)));
    setSelected((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.delete(id));
      return next;
    });
  };

  const handleBulkDelete = async () => {
    const ids = items.filter((s) => selected.has(s._id)).map((s) => s._id);
    if (ids.length === 0) return;

    const result = await Swal.fire({
      title: `${ids.length} abone silinsin mi?`,
      text: "Seçili abonelerin tamamı kalıcı olarak silinecek. Bu işlem geri alınamaz.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#d33",
      cancelButtonColor: "#3085d6",
      confirmButtonText: `Evet, ${ids.length} aboneyi sil`,
      cancelButtonText: "Vazgeç",
    });
    if (!result.isConfirmed) return;

    setBusy(true);
    let deleted = 0;
    const done = new Set<string>();
    try {
      for (let i = 0; i < ids.length; i += CHUNK) {
        const chunk = ids.slice(i, i + CHUNK);
        const res = await bulkDeleteNewsletters(chunk);
        if (!res?.success) throw new Error(res?.message || "Aboneler silinemedi");
        deleted += res.deletedCount ?? 0;
        chunk.forEach((id) => done.add(id));
      }
      toast.success(`${deleted} abone silindi`);
    } catch (error: any) {
      toast.error(
        (deleted > 0 ? `${deleted} abone silindi, kalanlar silinemedi: ` : "") +
          (error?.message || "Aboneler silinemedi"),
      );
    } finally {
      if (done.size > 0) removeLocally(done);
      setBusy(false);
    }
  };

  const handleDeleteOne = async (s: NewsletterSubscriber) => {
    const result = await Swal.fire({
      title: "Emin misiniz?",
      text: `"${s.email}" abonesi silinecek. Bu işlem geri alınamaz.`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#d33",
      cancelButtonColor: "#3085d6",
      confirmButtonText: "Evet, sil!",
      cancelButtonText: "Vazgeç",
    });
    if (!result.isConfirmed) return;

    setDeletingId(s._id);
    try {
      await deleteNewsletter(s._id);
      removeLocally(new Set([s._id]));
      toast.success("Abone silindi");
    } catch (error: any) {
      toast.error(error?.message || "Abone silinemedi");
    } finally {
      setDeletingId(null);
    }
  };

  const clearFilters = () => {
    setQuery("");
    setFromDay("");
    setToDay("");
    setStatus("all");
  };

  const activeCount = items.filter((s) => s.isActive).length;

  return (
    <div className="bg-white rounded-lg shadow-md">
      {/* Başlık */}
      <div className="px-6 py-4 border-b border-gray-200">
        <h1 className="text-2xl font-bold text-gray-900">Mail Aboneleri</h1>
        <p className="text-sm text-gray-600 mt-1">
          Toplam {items.length} abone · Aktif{" "}
          <span className="text-green-700 font-medium">{activeCount}</span> ·
          Pasif{" "}
          <span className="text-red-700 font-medium">
            {items.length - activeCount}
          </span>
        </p>
      </div>

      {/* Filtreler */}
      <div className="px-6 py-4 border-b border-gray-200 flex flex-wrap items-end gap-3">
        <label className="text-sm text-gray-600">
          <span className="block mb-1">E-posta</span>
          <span className="relative block">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ör. @mail.ru veya test"
              className="w-64 max-w-full pl-8 pr-3 py-1.5 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"
            />
          </span>
        </label>
        <label className="text-sm text-gray-600">
          <span className="block mb-1">Kayıt tarihi (başlangıç)</span>
          <input
            type="date"
            value={fromDay}
            onChange={(e) => setFromDay(e.target.value)}
            className="px-3 py-1.5 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"
          />
        </label>
        <label className="text-sm text-gray-600">
          <span className="block mb-1">Kayıt tarihi (bitiş)</span>
          <input
            type="date"
            value={toDay}
            onChange={(e) => setToDay(e.target.value)}
            className="px-3 py-1.5 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"
          />
        </label>
        <label className="text-sm text-gray-600">
          <span className="block mb-1">Durum</span>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as typeof status)}
            className="px-3 py-1.5 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"
          >
            <option value="all">Tümü</option>
            <option value="active">Aktif</option>
            <option value="passive">Pasif</option>
          </select>
        </label>
        {hasFilter && (
          <button
            type="button"
            onClick={clearFilters}
            className="flex items-center gap-1 px-3 py-1.5 text-sm text-gray-600 hover:text-gray-900"
          >
            <X className="w-4 h-4" />
            Filtreleri temizle
          </button>
        )}
      </div>

      {/* Seçim çubuğu */}
      <div className="px-6 py-3 border-b border-gray-200 bg-gray-50 flex flex-wrap items-center justify-between gap-3 text-sm">
        <span className="text-gray-600">
          {hasFilter
            ? `Filtreye uyan ${filtered.length} abone`
            : `${filtered.length} abone`}
          {selected.size > 0 && (
            <>
              {" · "}
              <strong className="text-gray-900">{selected.size} seçili</strong>
            </>
          )}
        </span>
        <div className="flex items-center gap-2">
          {filtered.length > 0 && !allFilteredSelected && (
            <button
              type="button"
              onClick={toggleAllFiltered}
              disabled={busy}
              className="px-3 py-1.5 rounded-md border border-gray-300 bg-white text-gray-700 hover:bg-gray-100 disabled:opacity-60"
            >
              {hasFilter
                ? `Filtreye uyan ${filtered.length} aboneyi seç`
                : `Tümünü seç (${filtered.length})`}
            </button>
          )}
          {selected.size > 0 && (
            <>
              <button
                type="button"
                onClick={() => setSelected(new Set())}
                disabled={busy}
                className="px-3 py-1.5 rounded-md bg-gray-200 text-gray-700 hover:bg-gray-300 disabled:opacity-60"
              >
                Seçimi temizle
              </button>
              <button
                type="button"
                onClick={handleBulkDelete}
                disabled={busy}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-red-600 text-white font-medium hover:bg-red-700 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <Trash2 className="w-4 h-4" />
                {busy ? "Siliniyor..." : `Seçilenleri Sil (${selected.size})`}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Tablo */}
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="pl-6 pr-2 py-3 w-10">
                <input
                  ref={headerCheckbox}
                  type="checkbox"
                  checked={allFilteredSelected}
                  onChange={toggleAllFiltered}
                  disabled={busy || filtered.length === 0}
                  title="Filtreye uyan tüm aboneleri seç"
                  aria-label="Filtreye uyan tüm aboneleri seç"
                  className="h-4 w-4 rounded border-gray-300 text-blue-600"
                />
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Email
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Durum
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Kayıt Tarihi
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Son Güncelleme
              </th>
              <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                İşlemler
              </th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {pageItems.map((s) => {
              const isSelected = selected.has(s._id);
              return (
                <tr
                  key={s._id}
                  className={isSelected ? "bg-blue-50" : "hover:bg-gray-50"}
                >
                  <td className="pl-6 pr-2 py-4">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleOne(s._id)}
                      disabled={busy}
                      aria-label={`${s.email} seç`}
                      className="h-4 w-4 rounded border-gray-300 text-blue-600"
                    />
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                    {s.email}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span
                      className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${
                        s.isActive
                          ? "bg-green-100 text-green-800"
                          : "bg-red-100 text-red-800"
                      }`}
                    >
                      {s.isActive ? "Aktif" : "Pasif"}
                    </span>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    {formatDate(s.createdAt)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    {formatDate(s.updatedAt)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-right">
                    <button
                      onClick={() => handleDeleteOne(s)}
                      disabled={busy || deletingId === s._id}
                      className="px-3 py-1.5 bg-red-600 text-white text-xs font-medium rounded-md hover:bg-red-700 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      {deletingId === s._id ? "Siliniyor..." : "Sil"}
                    </button>
                  </td>
                </tr>
              );
            })}
            {pageItems.length === 0 && (
              <tr>
                <td
                  colSpan={6}
                  className="px-6 py-6 text-sm text-gray-500 text-center"
                >
                  {items.length === 0
                    ? "Henüz abone bulunmuyor."
                    : "Filtreye uyan abone yok."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Sayfalama */}
      {totalPages > 1 && (
        <div className="px-6 py-4 border-t border-gray-200 flex items-center justify-between flex-wrap gap-3">
          <span className="text-sm text-gray-600">
            Sayfa <strong>{currentPage}</strong> / {totalPages}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPage(currentPage - 1)}
              disabled={currentPage <= 1}
              className="flex items-center gap-1 px-3 py-1.5 text-sm rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronLeft className="w-4 h-4" />
              Önceki
            </button>
            <button
              type="button"
              onClick={() => setPage(currentPage + 1)}
              disabled={currentPage >= totalPages}
              className="flex items-center gap-1 px-3 py-1.5 text-sm rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Sonraki
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
