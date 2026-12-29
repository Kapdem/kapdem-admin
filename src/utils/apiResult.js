// Backend yanıtının başarısız olup olmadığını anlar ve kullanıcıya gösterilecek mesajı döndürür.
// Başarılıysa null döner.
//
// fetchInstance başarısız istekleri fırlatmak yerine gövdeyle döndürür:
//   - NestJS hatası: { message: string | string[], error, statusCode: 4xx/5xx }
//   - JSON olmayan yanıt: { status, statusCode, message, isSuccess }
//   - Server action'ın yakaladığı hata: { success: false, message }
// Not: Yazı dokümanlarında "status" alanı ("publish" vb.) olduğu için ona bakılmaz.
export function getApiError(res, fallback = "İşlem başarısız oldu. Lütfen tekrar deneyin.") {
  if (!res) return "Sunucudan yanıt alınamadı. Lütfen tekrar deneyin.";
  const failed =
    res.success === false ||
    res.isSuccess === false ||
    (typeof res.statusCode === "number" && res.statusCode >= 400);
  if (!failed) return null;
  const msg = Array.isArray(res.message) ? res.message.join(" ") : res.message;
  return typeof msg === "string" && msg.trim() ? msg : fallback;
}
