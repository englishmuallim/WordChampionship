// Yönetici, jüri ve öğrenci sayfalarının ortak oturum kontrolü.
// Asıl kontrol sunucudadır; burası yalnızca kullanıcıyı giriş sayfasına yönlendirir.
function oturumAc(rol) {
    const token = localStorage.getItem('token');
    let user = null;
    try { user = JSON.parse(localStorage.getItem('user')); } catch { /* bozuk kayıt */ }

    let donuluyor = false;
    function giriseDon(neden) {
        if (donuluyor) return;
        donuluyor = true;
        // Yalnızca bu sayfanın kendi geçersiz oturumunu sil (başka sekmede yeni giriş yapılmış olabilir)
        if (neden === 'sure' && localStorage.getItem('token') === token) {
            localStorage.removeItem('token');
            localStorage.removeItem('user');
        }
        location.replace('/?neden=' + neden);
    }

    const socket = io({ autoConnect: false, auth: { token, sayfa: rol } });
    socket.on('oturum_bitti', () => giriseDon('sure'));
    socket.on('connect_error', (err) => {
        if (err.message === 'oturum_gecersiz') giriseDon('sure');
        else if (err.message === 'yetkisiz') giriseDon('yetki');
        // Diğer hatalarda (sunucu kapalı vb.) socket.io yeniden dener
    });

    if (!token || !user) giriseDon('giris');
    else if (user.role !== rol) giriseDon('yetki');
    else socket.connect();

    return { socket, user: user || {} };
}
