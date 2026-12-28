require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { createClient } = require('@supabase/supabase-js');
const path = require('path');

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
        res.json({ user: userWithoutPassword });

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

    // Admin F5 atarsa sunucudaki güncel sayacı fısılda
    socket.on('admin_sync_request', () => {
        socket.emit('admin_vars_sync', {
            round: serverRound,
            wordIndex: serverWordIndex
        });
    });

    // Admin'den gelen komutları yöneten ana merkez
    guvenliOn(socket, 'admin_command', async (data) => {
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
        console.log('Öğrenci cevabı geldi.');
        io.emit('student_answered', data);
        // Öğrenciden cevap geldiğinde:
        pendingAnswers.push(data); // Cevabı hafızaya al
    });

    // YENİ: Öğrenci sekme değiştirirse (Kopya şüphesi) Jüriyi uyar
    guvenliOn(socket, 'focus_lost', (data) => {
        console.log('DİKKAT! Odak kaybı bildirildi.');
        io.emit('student_focus_lost', data);
    });
    // (server.js içindeki socket.on bloğuna ekle)

    // Jüriden gelen değerlendirmeyi (Doğru/Yanlış) veritabanına kaydet
    guvenliOn(socket, 'save_evaluation', async (data) => {
        try {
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
        try {
            const { data: students, error } = await supabase
                .from('users')
                .select('id, name, target_grades, role');

            if (students) {
                socket.emit('student_list', students);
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