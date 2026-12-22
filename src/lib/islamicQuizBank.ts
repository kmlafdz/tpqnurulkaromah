export type GameDifficulty = 'mudah' | 'sedang' | 'sulit';
export type QuizTopic = 'Akidah' | 'Fiqih' | 'Al-Quran' | 'Sirah' | 'Akhlak';

export interface IslamicQuizQuestion {
  id: string;
  question: string;
  options: [string, string, string];
  correctIndex: 0 | 1 | 2;
  difficulty: GameDifficulty;
  gradeRange: 'SD 1-3' | 'SD 4-6' | 'SMP 1-3';
  topic: QuizTopic;
}

type RawQ = [string, string, string, string, QuizTopic];

function buildQuestions(
  raw: RawQ[],
  difficulty: GameDifficulty,
  gradeRange: 'SD 1-3' | 'SD 4-6' | 'SMP 1-3',
  prefix: string
): IslamicQuizQuestion[] {
  return raw.map(([question, correct, wrong1, wrong2, topic], idx) => ({
    id: `${prefix}_${idx + 1}`,
    question,
    options: [correct, wrong1, wrong2],
    correctIndex: 0,
    difficulty,
    gradeRange,
    topic,
  }));
}

// ── MUDAH (SD Kelas 1 - 3): 52 Soal ──────────────────────────────────────────
const MUDAH_RAW: RawQ[] = [
  ['Rukun Islam yang pertama adalah...', 'Syahadat', 'Shalat', 'Puasa', 'Akidah'],
  ['Jumlah Rukun Islam ada berapa?', '5 perkara', '6 perkara', '4 perkara', 'Akidah'],
  ['Jumlah Rukun Iman ada berapa?', '6 perkara', '5 perkara', '7 perkara', 'Akidah'],
  ['Kitab suci umat Islam adalah...', 'Al-Quran', 'Taurat', 'Zabur', 'Akidah'],
  ['Nabi terakhir yang diutus Allah adalah...', 'Nabi Muhammad', 'Nabi Isa', 'Nabi Musa', 'Sirah'],
  ['Shalat wajib dalam sehari semalam ada...', '5 waktu', '3 waktu', '7 waktu', 'Fiqih'],
  ['Jumlah rakaat shalat Subuh adalah...', '2 rakaat', '3 rakaat', '4 rakaat', 'Fiqih'],
  ['Jumlah rakaat shalat Maghrib adalah...', '3 rakaat', '2 rakaat', '4 rakaat', 'Fiqih'],
  ['Jumlah rakaat shalat Dzuhur adalah...', '4 rakaat', '2 rakaat', '3 rakaat', 'Fiqih'],
  ['Jumlah rakaat shalat Ashar adalah...', '4 rakaat', '3 rakaat', '2 rakaat', 'Fiqih'],
  ['Jumlah rakaat shalat Isya adalah...', '4 rakaat', '3 rakaat', '2 rakaat', 'Fiqih'],
  ['Sebelum melaksanakan shalat kita wajib...', 'Berwudhu', 'Makan dulu', 'Tidur dulu', 'Fiqih'],
  ['Arah kiblat umat Islam menghadap ke...', 'Ka\'bah', 'Madinah', 'Palestina', 'Fiqih'],
  ['Puasa wajib dilakukan pada bulan...', 'Ramadhan', 'Syawal', 'Rajab', 'Fiqih'],
  ['Surat pembuka dalam Al-Quran adalah...', 'Al-Fatihah', 'Al-Ikhlas', 'An-Nas', 'Al-Quran'],
  ['Arti dari "Bismillahirrahmanirrahim" dimulai dengan...', 'Dengan nama Allah', 'Segala puji', 'Maha Suci Allah', 'Al-Quran'],
  ['Kalimat pujian "Alhamdulillah" artinya...', 'Segala puji bagi Allah', 'Allah Maha Besar', 'Maha Suci Allah', 'Akhlak'],
  ['Kalimat "Subhanallah" artinya...', 'Maha Suci Allah', 'Allah Maha Besar', 'Segala puji Allah', 'Akhlak'],
  ['Kalimat "Allahu Akbar" artinya...', 'Allah Maha Besar', 'Maha Suci Allah', 'Mohon ampun', 'Akhlak'],
  ['Saat berbuat salah kita mengucapkan...', 'Astaghfirullah', 'Alhamdulillah', 'Masya Allah', 'Akhlak'],
  ['Saat bertemu sesama muslim kita ucapkan...', 'Assalamu\'alaikum', 'Selamat tidur', 'Permisi saja', 'Akhlak'],
  ['Sebelum makan kita sebaiknya membaca...', 'Doa sebelum makan', 'Doa tidur', 'Doa bepergian', 'Akhlak'],
  ['Makan dan minum disunnahkan memakai tangan...', 'Kanan', 'Kiri', 'Bebas saja', 'Akhlak'],
  ['Manusia pertama yang diciptakan Allah adalah...', 'Nabi Adam AS', 'Nabi Nuh AS', 'Nabi Ibrahim AS', 'Sirah'],
  ['Ayah Nabi Muhammad SAW bernama...', 'Abdullah', 'Abu Thalib', 'Abdul Muthalib', 'Sirah'],
  ['Ibu Nabi Muhammad SAW bernama...', 'Aminah', 'Khadijah', 'Halimah', 'Sirah'],
  ['Nabi Muhammad SAW lahir di kota...', 'Makkah', 'Madinah', 'Mesir', 'Sirah'],
  ['Nabi yang membuat perahu besar saat banjir adalah...', 'Nabi Nuh AS', 'Nabi Musa AS', 'Nabi Yunus AS', 'Sirah'],
  ['Nabi yang ditelan ikan paus adalah...', 'Nabi Yunus AS', 'Nabi Yusuf AS', 'Nabi Daud AS', 'Sirah'],
  ['Surat Al-Ikhlas terdiri dari berapa ayat?', '4 ayat', '3 ayat', '5 ayat', 'Al-Quran'],
  ['Surat Al-Kautsar terdiri dari berapa ayat?', '3 ayat', '4 ayat', '5 ayat', 'Al-Quran'],
  ['Surat An-Nas adalah surat urutan ke...', 'Terakhir (114)', 'Pertama (1)', 'Kedua (2)', 'Al-Quran'],
  ['Surat Al-Fatihah terdiri dari berapa ayat?', '7 ayat', '5 ayat', '6 ayat', 'Al-Quran'],
  ['Malaikat diciptakan Allah dari...', 'Cahaya (Nur)', 'Tanah', 'Api', 'Akidah'],
  ['Malaikat yang bertugas menyampaikan wahyu adalah...', 'Jibril', 'Mikail', 'Israfil', 'Akidah'],
  ['Rukun Islam yang kedua adalah...', 'Shalat', 'Zakat', 'Haji', 'Akidah'],
  ['Rukun Islam yang ketiga adalah...', 'Zakat', 'Puasa', 'Haji', 'Akidah'],
  ['Rukun Islam yang keempat adalah...', 'Puasa', 'Shalat', 'Syahadat', 'Akidah'],
  ['Rukun Islam yang kelima adalah...', 'Haji bagi mampu', 'Puasa', 'Zakat', 'Akidah'],
  ['Hari raya setelah puasa Ramadhan adalah...', 'Idul Fitri', 'Idul Adha', 'Maulid Nabi', 'Fiqih'],
  ['Hari raya kurban disebut...', 'Idul Adha', 'Idul Fitri', 'Isra Miraj', 'Fiqih'],
  ['Anggota tubuh yang pertama dibasuh saat wudhu (rukun) adalah...', 'Wajah', 'Kaki', 'Telinga', 'Fiqih'],
  ['Gerakan membungkuk dalam shalat disebut...', 'Rukuk', 'Sujud', 'I\'tidal', 'Fiqih'],
  ['Gerakan meletakkan dahi ke lantai saat shalat disebut...', 'Sujud', 'Rukuk', 'Tasyahud', 'Fiqih'],
  ['Bersikap jujur adalah contoh akhlak...', 'Terpuji', 'Tercela', 'Biasa saja', 'Akhlak'],
  ['Berbakti kepada orang tua disebut...', 'Birrul Walidain', 'Silaturahmi', 'Tawakal', 'Akhlak'],
  ['Berbohong termasuk perbuatan yang...', 'Dilarang Allah', 'Disukai Allah', 'Boleh dilakukan', 'Akhlak'],
  ['Allah Maha Pengasih adalah arti Asmaul Husna...', 'Ar-Rahman', 'Al-Malik', 'Al-Quddus', 'Akidah'],
  ['Allah Maha Penyayang adalah arti Asmaul Husna...', 'Ar-Rahim', 'Al-Aziz', 'As-Salam', 'Akidah'],
  ['Allah Maha Esa adalah arti dari...', 'Al-Ahad', 'Al-Alim', 'Al-Basir', 'Akidah'],
  ['Ketika masuk masjid kita mendahulukan kaki...', 'Kanan', 'Kiri', 'Bersamaan', 'Akhlak'],
  ['Ketika masuk kamar mandi kita mendahulukan kaki...', 'Kiri', 'Kanan', 'Melompat', 'Akhlak'],
];

// ── SEDANG (SD Kelas 4 - 6): 52 Soal ─────────────────────────────────────────
const SEDANG_RAW: RawQ[] = [
  ['Jumlah Nabi dan Rasul yang wajib diketahui ada...', '25 orang', '10 orang', '99 orang', 'Akidah'],
  ['Jumlah Asmaul Husna yang wajib kita kenal ada...', '99 nama', '25 nama', '50 nama', 'Akidah'],
  ['Malaikat yang bertugas membagi rezeki & menurunkan hujan adalah...', 'Mikail', 'Jibril', 'Izrail', 'Akidah'],
  ['Malaikat yang bertugas meniup sangkakala adalah...', 'Israfil', 'Izrail', 'Malik', 'Akidah'],
  ['Malaikat yang bertugas mencabut nyawa adalah...', 'Izrail', 'Munkar', 'Ridwan', 'Akidah'],
  ['Malaikat pencatat amal baik manusia adalah...', 'Raqib', 'Atid', 'Malik', 'Akidah'],
  ['Malaikat pencatat amal buruk manusia adalah...', 'Atid', 'Raqib', 'Nakir', 'Akidah'],
  ['Malaikat penjaga pintu surga adalah...', 'Ridwan', 'Malik', 'Munkar', 'Akidah'],
  ['Malaikat penjaga pintu neraka adalah...', 'Malik', 'Ridwan', 'Israfil', 'Akidah'],
  ['Kitab Taurat diturunkan Allah kepada...', 'Nabi Musa AS', 'Nabi Daud AS', 'Nabi Isa AS', 'Akidah'],
  ['Kitab Zabur diturunkan Allah kepada...', 'Nabi Daud AS', 'Nabi Musa AS', 'Nabi Ibrahim AS', 'Akidah'],
  ['Kitab Injil diturunkan Allah kepada...', 'Nabi Isa AS', 'Nabi Daud AS', 'Nabi Sulaiman AS', 'Akidah'],
  ['Asmaul Husna "Al-Malik" artinya Allah Maha...', 'Merajai', 'Suci', 'Melihat', 'Akidah'],
  ['Asmaul Husna "Al-Quddus" artinya Allah Maha...', 'Suci', 'Mendengar', 'Mengetahui', 'Akidah'],
  ['Asmaul Husna "As-Sami\'" artinya Allah Maha...', 'Mendengar', 'Melihat', 'Pencipta', 'Akidah'],
  ['Asmaul Husna "Al-Bashir" artinya Allah Maha...', 'Melihat', 'Mendengar', 'Kuat', 'Akidah'],
  ['Asmaul Husna "Al-Alim" artinya Allah Maha...', 'Mengetahui', 'Adil', 'Bijaksana', 'Akidah'],
  ['Gelar Nabi Muhammad SAW karena kejujurannya adalah...', 'Al-Amin', 'Al-Faruq', 'As-Siddiq', 'Sirah'],
  ['Khalifah pertama setelah wafatnya Rasulullah SAW adalah...', 'Abu Bakar', 'Umar bin Khattab', 'Ali bin Abi Thalib', 'Sirah'],
  ['Khalifah kedua yang bergelar Al-Faruq adalah...', 'Umar bin Khattab', 'Utsman bin Affan', 'Abu Bakar', 'Sirah'],
  ['Khalifah ketiga yang membukukan mushaf Al-Quran adalah...', 'Utsman bin Affan', 'Ali bin Abi Thalib', 'Umar bin Khattab', 'Sirah'],
  ['Khalifah keempat yang juga menantu Rasulullah adalah...', 'Ali bin Abi Thalib', 'Abu Bakar', 'Utsman bin Affan', 'Sirah'],
  ['Peristiwa perpindahan Nabi Muhammad dari Makkah ke Madinah disebut...', 'Hijrah', 'Isra Miraj', 'Fathu Makkah', 'Sirah'],
  ['Wahyu pertama yang diterima Nabi Muhammad adalah surat...', 'Al-Alaq 1-5', 'Al-Fatihah 1-7', 'Al-Muddatsir', 'Al-Quran'],
  ['Nabi Muhammad SAW menerima wahyu pertama di...', 'Gua Hira', 'Gua Tsur', 'Bukit Shafa', 'Sirah'],
  ['Malam yang lebih baik dari seribu bulan di Ramadhan disebut...', 'Lailatul Qadar', 'Nisfu Sya\'ban', 'Asyura', 'Fiqih'],
  ['Zakat yang wajib dibayar menjelang Idul Fitri disebut...', 'Zakat Fitrah', 'Zakat Mal', 'Infaq', 'Fiqih'],
  ['Pengganti wudhu menggunakan debu suci saat tidak ada air disebut...', 'Tayamum', 'Istinja', 'Mandi wajib', 'Fiqih'],
  ['Shalat sunnah pada malam bulan Ramadhan disebut...', 'Shalat Tarawih', 'Shalat Dhuha', 'Shalat Istisqa', 'Fiqih'],
  ['Shalat sunnah di waktu pagi setelah matahari naik disebut...', 'Shalat Dhuha', 'Shalat Tahajud', 'Shalat Witir', 'Fiqih'],
  ['Shalat sunnah di sepertiga malam setelah tidur disebut...', 'Shalat Tahajud', 'Shalat Dhuha', 'Shalat Rawatib', 'Fiqih'],
  ['Shalat sunnah dengan jumlah rakaat ganjil penutup malam disebut...', 'Shalat Witir', 'Shalat Tarawih', 'Shalat Hajat', 'Fiqih'],
  ['Hukum bacaan Nun mati bertemu huruf Ba (ب) adalah...', 'Iqlab', 'Idzhar', 'Idgham', 'Al-Quran'],
  ['Huruf Qalqalah berjumlah 5, yaitu disingkat...', 'Baju Di Toko', 'Yanmu', 'Lam Ra', 'Al-Quran'],
  ['Hukum bacaan Nun mati bertemu huruf tenggorokan (ع غ ح خ ه ء) adalah...', 'Idzhar Halqi', 'Ikhfa Haqiqi', 'Iqlab', 'Al-Quran'],
  ['Idgham Bighunnah artinya memasukkan bacaan dengan...', 'Dengung', 'Jelas tanpa dengung', 'Memantul', 'Al-Quran'],
  ['Huruf Idgham Bilaghunnah hanya ada dua, yaitu...', 'Lam dan Ra', 'Mim dan Nun', 'Wau dan Ya', 'Al-Quran'],
  ['Arti dari "Qalqalah" dalam ilmu tajwid adalah...', 'Memantul', 'Samar-samar', 'Panjang', 'Al-Quran'],
  ['Surat Al-Ma\'un menjelaskan tentang orang yang...', 'Mendustakan agama', 'Berperang', 'Berdagang', 'Al-Quran'],
  ['Surat Al-Fil menceritakan tentang pasukan...', 'Bergajah Abrahah', 'Bani Israil', 'Raja Fir\'aun', 'Al-Quran'],
  ['Nabi yang memiliki mukjizat tongkat menjadi ular adalah...', 'Nabi Musa AS', 'Nabi Ibrahim AS', 'Nabi Isa AS', 'Sirah'],
  ['Nabi yang tidak mempan dibakar api Raja Namrud adalah...', 'Nabi Ibrahim AS', 'Nabi Ismail AS', 'Nabi Luth AS', 'Sirah'],
  ['Nabi yang bisa berbicara dengan hewan dan jin adalah...', 'Nabi Sulaiman AS', 'Nabi Daud AS', 'Nabi Yahya AS', 'Sirah'],
  ['Sifat wajib bagi Rasul "Siddiq" artinya...', 'Benar / Jujur', 'Dapat dipercaya', 'Cerdas', 'Akidah'],
  ['Sifat wajib bagi Rasul "Amanah" artinya...', 'Dapat dipercaya', 'Menyampaikan', 'Jujur', 'Akidah'],
  ['Sifat wajib bagi Rasul "Tabligh" artinya...', 'Menyampaikan wahyu', 'Cerdas', 'Jujur', 'Akidah'],
  ['Sifat wajib bagi Rasul "Fathanah" artinya...', 'Cerdas', 'Dapat dipercaya', 'Menyampaikan', 'Akidah'],
  ['Menyerahkan segala hasil usaha kepada Allah disebut...', 'Tawakal', 'Takabur', 'Riya', 'Akhlak'],
  ['Sifat sombong dan merasa paling hebat disebut...', 'Takabur', 'Tawadhu', 'Qanaah', 'Akhlak'],
  ['Sikap rendah hati dan tidak sombong disebut...', 'Tawadhu', 'Hasad', 'Riya', 'Akhlak'],
  ['Beribadah supaya dipuji orang lain disebut...', 'Riya', 'Ikhlas', 'Sabar', 'Akhlak'],
  ['Menerima pemberian Allah dengan rela dan cukup disebut...', 'Qanaah', 'Tamak', 'Kikir', 'Akhlak'],
];

// ── SULIT (SMP Kelas 1 - 3): 52 Soal ─────────────────────────────────────────
const SULIT_RAW: RawQ[] = [
  ['Lima rasul yang memiliki keteguhan hati luar biasa disebut...', 'Ulul Azmi', 'Khulafaur Rasyidin', 'Ashabul Kahfi', 'Akidah'],
  ['Yang BUKAN termasuk rasul Ulul Azmi adalah...', 'Nabi Yusuf AS', 'Nabi Nuh AS', 'Nabi Ibrahim AS', 'Akidah'],
  ['Ketentuan Allah sejak zaman azali sebelum makhluk diciptakan disebut...', 'Qada', 'Qadar', 'Ikhtiar', 'Akidah'],
  ['Perwujudan ketetapan Allah dalam kehidupan nyata disebut...', 'Qadar', 'Qada', 'Tawakal', 'Akidah'],
  ['Takdir yang masih dapat diubah dengan doa dan ikhtiar disebut...', 'Takdir Muallaq', 'Takdir Mubram', 'Takdir Azali', 'Akidah'],
  ['Takdir yang pasti dan tidak dapat diubah seperti kematian disebut...', 'Takdir Mubram', 'Takdir Muallaq', 'Takdir Ikhtiari', 'Akidah'],
  ['Hari dibangkitkannya seluruh manusia dari alam kubur disebut...', 'Yaumul Ba\'ats', 'Yaumul Mizan', 'Yaumul Hisab', 'Akidah'],
  ['Hari ditimbangnya seluruh amal perbuatan manusia disebut...', 'Yaumul Mizan', 'Yaumul Mahsyar', 'Yaumul Ba\'ats', 'Akidah'],
  ['Hari dikumpulkannya manusia di padang luas setelah bangkit disebut...', 'Yaumul Mahsyar', 'Yaumul Jaza', 'Yaumul Barzakh', 'Akidah'],
  ['Alam penantian antara kematian hingga hari kiamat disebut...', 'Alam Barzakh', 'Alam Mahsyar', 'Alam Arwah', 'Akidah'],
  ['Meringkas shalat 4 rakaat menjadi 2 rakaat bagi musafir disebut...', 'Shalat Qashar', 'Shalat Jamak', 'Shalat Sunnah', 'Fiqih'],
  ['Menggabungkan dua shalat fardhu dalam satu waktu disebut...', 'Shalat Jamak', 'Shalat Qashar', 'Shalat Khauf', 'Fiqih'],
  ['Menggabungkan shalat Dzuhur & Ashar di waktu Dzuhur disebut...', 'Jamak Taqdim', 'Jamak Takhir', 'Qashar Murni', 'Fiqih'],
  ['Menggabungkan shalat Maghrib & Isya di waktu Isya disebut...', 'Jamak Takhir', 'Jamak Taqdim', 'Jamak Qashar', 'Fiqih'],
  ['Sujud yang dilakukan karena lupa rakaat shalat disebut...', 'Sujud Sahwi', 'Sujud Tilawah', 'Sujud Syukur', 'Fiqih'],
  ['Sujud yang dilakukan saat membaca ayat sajdah disebut...', 'Sujud Tilawah', 'Sujud Sahwi', 'Sujud Syukur', 'Fiqih'],
  ['Sujud sebagai tanda terima kasih atas nikmat Allah disebut...', 'Sujud Syukur', 'Sujud Tilawah', 'Sujud Sahwi', 'Fiqih'],
  ['Najis berat seperti air liur anjing yang dibasuh 7× (1× tanah) disebut...', 'Najis Mughallazah', 'Najis Mutawassithah', 'Najis Mukhaffafah', 'Fiqih'],
  ['Najis ringan seperti air kencing bayi laki-laki (<2 th, ASI saja) disebut...', 'Najis Mukhaffafah', 'Najis Mughallazah', 'Najis Mutawassithah', 'Fiqih'],
  ['Jumlah golongan (asnaf) yang berhak menerima zakat ada...', '8 golongan', '5 golongan', '10 golongan', 'Fiqih'],
  ['Orang yang baru masuk Islam dan berhak menerima zakat disebut...', 'Muallaf', 'Gharim', 'Ibnu Sabil', 'Fiqih'],
  ['Musafir yang kehabisan bekal dalam perjalanan ketaatan disebut...', 'Ibnu Sabil', 'Riqab', 'Amil', 'Fiqih'],
  ['Berlari-lari kecil antara Bukit Shafa dan Marwah saat haji disebut...', 'Sa\'i', 'Thawaf', 'Wukuf', 'Fiqih'],
  ['Mengelilingi Ka\'bah sebanyak 7 kali saat haji/umrah disebut...', 'Thawaf', 'Sa\'i', 'Tahallul', 'Fiqih'],
  ['Berdiam diri di Padang Arafah pada 9 Dzulhijjah disebut...', 'Wukuf', 'Mabit', 'Ihram', 'Fiqih'],
  ['Mencukur sebagian atau seluruh rambut sebagai penutup haji disebut...', 'Tahallul', 'Ihram', 'Miqat', 'Fiqih'],
  ['Penyembelihan hewan saat bayi lahir (2 kambing putra, 1 putri) disebut...', 'Aqiqah', 'Kurban', 'Dam', 'Fiqih'],
  ['Hukum bacaan Mim mati bertemu huruf Ba (ب) adalah...', 'Ikhfa Syafawi', 'Idgham Mimi', 'Idzhar Syafawi', 'Al-Quran'],
  ['Hukum bacaan Mim mati bertemu huruf Mim (م) adalah...', 'Idgham Mimi', 'Ikhfa Syafawi', 'Idzhar Syafawi', 'Al-Quran'],
  ['Hukum bacaan Mim mati bertemu selain Mim dan Ba adalah...', 'Idzhar Syafawi', 'Ikhfa Haqiqi', 'Iqlab', 'Al-Quran'],
  ['Panjang bacaan Mad Thabi\'i (Mad Asli) adalah...', '2 harakat', '4 harakat', '6 harakat', 'Al-Quran'],
  ['Mad Thabi\'i bertemu Hamzah dalam SATU kata disebut...', 'Mad Wajib Muttashil', 'Mad Jaiz Munfashil', 'Mad Aridh', 'Al-Quran'],
  ['Mad Thabi\'i bertemu Hamzah di kata BERBEDA disebut...', 'Mad Jaiz Munfashil', 'Mad Wajib Muttashil', 'Mad Iwadh', 'Al-Quran'],
  ['Alif Lam (ال) yang dibaca jelas seperti pada "Al-Qamar" disebut...', 'Al-Qamariyah', 'Asy-Syamsiyah', 'Idgham', 'Al-Quran'],
  ['Alif Lam (ال) yang melebur ke huruf berikutnya seperti "Asy-Syams" disebut...', 'Asy-Syamsiyah', 'Al-Qamariyah', 'Idzhar', 'Al-Quran'],
  ['Tanda waqaf "م" (Mim kecil) di atas ayat Al-Quran artinya...', 'Wajib berhenti', 'Dilarang berhenti', 'Boleh terus', 'Al-Quran'],
  ['Tanda waqaf "لا" (Lam Alif) dalam Al-Quran artinya...', 'Dilarang berhenti', 'Harus berhenti', 'Berhenti sebentar', 'Al-Quran'],
  ['Surat yang diturunkan sebelum Nabi hijrah ke Madinah disebut...', 'Makkiyah', 'Madaniyah', 'Hijriyah', 'Al-Quran'],
  ['Sumber hukum Islam kedua setelah Al-Quran adalah...', 'Al-Hadits / Sunnah', 'Ijtihad', 'Qiyas', 'Fiqih'],
  ['Hadits yang berasal dari perkataan Nabi Muhammad disebut...', 'Hadits Qauliyah', 'Hadits Fi\'liyah', 'Hadits Taqririyah', 'Al-Quran'],
  ['Pendiri Dinasti Bani Umayyah di Damaskus adalah...', 'Muawiyah bin Abi Sufyan', 'Harun Ar-Rasyid', 'Umar bin Abdul Aziz', 'Sirah'],
  ['Pusat ilmu pengetahuan "Baitul Hikmah" didirikan pada masa...', 'Bani Abbasiyah', 'Bani Umayyah', 'Khulafaur Rasyidin', 'Sirah'],
  ['Khalifah Bani Abbasiyah yang membawa puncak keemasan ilmu adalah...', 'Harun Ar-Rasyid', 'Walid bin Abdul Malik', 'Yazid bin Muawiyah', 'Sirah'],
  ['Ilmuwan muslim bapak kedokteran penulis "Al-Qanun fi al-Tibb" adalah...', 'Ibnu Sina', 'Al-Khawarizmi', 'Al-Farabi', 'Sirah'],
  ['Ilmuwan muslim penemu Aljabar dan angka nol adalah...', 'Al-Khawarizmi', 'Ibnu Khaldun', 'Jabir bin Hayyan', 'Sirah'],
  ['Perjanjian damai antara kaum Muslimin dan Quraisy tahun 6 H adalah...', 'Perjanjian Hudaibiyah', 'Piagam Madinah', 'Bai\'at Aqabah', 'Sirah'],
  ['Perang besar pertama umat Islam pada 17 Ramadhan 2 H adalah...', 'Perang Badar', 'Perang Uhud', 'Perang Khandaq', 'Sirah'],
  ['Strategi menggali parit mengelilingi Madinah terjadi pada...', 'Perang Khandaq', 'Perang Badar', 'Perang Tabuk', 'Sirah'],
  ['Wali Songo yang berdakwah menggunakan media wayang adalah...', 'Sunan Kalijaga', 'Sunan Giri', 'Sunan Ampel', 'Sirah'],
  ['Kerajaan Islam pertama di Nusantara (Aceh) adalah...', 'Samudra Pasai', 'Demak', 'Mataram Islam', 'Sirah'],
  ['Menggunjing atau membicarakan aib orang lain di belakangnya disebut...', 'Ghibah', 'Fitnah', 'Namimah', 'Akhlak'],
  ['Mengadu domba antara dua pihak agar bermusuhan disebut...', 'Namimah', 'Ghibah', 'Su\'udzan', 'Akhlak'],
];

export const ISLAMIC_QUIZ_BANK: IslamicQuizQuestion[] = [
  ...buildQuestions(MUDAH_RAW, 'mudah', 'SD 1-3', 'm'),
  ...buildQuestions(SEDANG_RAW, 'sedang', 'SD 4-6', 's'),
  ...buildQuestions(SULIT_RAW, 'sulit', 'SMP 1-3', 'h'),
];

export interface ShuffledQuestion {
  id: string;
  question: string;
  options: [string, string, string];
  correctIndex: 0 | 1 | 2;
  topic: QuizTopic;
  gradeRange: 'SD 1-3' | 'SD 4-6' | 'SMP 1-3';
}

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Smart shuffle bag: guarantees zero repeated questions until the entire
 * difficulty pool is exhausted, and randomizes the 3 lane answer positions
 * every time a question is drawn.
 */
export class QuizShuffleBag {
  private pool: IslamicQuizQuestion[];
  private bag: IslamicQuizQuestion[] = [];

  constructor(difficulty: GameDifficulty) {
    this.pool = ISLAMIC_QUIZ_BANK.filter((q) => q.difficulty === difficulty);
    if (this.pool.length === 0) {
      this.pool = [...ISLAMIC_QUIZ_BANK];
    }
    this.refill();
  }

  private refill() {
    this.bag = shuffleArray(this.pool);
  }

  next(): ShuffledQuestion {
    if (this.bag.length === 0) {
      this.refill();
    }
    const q = this.bag.pop()!;
    const tagged = q.options.map((text, idx) => ({
      text,
      isCorrect: idx === q.correctIndex,
    }));
    const shuffled = shuffleArray(tagged);
    const correctIndex = shuffled.findIndex((item) => item.isCorrect) as 0 | 1 | 2;
    return {
      id: q.id,
      question: q.question,
      options: [shuffled[0].text, shuffled[1].text, shuffled[2].text],
      correctIndex,
      topic: q.topic,
      gradeRange: q.gradeRange,
    };
  }
}

export const DIFFICULTY_META: Record<
  GameDifficulty,
  {
    label: string;
    grade: string;
    multiplier: number;
    baseSpeed: number;
    maxSpeed: number;
    speedStep: number;
    gateSpacing: number;
    badgeClass: string;
    accentHex: string;
  }
> = {
  mudah: {
    label: 'Mudah',
    grade: 'SD Kelas 1–3',
    multiplier: 1,
    baseSpeed: 12.2,
    maxSpeed: 20.5,
    speedStep: 0.32,
    gateSpacing: 68,
    badgeClass: 'bg-emerald-100 text-emerald-700 border-emerald-200',
    accentHex: '#10b981',
  },
  sedang: {
    label: 'Sedang',
    grade: 'SD Kelas 4–6',
    multiplier: 1.5,
    baseSpeed: 15.0,
    maxSpeed: 25.0,
    speedStep: 0.42,
    gateSpacing: 64,
    badgeClass: 'bg-amber-100 text-amber-700 border-amber-200',
    accentHex: '#f59e0b',
  },
  sulit: {
    label: 'Sulit',
    grade: 'SMP Kelas 1–3',
    multiplier: 2,
    baseSpeed: 17.8,
    maxSpeed: 29.5,
    speedStep: 0.5,
    gateSpacing: 60,
    badgeClass: 'bg-rose-100 text-rose-700 border-rose-200',
    accentHex: '#f43f5e',
  },
};
