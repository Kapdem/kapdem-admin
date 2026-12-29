import {
  getViewStats,
  getCategoriesList,
  getViewReport,
} from "@/lib/admin/data";
import { Eye, BarChart3 } from "lucide-react";
import PostViewsSection from "./PostViewsSection";
import DailyViewReport, { type ViewReport } from "./DailyViewReport";

type Props = {
  searchParams: Promise<{ from?: string; to?: string; postId?: string }>;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ID_RE = /^[a-f0-9]{24}$/i;

export default async function page({ searchParams }: Props) {
  const sp = (await searchParams) || {};
  // Adres çubuğundaki ?from=&to=&postId= ile açılırsa aynı görünüm gelsin
  // (ör. yazı detayındaki "Okunma istatistiği" bağlantısı).
  const from = sp.from && DATE_RE.test(sp.from) ? sp.from : undefined;
  const to = sp.to && DATE_RE.test(sp.to) ? sp.to : undefined;
  const postId = sp.postId && ID_RE.test(sp.postId) ? sp.postId : undefined;

  const [allTimeStats, categoriesList, report] = await Promise.all([
    getViewStats("all"),
    getCategoriesList(),
    getViewReport({ from, to, postId }),
  ]);

  const reportOk = report && Array.isArray((report as any).daily);
  const initialReport = reportOk ? (report as ViewReport) : null;
  const initialError = reportOk
    ? null
    : (report as any)?.message || "Okunma raporu alınamadı";

  const allTimeViews = allTimeStats?.totalViews || 0;
  const topPosts = allTimeStats?.topPosts || [];
  const viewsByCategory = allTimeStats?.viewsByCategory || [];

  // Kategori slug -> okunabilir isim eşlemesi
  // (örn. "kamu-politikalari" -> "Kamu Politikaları")
  const categoryNameMap: Record<string, string> = Array.isArray(categoriesList)
    ? categoriesList.reduce((acc: Record<string, string>, c: any) => {
        if (c?.category) acc[c.category] = c.name || c.category;
        return acc;
      }, {})
    : {};

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-gray-100 p-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div>
          <h1 className="text-3xl font-bold text-gray-900 mb-2 flex items-center gap-3">
            <BarChart3 className="w-8 h-8 text-blue-600" />
            Yazı Görüntülenme İstatistikleri
          </h1>
          <p className="text-gray-600">
            Hangi gün hangi yazının kaç kez okunduğunu görün. Günler Türkiye
            saatine göre hesaplanır.
          </p>
        </div>

        {/* Günlük + yazı bazlı rapor */}
        <DailyViewReport
          key={`${from || ""}|${to || ""}|${postId || ""}`}
          initialReport={initialReport}
          initialError={initialError}
          categoryNameMap={categoryNameMap}
        />

        {/* Tüm zamanlar */}
        <div className="mt-10 flex items-end justify-between gap-4 flex-wrap">
          <div>
            <h2 className="text-2xl font-bold text-gray-900">Tüm Zamanlar</h2>
            <p className="text-sm text-gray-500 mt-1">
              Sitenin açılışından bu yana toplam sayaç (günlük kayıtlardan
              önceki okunmalar dahil).
            </p>
          </div>
          <div className="flex items-center gap-3 bg-white rounded-2xl shadow border border-gray-200 px-5 py-3">
            <div className="p-2 bg-purple-100 rounded-xl">
              <Eye className="w-6 h-6 text-purple-600" />
            </div>
            <div>
              <p className="text-2xl font-bold text-gray-900 tabular-nums">
                {allTimeViews.toLocaleString("tr-TR")}
              </p>
              <p className="text-xs text-gray-500">Toplam görüntülenme</p>
            </div>
          </div>
        </div>

        {/* Kategoriler + tüm yazıların görüntülenme tablosu */}
        <PostViewsSection
          topPosts={topPosts}
          viewsByCategory={viewsByCategory}
          categoryNameMap={categoryNameMap}
        />
      </div>
    </div>
  );
}
