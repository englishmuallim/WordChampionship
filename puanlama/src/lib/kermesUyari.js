import Swal from 'sweetalert2'

// SweetAlert2 sarmalayıcısı: yalnızca BİLİNÇLİ işlemler için (üretim onayı, geri alma, sıfırlama).
// Barkod okutma sonuçları için KULLANILMAZ (okuyucunun Enter'ı pencereyi kapatır): bkz. TaramaSeridi.
// allowEnterKey:false → okuyucudan gelen Enter pencereyi yanlışlıkla onaylamaz; yalnızca düğmeye tıklayarak onaylanır.
const taban = {
  theme: 'dark',
  allowEnterKey: false,
  returnFocus: false,
  focusConfirm: false,
  focusCancel: true,
  reverseButtons: true,
  confirmButtonText: 'Evet',
  cancelButtonText: 'Vazgeç',
}

export async function onayla({ baslik, metin, html, onayMetni = 'Evet', tehlike = false }) {
  const s = await Swal.fire({
    ...taban,
    icon: tehlike ? 'warning' : 'question',
    title: baslik,
    text: html ? undefined : metin,
    html,
    showCancelButton: true,
    confirmButtonText: onayMetni,
    confirmButtonColor: tehlike ? '#dc2626' : '#2563eb',
  })
  return s.isConfirmed
}

export const bilgi = (baslik, metin, icon = 'success') =>
  Swal.fire({ ...taban, icon, title: baslik, text: metin, confirmButtonText: 'Tamam', allowEnterKey: false })

export const hataGoster = (metin) => bilgi('İşlem yapılamadı', metin, 'error')

// Kullanıcıya belirli bir kelimeyi yazdırıp onaylatır (örn. "SIFIRLA"). Doğru yazılmadan onaylanmaz.
export async function kelimeyleOnayla({ baslik, html, kelime, onayMetni }) {
  const s = await Swal.fire({
    ...taban,
    allowEnterKey: true, // yazma kutusunda Enter'a izin ver (okuyucu bu sayfada yok)
    icon: 'warning',
    title: baslik,
    html,
    input: 'text',
    inputPlaceholder: kelime,
    inputAttributes: { autocapitalize: 'off', autocomplete: 'off' },
    showCancelButton: true,
    confirmButtonText: onayMetni,
    confirmButtonColor: '#dc2626',
    focusCancel: false,
    preConfirm: (deger) => {
      if (String(deger ?? '').trim() !== kelime) {
        Swal.showValidationMessage(`Onaylamak için "${kelime}" yazmalısın.`)
        return false
      }
      return true
    },
  })
  return s.isConfirmed
}
