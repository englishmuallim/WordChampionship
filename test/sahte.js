// Testler için sahte veritabanı: gerçek Supabase'e bağlanılmaz, .env okunmaz.
const Module = require('module');

const db = {
    users: [
        { id: 1, username: 'yonetici', password: 'p', name: 'Deneme Yönetici', role: 'admin', target_grades: null },
        { id: 2, username: 'juri', password: 'p', name: 'Deneme Jüri', role: 'jury', target_grades: '5,6' },
        { id: 3, username: 'ogrenci5', password: 'p', name: 'Uydurma Beşinci', role: 'student', target_grades: '5' },
        { id: 4, username: 'ogrenci7', password: 'p', name: 'Uydurma Yedinci', role: 'student', target_grades: '7' }
    ],
    words: [{ id: 1, round_no: 1, order_no: 1,
        grade_5_word: 'apple', grade_5_answer: 'elma', grade_6_word: 'book', grade_6_answer: 'kitap',
        grade_7_word: 'river', grade_7_answer: 'nehir', grade_8_word: 'cloud', grade_8_answer: 'bulut' }],
    student_responses: []
};

function sorgu(tablo) {
    const filtreler = [];
    let islem = 'select', tek = false, eklenecek;
    const q = {
        select() { return q; },
        insert(r) { islem = 'insert'; eklenecek = r; return q; },
        delete() { islem = 'delete'; return q; },
        eq(k, v) { filtreler.push(r => String(r[k]) === String(v)); return q; },
        in(k, v) { filtreler.push(r => v.map(String).includes(String(r[k]))); return q; },
        gt(k, v) { filtreler.push(r => r[k] > v); return q; },
        single() { tek = true; return q; },
        then(cozuldu, hata) {
            const uyan = r => filtreler.every(f => f(r));
            let data = null;
            if (islem === 'insert') eklenecek.forEach(r => db[tablo].push({ id: db[tablo].length + 1, ...r }));
            else if (islem === 'delete') db[tablo] = db[tablo].filter(r => !uyan(r));
            else data = db[tablo].filter(uyan).map(r => ({ ...r }));
            const sonuc = tek
                ? (data.length === 1 ? { data: data[0], error: null } : { data: null, error: { code: 'PGRST116' } })
                : { data, error: null };
            return Promise.resolve(sonuc).then(cozuldu, hata);
        }
    };
    return q;
}

const asil = Module._load;
Module._load = function (istek, ...kalan) {
    if (istek === 'dotenv') return { config() {} };
    if (istek === '@supabase/supabase-js') return { createClient: () => ({ from: sorgu }) };
    return asil.call(this, istek, ...kalan);
};

module.exports = db;
