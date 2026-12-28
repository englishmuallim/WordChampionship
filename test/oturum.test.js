// Çalıştırma: node --test test/oturum.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const path = require('path');
const { spawnSync } = require('child_process');
const db = require('./sahte');
const io = require('../node_modules/socket.io/client-dist/socket.io.js');

const SIR = 'yalnizca-test-icin-' + crypto.randomBytes(16).toString('hex');
const PORT = 3900 + Math.floor(Math.random() * 90);
const URL = `http://127.0.0.1:${PORT}`;
process.env.SESSION_SECRET = SIR;
process.env.PORT = String(PORT);
console.log = console.warn = () => {};
require('../server.js');

const bekle = (ms = 150) => new Promise(r => setTimeout(r, ms));
const acik = [];

function anahtar(veri, sir = SIR) {
    const govde = Buffer.from(JSON.stringify(veri)).toString('base64url');
    return `${govde}.${crypto.createHmac('sha256', sir).update(govde).digest('base64url')}`;
}

async function baglan(auth) {
    const s = io(URL, { transports: ['websocket'], forceNew: true, reconnection: false, ...(auth && { auth }) });
    s.gelen = [];
    s.onAny((olay, veri) => s.gelen.push([olay, veri]));
    acik.push(s);
    await new Promise((tamam, hata) => { s.once('connect', tamam); s.once('connect_error', hata); });
    await bekle(50);
    s.gelen.length = 0;
    return s;
}

async function giris(username) {
    const yanit = await fetch(`${URL}/api/login`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password: 'p' })
    });
    return yanit.json();
}

const ROLLER = { girissiz: null, admin: 'yonetici', jury: 'juri', student: 'ogrenci5' };
async function ekran(rol) {
    if (rol === 'girissiz') return baglan();
    const { token } = await giris(ROLLER[rol]);
    return baglan({ token, sayfa: rol });
}

test.after(() => { acik.forEach(s => s.close()); setTimeout(() => process.exit(), 100); });

test('giriş 12 saatlik imzalı anahtar verir, şifre dönmez', async () => {
    const { user, token } = await giris('juri');
    assert.equal(user.password, undefined);
    const veri = JSON.parse(Buffer.from(token.split('.')[0], 'base64url'));
    assert.ok(Math.abs(veri.exp - Date.now() - 12 * 3600e3) < 5000);
    assert.equal(token, anahtar(veri));
});

// Her olay x her rol: yalnızca izinli rol etki yaratmalı
const OLAYLAR = [
    ...['start_round', 'show_answers', 'hide_answers', 'show_results', 'reveal_rank', 'toggle_hybrid', 'clear_stage', 'reset_scores']
        .map(action => ({ ad: `admin_command:${action}`, olay: 'admin_command', rol: 'admin', veri: { action, round: 1, wordIndex: 1, rank: 3 } })),
    { ad: 'admin_sync_request', olay: 'admin_sync_request', rol: 'admin' },
    { ad: 'save_evaluation', olay: 'save_evaluation', rol: 'jury', veri: { user_id: '3', given_answer: 'elma', is_correct: true, round_no: 1, word_order: 1 } },
    { ad: 'request_students', olay: 'request_students', rol: 'jury' },
    { ad: 'submit_answer', olay: 'submit_answer', rol: 'student', veri: { answer: 'elma' } },
    { ad: 'focus_lost', olay: 'focus_lost', rol: 'student', veri: {} }
];

for (const o of OLAYLAR) {
    for (const rol of Object.keys(ROLLER)) {
        const izinli = rol === o.rol;
        test(`${o.ad} / ${rol}: ${izinli ? 'çalışır' : 'reddedilir'}`, async () => {
            db.student_responses = [{ id: 1, user_id: 3, is_correct: true }];
            const gozcu = await baglan();
            const s = await ekran(rol);
            gozcu.gelen.length = 0;
            const once = JSON.stringify(db);
            s.emit(o.olay, o.veri);
            await bekle();
            const etki = gozcu.gelen.length > 0 || s.gelen.length > 0 || JSON.stringify(db) !== once;
            assert.equal(etki, izinli);
            gozcu.close(); s.close();
        });
    }
}

test('öğrenci başkasının adını, sınıfını, kimliğini gönderemez', async () => {
    const gozcu = await baglan();
    const s = await ekran('student');
    s.emit('submit_answer', { student_id: 4, name: 'Sahte Ad', grade: '7', answer: 'x', focus_lost: false });
    s.emit('focus_lost', { student_id: 4, name: 'Sahte Ad' });
    await bekle();
    for (const [, v] of gozcu.gelen) {
        assert.equal(v.student_id, 3);
        assert.equal(v.name, 'Uydurma Beşinci');
        assert.equal(v.grade, '5');
    }
    assert.equal(gozcu.gelen.length, 2);
});

test('jüri yalnızca kendi sınıflarını görür ve puanlar', async () => {
    const s = await ekran('jury');
    s.emit('request_students');
    await bekle();
    assert.deepEqual(s.gelen.find(g => g[0] === 'student_list')[1].map(o => o.id), [3]);
    db.student_responses = [];
    for (const user_id of ['4', '1', '999']) s.emit('save_evaluation', { user_id, is_correct: true });
    await bekle();
    assert.equal(db.student_responses.length, 0);
});

test('geçersiz, sahte, süresi dolmuş anahtar ve yanlış sayfa bağlanamaz', async () => {
    const veri = { id: 1, role: 'admin', exp: Date.now() + 60000 };
    const [govde, imza] = anahtar({ ...veri, role: 'student' }).split('.');
    const degistirilmis = `${Buffer.from(JSON.stringify(veri)).toString('base64url')}.${imza}`;
    for (const token of ['bozuk', 'a.b', '', null, degistirilmis, `${govde}.`, anahtar(veri, 'baska-sir'), anahtar({ ...veri, exp: Date.now() - 1 })]) {
        await assert.rejects(baglan({ token, sayfa: 'admin' }), { message: 'oturum_gecersiz' });
    }
    const { token } = await giris('ogrenci5');
    await assert.rejects(baglan({ token, sayfa: 'admin' }), { message: 'yetkisiz' });
});

test('bağlıyken süresi dolan oturum kapatılır', async () => {
    const s = await baglan({ token: anahtar({ id: 1, role: 'admin', exp: Date.now() + 600 }), sayfa: 'admin' });
    await bekle(900);
    assert.ok(s.gelen.some(g => g[0] === 'oturum_bitti'));
    assert.equal(s.connected, false);
});

test('SESSION_SECRET yoksa sunucu başlamaz', () => {
    for (const deger of [undefined, '', '   ']) {
        const env = { ...process.env, PORT: '0' };
        delete env.SESSION_SECRET;
        if (deger !== undefined) env.SESSION_SECRET = deger;
        const sonuc = spawnSync(process.execPath, ['-r', path.join(__dirname, 'sahte.js'), path.join(__dirname, '..', 'server.js')], { env, timeout: 5000, encoding: 'utf8' });
        assert.equal(sonuc.status, 1);
        assert.match(sonuc.stderr, /SESSION_SECRET tanımlı değil/);
    }
});
