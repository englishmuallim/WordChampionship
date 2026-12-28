require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { createClient } = require('@supabase/supabase-js');
const path = require('path');
const crypto = require('crypto');

// Oturum anahtarlarını imzalayan sır yalnızca ortam değişkeninden gelir
const SESSION_SECRET = (process.env.SESSION_SECRET || '').trim();
if (!SESSION_SECRET) {
    console.error('UYARI: SESSION_SECRET tanımlı değil. Sunucu BAŞLATILMADI.');
    console.error('.env dosyasına (veya sunucu ortam değişkenlerine) SESSION_SECRET ekleyin.');
    process.exit(1);
}
const OTURUM_SURESI_MS = 12 * 60 * 60 * 1000;

const app = express();
const server = http.createServer(app);
const io = new Server(server);

let isHybridMode = false;
let currentStageState = { action: 'clear_stage' }; // YENİ: Sahnenin o anki durumunu aklında tutacak hafıza
let pendingAnswers = []; // YENİ: Henüz puanlanmamış cevapları tutar
let serverRound = 1;
let serverWordIndex = 0;

// Supabase Bağlantısı
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY);

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());

// Loga ham hata nesnesi yazılmaz: içinde şifre, veri veya veritabanı adresi olabilir
function hataOzeti(err) {
    if (err?.code) return `kod=${err.code}`;
    if (String(err?.message).includes('fetch failed')) return 'veritabanına bağlanılamadı';
    return err?.name || 'bilinmeyen hata';
}

// Boş veya bozuk socket mesajı sunucuyu çökertmesin
function guvenliOn(socket, olay, isleyici) {
    socket.on(olay, async (data) => {
        if (data === null || typeof data !== 'object' || Array.isArray(data)) {
            console.warn(`Geçersiz mesaj yok sayıldı: ${olay}`);
            return;
        }
        try {
            await isleyici(data);
        } catch (err) {
            console.error(`${olay} işlenemedi:`, hataOzeti(err));
        }
    });
}

// --- OTURUM: imzalı ve süreli anahtar ---
function imzala(veri) {
    return crypto.createHmac('sha256', SESSION_SECRET).update(veri).digest('base64url');
}

function anahtarUret(user) {
    const govde = Buffer.from(JSON.stringify({
        id: user.id,
        name: user.name,
        role: user.role,
        grades: user.target_grades,
        exp: Date.now() + OTURUM_SURESI_MS
    })).toString('base64url');
    return `${govde}.${imzala(govde)}`;
}

// Geçerliyse oturum bilgisini, değilse null döndürür
function anahtarCoz(anahtar) {
    if (typeof anahtar !== 'string') return null;
    const [govde, imza, fazla] = anahtar.split('.');
    if (!govde || !imza || fazla !== undefined) return null;
    const beklenen = Buffer.from(imzala(govde));
    const gelen = Buffer.from(imza);
    if (gelen.length !== beklenen.length || !crypto.timingSafeEqual(gelen, beklenen)) return null;
    const oturum = JSON.parse(Buffer.from(govde, 'base64url').toString('utf8'));
    return oturum.exp > Date.now() ? oturum : null;
}

// Her olayda rol sunucuda kontrol edilir
function yetkili(socket, rol, olay) {
    const oturum = socket.data.oturum;
    if (oturum && oturum.exp <= Date.now()) {
        socket.emit('oturum_bitti');
        socket.disconnect(true);
        return null;
    }
    if (oturum?.role !== rol) {
        console.warn(`Yetkisiz olay reddedildi: ${olay}`);
        return null;
    }
    return oturum;
}

// Jürinin sorumlu olduğu sınıflar ('5' veya '5,6')
function siniflar(oturum) {
    return String(oturum.grades ?? '').split(',').map(g => g.trim()).filter(Boolean);
}

// Anahtarsız bağlantı (sahne ekranı) kabul edilir ama hiçbir olayı çalıştıramaz.
// Anahtar gönderen ekranın anahtarı geçerli ve rolü o sayfaya uygun olmalıdır.
io.use((socket, next) => {
    const { token, sayfa } = socket.handshake.auth || {};
    if (token === undefined && sayfa === undefined) return next();
    let oturum = null;
    try { oturum = anahtarCoz(token); } catch { /* bozuk anahtar */ }
    if (!oturum) return next(new Error('oturum_gecersiz'));
    if (sayfa !== oturum.role) return next(new Error('yetkisiz'));
    socket.data.oturum = oturum;
    next();
});

// 1. ANA SAYFAYI LOGIN'E YÖNLENDİR
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'login.html'));
});

// 2. LOGIN API (KİMLİK KONTROLÜ)
app.post('/api/login', async (req, res) => {
    if (typeof req.body?.username !== 'string' || typeof req.body?.password !== 'string') {
        return res.status(400).json({ message: 'Geçersiz giriş isteği.' });
    }

    // trim() ile kazara girilen boşlukları siliyoruz
    const username = req.body.username.trim();
    const password = req.body.password.trim();

    try {
        const { data: user, error } = await supabase
            .from('users')
            .select('*')
            .eq('username', username)
            .eq('password', password)
            .single();

        // Eğer Supabase bir hata döndürdüyse yalnızca özetini görelim
        if (error) {
            console.log("Giriş başarısız:", hataOzeti(error));
        }

        if (error || !user) {
            return res.status(401).json({ message: 'Hatalı kullanıcı adı veya şifre!' });
        }

        console.log("Giriş Başarılı! Yönlendiriliyor...");
        const { password: _, ...userWithoutPassword } = user;
        res.json({ user: userWithoutPassword, token: anahtarUret(user) });

    } catch (err) {
        console.error("Sunucu tarafında beklenmeyen hata:", hataOzeti(err));
        res.status(500).json({ message: 'Sunucu hatası oluştu.' });
    }
});

// Bozuk istek gövdesi: Express'in varsayılan hata kaydı gövdeyi (şifre dahil) loga yazar
app.use((err, req, res, next) => {
    console.warn("Geçersiz istek:", err.type || err.name);
    if (res.headersSent) return req.socket.destroy();
    res.status(err.status || 500).json({ message: 'Geçersiz istek.' });
});

// Socket.io Bağlantısı
io.on('connection', (socket) => {
    console.log('Bir ekran bağlandı:', socket.id);

    // İstemci 'error' adlı bir olay gönderirse, dinleyici yoksa sunucu kapanır
    socket.on('error', () => console.warn('Geçersiz mesaj yok sayıldı: error'));

    // --- YENİ SAHNE VE ÖĞRENCİ F5 KALKANI ---
    if (currentStageState) {
        // Eğer sunucunun aklındaki son eylem "Puanları Göster" ise puan tablosu kanalından gönder:
        if (currentStageState.action === 'show_results') {
            socket.emit('leaderboard_data', currentStageState.data);
        }
        // Yok eğer kelime yarışması veya başka bir mod devam ediyorsa standart komut olarak gönder:
        else {
            socket.emit('new_command', currentStageState);
        }
    }
    // ----------------------------------------

    // Diğer kritik hafızaları da yeni bağlanana gönder
    socket.emit('hybrid_mode_status', isHybridMode);
    socket.emit('restore_answers', pendingAnswers);

    // Süresi dolan oturum, ekran boşta beklese bile kapatılır
    if (socket.data.oturum) {
        const sayac = setTimeout(() => {
            socket.emit('oturum_bitti');
            socket.disconnect(true);
        }, socket.data.oturum.exp - Date.now());
        socket.on('disconnect', () => clearTimeout(sayac));
    }

    // Admin F5 atarsa sunucudaki güncel sayacı fısılda
    socket.on('admin_sync_request', () => {
        if (!yetkili(socket, 'admin', 'admin_sync_request')) return;
        socket.emit('admin_vars_sync', {
            round: serverRound,
            wordIndex: serverWordIndex
        });
    });

    // Admin'den gelen komutları yöneten ana merkez
    guvenliOn(socket, 'admin_command', async (data) => {
        if (!yetkili(socket, 'admin', 'admin_command')) return;
        if (typeof data.action !== 'string') return;
        console.log("Gelen Admin Komutu:", data.action.slice(0, 40));

        if (data.action === 'start_round') {
            // Admin'den gelen doğru değişken isimlerini (round ve wordIndex) kaydediyoruz
            serverRound = data.round || serverRound;
            serverWordIndex = data.wordIndex || serverWordIndex;

            data.startTime = Date.now(); // YENİ: Komutun gönderildiği milisaniyeyi mühürle
            try {
                const wordIdx = data.wordIndex || 1;
                const { data: word, error } = await supabase
                    .from('words')
                    .select('*')
                    .eq('round_no', data.round)
                    .eq('order_no', wordIdx)
                    .single();

                if (error || !word) {
                    console.log("Kelime bulunamadı, tur başlatılamadı.");
                    return;
                }

                data.wordData = word;
                currentStageState = data; // YENİ: Bu kelimeyi ve turu hafızaya kazı
                io.emit('new_command', data);
            } catch (err) { console.error("Hata:", hataOzeti(err)); }
        }
        else if (data.action === 'reveal_rank') {
            // Admin'den gelen "3'leri aç", "2'leri aç" komutunu sahneye fırlat
            io.emit('reveal_rank', data.rank);
            return;
        }
        // TABLONA BİREBİR UYUMLU PUAN HESAPLAMA MANTIĞI
        else if (data.action === 'show_results') {
            console.log("Puanlar hesaplanıyor...");
            try {
                // 1. student_responses tablosundan DOĞRU cevapları çek (user_id ile)
                const { data: responses, error: respError } = await supabase
                    .from('student_responses')
                    .select('user_id')
                    .eq('is_correct', true);

                if (respError) throw respError;

                if (!responses || responses.length === 0) {
                    console.log("Hiç doğru cevap bulunamadı.");
                    io.emit('leaderboard_data', []);
                    return;
                }

                // 2. user_id'lere göre puanları (her doğru 10 puan) topla
                const scores = {};
                responses.forEach(r => {
                    const uid = r.user_id;
                    if (!scores[uid]) scores[uid] = { score: 0 };
                    scores[uid].score += 40;
                });

                // 3. Puan alan kullanıcıların bilgilerini users tablosundan çek
                const userIds = Object.keys(scores);
                const { data: usersData, error: usersError } = await supabase
                    .from('users')
                    .select('id, name, target_grades')
                    .in('id', userIds);

                if (usersError) throw usersError;

                // 4. İsimleri, sınıfları (target_grades) ve puanları birleştir
                usersData.forEach(u => {
                    if (scores[u.id]) {
                        scores[u.id].name = u.name;
                        scores[u.id].grade = u.target_grades;
                    }
                });

                // 5. Kademelere göre (5, 6, 7, 8) grupla ve her grubu kendi içinde sırala
                const allScores = Object.values(scores).filter(s => s.name);

                // 4 ayrı kürsü için boş listelerimiz
                const groupedLeaderboard = {
                    "5": [],
                    "6": [],
                    "7": [],
                    "8": []
                };

                // Her öğrenciyi kendi sınıfının listesine at
                allScores.forEach(student => {
                    const grade = student.grade;
                    if (groupedLeaderboard[grade]) {
                        groupedLeaderboard[grade].push(student);
                    }
                });

                // Her sınıfı kendi içinde en yüksek puandan en düşüğe doğru sırala
                for (let g in groupedLeaderboard) {
                    groupedLeaderboard[g].sort((a, b) => b.score - a.score);
                }

                console.log("Şampiyonlar listesi sahneye gönderiliyor.");

                // YENİ: Liderlik tablosu açıldığını ve güncel puanları sunucu hafızasına kazı
                currentStageState = { action: 'show_results', data: groupedLeaderboard };

                io.emit('leaderboard_data', groupedLeaderboard);

            } catch (err) {
                console.error("Puan hesaplama hatası:", hataOzeti(err));
            }
        }
        // YENİ EKLENEN SIFIRLAMA KOMUTU
        else if (data.action === 'reset_scores') {
            console.log("Sıfırlama komutu alındı. Veritabanı temizleniyor...");
            try {
                // id'si 0'dan büyük olan her şeyi sil (Tabloyu tamamen boşaltır)
                const { error } = await supabase
                    .from('student_responses')
                    .delete()
                    .gt('id', 0);

                if (error) throw error;

                console.log("Tüm cevaplar başarıyla silindi.");
                io.emit('leaderboard_data', []); // Sahnede liderlik tablosu açıksa onu da boşalt
            } catch (err) {
                console.error("Sıfırlama hatası:", hataOzeti(err));
            }
        }
        else if (data.action === 'toggle_hybrid') {
            isHybridMode = !isHybridMode;
            io.emit('hybrid_mode_status', isHybridMode);
        }
        else {
            // Butonlara tıklanarak gönderilen komutlar için hafızayı güncelle
            io.emit('new_command', data);
            currentStageState = data;
        }
    });

    // YENİ: Öğrenciden gelen cevapları yakala ve Jüriye ilet
    guvenliOn(socket, 'submit_answer', (data) => {
        const oturum = yetkili(socket, 'student', 'submit_answer');
        if (!oturum || typeof data.answer !== 'string') return;
        // Kimlik, ad ve sınıf oturumdan alınır; istemciden gelene güvenilmez
        const cevap = {
            student_id: oturum.id,
            name: oturum.name,
            grade: oturum.grades,
            answer: data.answer,
            focus_lost: data.focus_lost === true
        };
        console.log('Öğrenci cevabı geldi.');
        io.emit('student_answered', cevap);
        // Öğrenciden cevap geldiğinde:
        pendingAnswers.push(cevap); // Cevabı hafızaya al
    });

    // YENİ: Öğrenci sekme değiştirirse (Kopya şüphesi) Jüriyi uyar
    // Bu olay veri taşımasa da olur; her şey oturumdan alınır
    socket.on('focus_lost', () => {
        const oturum = yetkili(socket, 'student', 'focus_lost');
        if (!oturum) return;
        console.log('DİKKAT! Odak kaybı bildirildi.');
        io.emit('student_focus_lost', { student_id: oturum.id, name: oturum.name, grade: oturum.grades });
    });
    // (server.js içindeki socket.on bloğuna ekle)

    // Jüriden gelen değerlendirmeyi (Doğru/Yanlış) veritabanına kaydet
    guvenliOn(socket, 'save_evaluation', async (data) => {
        const oturum = yetkili(socket, 'jury', 'save_evaluation');
        if (!oturum) return;
        try {
            // Jüri yalnızca kendi sınıflarındaki öğrencileri puanlayabilir
            const { data: ogrenci, error: ogrenciHatasi } = await supabase
                .from('users')
                .select('role, target_grades')
                .eq('id', data.user_id)
                .single();

            if (ogrenciHatasi || ogrenci?.role !== 'student' || !siniflar(oturum).includes(String(ogrenci.target_grades))) {
                console.warn('Değerlendirme reddedildi: öğrenci doğrulanamadı.');
                return;
            }

            const { error } = await supabase
                .from('student_responses')
                .insert([{
                    user_id: data.user_id, // Eski sistemde data.student_id idi, düzeltildi!
                    round_no: data.round_no,
                    word_order: data.word_order,
                    given_answer: data.given_answer,
                    is_correct: data.is_correct
                }]);

            if (error) {
                console.error("Supabase Kayıt Hatası:", hataOzeti(error));
            } else {
                console.log("Değerlendirme kaydedildi.");
            }
        } catch (err) {
            console.error("Değerlendirme İşlem Hatası:", hataOzeti(err));
        }
        // Jüri puan verince, o öğrencinin cevabını bekleme listesinden çıkar
        pendingAnswers = pendingAnswers.filter(ans => ans.student_id !== data.user_id);
    });
    // Jürinin gerçek öğrenci listesini istemesi
    socket.on('request_students', async () => {
        const oturum = yetkili(socket, 'jury', 'request_students');
        if (!oturum) return;
        try {
            const { data: students, error } = await supabase
                .from('users')
                .select('id, name, target_grades, role');

            if (students) {
                socket.emit('student_list', students.filter(o =>
                    o.role === 'student' && siniflar(oturum).includes(String(o.target_grades))));
            }
        } catch (err) {
            console.error("Öğrenci listesi çekilemedi:", hataOzeti(err));
        }
    });
});

const PORT = process.env.PORT || 3002;
server.listen(PORT, () => {
    console.log(`Word Championship Sunucusu http://localhost:${PORT} adresinde aktif! 🏆`);
});