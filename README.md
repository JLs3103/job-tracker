# Kerja IT — Personal Job Tracker

Aplikasi pelacak lamaran kerja dan pencari lowongan IT pribadi berbasis **ASP.NET Core (.NET 10)**, **SQLite (EF Core)**, dan **React + TypeScript (Vite)**.

## Fitur Utama

1. **Dashboard (`/`)**
   - Ringkasan KPI (`Total Lamaran`, `Tahap Lanjut`, `Perlu Follow-Up >=7 Hari`, `Pipeline & Sumber`).
   - Grafik `Channel Lamaran` (paginasi) dan `Aktivitas Bulanan (6 Bulan Terakhir)`.
   - Pengingat **Interview Mendatang**, antrean **Perlu Follow-Up** (dengan pencarian, paginasi, aksi **Sudah Follow-Up**, dan pintasan **Tanya AI**).
   - **Backup & Export Data:** Backup/Restore penuh (`JSON`, mode *Merge* atau *Replace*) dan export daftar lamaran ke **Excel (`.xlsx`)** terformat.
   - Pengaturan **Auto-Refresh & Telegram** (penjadwalan otomatis di background + notifikasi Telegram untuk loker baru maupun ringkasan saat belum ada loker baru).

2. **Lowongan IT (`/jobs`)**
   - Mengambil lowongan dari berbagai portal kerja Indonesia, memfilter sesuai **Target Kerja** & **Profil CV**, lalu mengekstrak detail dan skor kecocokan CV menggunakan AI (Ollama lokal / Gemini).
   - Mendukung **Coba ekstrak ulang**, simpan lowongan, dan **Tandai Dilamar** yang otomatis tersinkron ke Career Tracker.

3. **Career Tracker (`/career/applied`, `/career/ongoing`, `/career/sites`)**
   - **Job Applied:** Kelola status tahap, hasil (`In Progress`, `Accepted`, `Rejected`), catatan & jadwal interview, peringatan duplikat, aksi **Sudah Follow-Up**, timeline **Riwayat**, dan **Export Excel (`.xlsx`)**.
   - **On Going:** Bookmark lowongan sementara sebelum dilamar.
   - **Career Site:** Daftar portal karir perusahaan dengan drag-and-drop urutan dan edit link inline.

4. **Cover Letter Generator (`/cover-letter`)**
   - Membuat surat lamaran ATS-friendly (Bahasa Indonesia / Inggris) dari teks atau screenshot JD (`Ctrl+V` / drag & drop / upload gambar), lengkap dengan export **Word (`.docx`)** dan **PDF**.

5. **AI Assistant (`/assistant`)**
   - **Chat Copilot:** Asisten tanya-jawab & simulasi interview berbasis konteks Profil CV serta data Career Tracker.
   - **Interview Prep & CV Fit:** Analisis skor kecocokan CV, kekuatan & gap, serta latihan pertanyaan HR/Teknis/Studi Kasus dari konteks lamaran, deskripsi teks, maupun screenshot JD.

---

## Cara Menjalankan

**Prasyarat:** `.NET 10 SDK`, `Node.js`, dan `npm`.

- **Mode Pengembangan (Windows):** jalankan `run.bat` atau `.\run.ps1` di PowerShell.
- **Mode Pengembangan (Linux/macOS):** jalankan `bash ./run.sh`.
- **Aplikasi Desktop Windows (`.exe` / System Tray):** jalankan `.\build-exe.ps1` untuk mem-build `.exe` siap pakai.

Launcher akan mem-build backend, memasang dependensi frontend jika belum ada, menerapkan migrasi SQLite otomatis ke `jobs.db`, lalu menjalankan kedua layanan:
- **Aplikasi:** `http://localhost:5173`
- **Backend API:** `http://localhost:5227`
- **OpenAPI:** `http://localhost:5227/openapi/v1.json`

Tekan `Ctrl+C` untuk menghentikan layanan.

---

## Konfigurasi AI & Telegram

- **AI Provider:** Ekstraksi lowongan mencoba **Ollama** lokal terlebih dahulu (default `qwen3:4b` di `http://localhost:11434`) dan otomatis fallback ke **Gemini** (dengan retry otomatis) jika `Ai:GeminiApiKey` dikonfigurasi di `backend/appsettings.Development.json` atau environment variable. Fitur Cover Letter dan AI Assistant menggunakan Gemini terlebih dahulu lalu Ollama sebagai fallback.
- **Telegram Notifikasi (Opsional):** Buat bot lewat `@BotFather` di Telegram, klik **Start** pada bot Anda, lalu masukkan **Bot Token** dan **Chat ID** melalui tombol **Auto-Refresh & Telegram** di halaman Dashboard (tersimpan lokal di `jobs.db`).

---

## Menjalankan Pengujian

```powershell
# Backend unit tests
dotnet test backend.Tests/backend.Tests.csproj

# Frontend typecheck, build, & lint
Set-Location frontend
npx tsc -b
npx vite build --emptyOutDir false
npm run lint
```
