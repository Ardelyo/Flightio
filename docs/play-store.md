# Rencana rilis Flightio di Google Play

Ditulis 22 Desember 2026. Aturan Google diperiksa pada tanggal itu di halaman bantuan resminya (tautan di bagian akhir). Periksa lagi sebelum mengirim, karena aturannya bisa berubah.

## Yang sudah siap

| Bagian | Letak | Keterangan |
|---|---|---|
| Aplikasi Android | `android/` | Seluruh game ada di dalam paket. Target Android 16 (API 36), jalan mulai Android 8. |
| Build otomatis | `.github/workflows/android.yml` | Dijalankan manual dari tab Actions. Hasilnya `.aab` untuk Play dan `.apk` untuk dicoba. |
| Ikon | `store/icon-512.png`, `android/.../drawable-xxxhdpi` | Digambar dari pesawat Finch, termasuk versi ikon bertema. |
| Banner | `store/feature-1024x500.jpg` | Diambil dari game. |
| Screenshot | `store/shots/en`, `store/shots/id` | Per bahasa: 4 mendatar 1920x1080 dan 4 tegak 1080x1920. |
| Teks toko | `store/listing.json` | Inggris dan Indonesia. |
| Kebijakan privasi | `privacy.html` | Tayang di `https://ardelyo.github.io/Flightio/privacy.html` setelah masuk ke `main`. |

Gambar toko dibuat ulang dengan `node tools/store.mjs`. Jalankan lagi setiap kali tampilan game berubah.

## Yang harus kamu putuskan dulu

1. **Nama.** Ada perusahaan bernama Flightio di Teheran, Iran ([profil Dealroom](https://app.dealroom.co/companies/flightio)). Bidangnya tidak disebut di sana, tetapi namanya sama persis. Google bisa menurunkan aplikasi kalau pemilik merek mengeluh. Periksa merek di [PDKI](https://pdki-indonesia.dgip.go.id) dan [WIPO](https://branddb.wipo.int). Kalau ragu, ganti nama sekarang, karena ini jauh lebih murah daripada setelah rilis.
2. **ID aplikasi.** Sekarang `io.github.ardelyo.flightio`. ID tidak bisa diubah setelah unggahan pertama. Kalau namanya diganti, ganti juga ID ini di `android/app/build.gradle`.
3. **Harga.** Aplikasi yang pernah gratis tidak bisa dijadikan berbayar. Saran: gratis, tanpa iklan. Menambah iklan berarti menambah izin internet dan mengubah kebijakan privasi serta formulir data.
4. **Jenis akun.** Akun pribadi lebih mudah dibuat, tetapi wajib uji tertutup 14 hari. Kamu harus berumur 18 tahun ke atas.

## Langkah demi langkah

### 1. Coba di HP (1 sampai 2 hari)
- Gabungkan perubahan ini ke `main`, lalu jalankan Actions > android > Run workflow.
- Unduh hasilnya dan pasang file `.apk` di HP.
- Periksa: suara, getaran, tombol kembali, putar layar, pindah aplikasi di tengah terbang, main tanpa internet, dan kelancaran saat tabrakan.
- Ini wajib dilakukan. Isi APK sudah diuji di Chromium, tetapi aplikasinya sendiri belum pernah dimainkan di HP atau emulator.
- Coba juga di satu HP murah. Kelancaran di HP belum pernah diukur.

### 2. Buat akun Play Console (beberapa hari)
- Biaya pendaftaran US$25, sekali bayar.
- Siapkan KTP atau paspor dan kartu pembayaran atas nama sendiri.
- Akun pribadi juga harus membuktikan punya HP Android lewat aplikasi Play Console.
- Siapkan alamat email khusus untuk dukungan, karena alamat ini tampil di toko.

### 3. Buat kunci unggah (10 menit)
Jalankan di komputermu, bukan di repositori:

```
keytool -genkeypair -v -keystore upload.jks -alias upload -keyalg RSA -keysize 4096 -validity 10000
base64 -w0 upload.jks > upload.txt
```

Simpan `upload.jks` dan sandinya di dua tempat aman. Lalu isi empat rahasia di GitHub (Settings > Secrets and variables > Actions):

| Nama | Isi |
|---|---|
| `FLIGHTIO_KEYSTORE_BASE64` | isi `upload.txt` |
| `FLIGHTIO_KEYSTORE_PASSWORD` | sandi keystore |
| `FLIGHTIO_KEY_ALIAS` | `upload` |
| `FLIGHTIO_KEY_PASSWORD` | sandi kunci |

Jangan pernah memasukkan file kunci ke Git. Aktifkan Play App Signing saat diminta, supaya kunci unggah yang hilang masih bisa diganti.

### 4. Isi Play Console (1 hari)

| Formulir | Jawaban |
|---|---|
| Jenis | Game, kategori Simulation |
| Iklan | Tidak ada |
| Akses aplikasi | Semua fitur terbuka tanpa login |
| Keamanan data | Tidak mengumpulkan dan tidak membagikan data. Formulir dan tautan privasi tetap wajib diisi. |
| Kebijakan privasi | `https://ardelyo.github.io/Flightio/privacy.html` |
| Target umur | 16-17 dan 18 ke atas |
| Rating konten (IARC) | Jawab apa adanya, lihat di bawah |

Untuk rating konten: ada kekerasan terhadap manusia bergaya kartun, orang bisa terluka atau meninggal dalam kecelakaan, dan ada darah yang bisa dinyalakan (awalnya mati). Tidak ada senjata, seks, kata kasar, judi, obat, atau obrolan antarpemain. Jawaban yang tidak jujur bisa membuat aplikasi dihapus.

Target umur sengaja tidak mencakup anak-anak, karena game menampilkan korban kecelakaan.

**Rating Indonesia (IGRS).** Indonesia mulai mewajibkan rating IGRS pada 2026, dan rating dari IARC seharusnya dipakai otomatis. Penerbitannya sempat dihentikan pada April 2026 dan saya tidak menemukan kabar terbarunya. Lihat status rating Indonesia di Play Console sebelum rilis.

### 5. Uji tertutup (minimal 14 hari)
- Berlaku untuk akun pribadi yang dibuat setelah 13 November 2023.
- Minimal **12 penguji** harus ikut **14 hari berturut-turut**. Undang 15 sampai 20 orang, karena penguji yang keluar sebelum 14 hari tidak dihitung.
- Minta mereka benar-benar bermain dan mengirim masukan. Catat masukan dan perbaikannya, karena Google menanyakannya nanti.
- Unggah minimal satu versi perbaikan selama masa uji.

### 6. Ajukan rilis (sekitar 1 minggu)
- Isi pertanyaan tentang uji tertutup, aplikasi, dan kesiapan rilis. Peninjauan biasanya paling lama 7 hari.
- Rilis bertahap: 20%, lalu 50%, lalu 100% kalau tidak ada lonjakan crash di Android vitals.

**Perkiraan total: 4 sampai 6 minggu**, dan sebagian besar adalah waktu tunggu.

## Setelah rilis
- Setiap unggahan memakai nomor versi yang lebih tinggi. Workflow mengisinya otomatis.
- Batas minimum versi Android biasanya naik setiap Agustus. Perbarui `targetSdk` sebelum itu.
- Buat video pendek 30 detik dari game. Google sangat menyarankannya untuk game.

## Pemeriksaan "AI slop"

Yang ditemukan dan sudah diperbaiki:

| Temuan | Perbaikan |
|---|---|
| Tiga jenis huruf bercampur: Barlow, huruf bawaan HP, dan monospace | Satu keluarga Barlow di semua layar |
| Huruf tebal dan miring dipalsukan browser | Dimatikan, hanya memakai bentuk asli |
| Panah, bintang, dan silang diambil dari huruf lain dan bisa berubah jadi emoji | Digambar sendiri di `fonts/marks.woff2` |
| Judul kecil HURUF BESAR berjarak lebar di menu | Huruf biasa. Label kokpit tetap huruf besar, seperti kokpit asli. |
| Efek kaca buram di laporan | Dihapus |
| Awan berupa noda buram | Awan berbentuk, dengan dasar datar dan sisi terang |
| Matahari dengan lingkaran cahaya kusam | Cahaya putih hangat yang memudar halus |
| Cipratan air berupa kotak | Tetesan bulat yang mengikuti arah gerak |
| Asap berupa deretan bola | Kepulan yang menyatu |
| Lidah api berbentuk tetesan di udara | Hanya muncul dekat tanah |
| Tanah abu-abu kosong | Lapisan tanah dan batu |
| Gunung bergelombang seragam | Punggung gunung lebih tajam |
| Ikon pesawat generik | Ikon Finch dari game |
| Deskripsi teknis seperti "soft-body structural crash physics" | Kalimat biasa |

Yang sengaja dibiarkan: kartu pilihan di menu masih berupa kotak seragam. Bentuknya umum, tetapi mudah dibaca di HP.

Tidak ada gambar buatan AI di dalam game. Semua gambar digambar oleh kode, dan kedua huruf Barlow memakai lisensi SIL OFL yang disertakan di `fonts/OFL.txt`.

## Sumber
- [Batas API target](https://support.google.com/googleplay/android-developer/answer/11926878?hl=en)
- [Uji tertutup untuk akun pribadi](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en)
- [Gambar toko](https://support.google.com/googleplay/android-developer/answer/9866151?hl=en)
- [Target umur](https://support.google.com/googleplay/android-developer/answer/9867159?hl=en)
- [Keamanan data](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en)
- [Pendaftaran akun](https://support.google.com/googleplay/android-developer/answer/6112435?hl=en)
- [IGRS dihentikan sementara, The Jakarta Post](https://www.thejakartapost.com/business/2026/04/19/indonesia-suspends-game-rating-system-after-data-breach.html)
