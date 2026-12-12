export type LetterCategory =
  | 'Pemberitahuan'
  | 'Undangan'
  | 'Surat Keterangan'
  | 'Surat Tugas'
  | 'Lainnya';

export interface LetterEventDetails {
  enabled: boolean;
  dayDate: string;
  time: string;
  location: string;
  agenda: string;
}

export interface LetterDocument {
  id: string;
  category: LetterCategory;
  letterNumber: string;
  attachment: string;
  subject: string; // Perihal
  city: string;
  letterDate: string; // YYYY-MM-DD
  recipientTitle: string; // Kepada Yth.
  recipientPlace: string; // di Tempat / alamat
  body: string; // Supports <b>, <i>, <u> and \n
  eventDetails: LetterEventDetails;
  closingText: string;
  signerRole: string;
  signerName: string;
  signerSignaturePng?: string;
  secondarySignerEnabled: boolean;
  secondarySignerRole: string;
  secondarySignerName: string;
  secondarySignerSignaturePng?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface LetterTemplatePreset {
  category: LetterCategory;
  label: string;
  description: string;
  subject: string;
  recipientTitle: string;
  recipientPlace: string;
  body: string;
  eventDetails: LetterEventDetails;
  closingText: string;
}

export const LETTER_TEMPLATES: LetterTemplatePreset[] = [
  {
    category: 'Pemberitahuan',
    label: 'Surat Pemberitahuan / Edaran',
    description: 'Edaran resmi untuk orang tua/wali santri terkait jadwal, libur, atau ujian.',
    subject: 'Pemberitahuan Kegiatan TPQ Nurul Karomah',
    recipientTitle: 'Bapak/Ibu Orang Tua / Wali Santri TPQ Nurul Karomah',
    recipientPlace: 'di Tempat',
    body:
      "<i>Assalamu'alaikum Warahmatullahi Wabarakatuh.</i>\n\n" +
      'Segala puji bagi Allah SWT yang telah melimpahkan rahmat dan hidayah-Nya kepada kita semua. Shalawat serta salam semoga senantiasa tercurah kepada junjungan kita Nabi Muhammad SAW.\n\n' +
      'Sehubungan dengan akan dilaksanakannya kegiatan di <b>TPQ Nurul Karomah</b>, bersama ini kami memberitahukan kepada Bapak/Ibu Orang Tua/Wali Santri mengenai jadwal pelaksanaan sebagai berikut:',
    eventDetails: {
      enabled: true,
      dayDate: 'Senin, 15 Desember 2026',
      time: '16.00 WIB s.d. Selesai',
      location: 'Aula TPQ Nurul Karomah',
      agenda: 'Pelaksanaan Ujian Semester Santri',
    },
    closingText:
      'Demikian surat pemberitahuan ini kami sampaikan. Atas perhatian dan kerja sama Bapak/Ibu kami ucapkan terima kasih.\n\n<i>Wassalamu\'alaikum Warahmatullahi Wabarakatuh.</i>',
  },
  {
    category: 'Undangan',
    label: 'Surat Undangan Rapat / Acara',
    description: 'Undangan resmi rapat wali santri, pengajian, atau wisuda/imtihan.',
    subject: 'Undangan Pertemuan Wali Santri',
    recipientTitle: 'Bapak/Ibu Orang Tua / Wali Santri',
    recipientPlace: 'di Tempat',
    body:
      "<i>Assalamu'alaikum Warahmatullahi Wabarakatuh.</i>\n\n" +
      'Dengan memohon rahmat dan ridho Allah SWT, kami mengharap kehadiran Bapak/Ibu Orang Tua/Wali Santri TPQ Nurul Karomah pada acara yang insyaAllah akan dilaksanakan pada:',
    eventDetails: {
      enabled: true,
      dayDate: 'Minggu, 20 Desember 2026',
      time: '08.30 WIB s.d. Selesai',
      location: 'TPQ Nurul Karomah, Tarumajaya',
      agenda: 'Rapat Evaluasi Belajar & Pembagian Rapot Santri',
    },
    closingText:
      'Mengingat pentingnya acara tersebut, kami sangat mengharapkan kehadiran Bapak/Ibu tepat pada waktunya. Atas perhatian dan kehadirannya kami ucapkan <i>jazakumullahu khairan katsiran</i>.\n\n<i>Wassalamu\'alaikum Warahmatullahi Wabarakatuh.</i>',
  },
  {
    category: 'Surat Keterangan',
    label: 'Surat Keterangan Aktif Santri',
    description: 'Keterangan resmi bahwa santri aktif mengaji di TPQ Nurul Karomah.',
    subject: 'Surat Keterangan Aktif Mengaji',
    recipientTitle: 'Pihak yang Berkepentingan',
    recipientPlace: 'di Tempat',
    body:
      "<i>Assalamu'alaikum Warahmatullahi Wabarakatuh.</i>\n\n" +
      'Yang bertanda tangan di bawah ini, Kepala Taman Pendidikan Al-Qur\'an (TPQ) Nurul Karomah, menerangkan dengan sesungguhnya bahwa:\n\n' +
      '<b>Nama Santri :</b> ..................................................\n' +
      '<b>NIS :</b> ..................................................\n' +
      '<b>Kelas / Jilid :</b> ..................................................\n' +
      '<b>Nama Orang Tua / Wali :</b> ..................................................\n\n' +
      'Adalah benar santri tersebut di atas terdaftar dan <b>aktif mengikuti kegiatan belajar mengaji</b> di TPQ Nurul Karomah pada Tahun Ajaran 2025/2026.',
    eventDetails: {
      enabled: false,
      dayDate: '',
      time: '',
      location: '',
      agenda: '',
    },
    closingText:
      'Demikian surat keterangan ini dibuat dengan sebenarnya agar dapat dipergunakan sebagaimana mestinya.\n\n<i>Wassalamu\'alaikum Warahmatullahi Wabarakatuh.</i>',
  },
  {
    category: 'Surat Tugas',
    label: 'Surat Tugas Guru / Panitia',
    description: 'Penugasan resmi bagi pengajar atau panitia kegiatan TPQ.',
    subject: 'Surat Tugas Panitia / Pengajar',
    recipientTitle: 'Ustadz / Ustadzah Pengajar TPQ Nurul Karomah',
    recipientPlace: 'di Tempat',
    body:
      "<i>Assalamu'alaikum Warahmatullahi Wabarakatuh.</i>\n\n" +
      'Dalam rangka kelancaran pelaksanaan program kerja TPQ Nurul Karomah, dengan ini Kepala TPQ Nurul Karomah memberikan tugas kepada:\n\n' +
      '<b>Nama :</b> ..................................................\n' +
      '<b>Jabatan / Kelas :</b> ..................................................\n\n' +
      'Untuk melaksanakan tugas sebagai <b>..................................................</b> pada kegiatan yang dilaksanakan pada:',
    eventDetails: {
      enabled: true,
      dayDate: 'Sabtu, 19 Desember 2026',
      time: '08.00 WIB s.d. Selesai',
      location: 'TPQ Nurul Karomah',
      agenda: 'Pelaksanaan Kegiatan TPQ',
    },
    closingText:
      'Demikian surat tugas ini diberikan untuk dilaksanakan dengan penuh tanggung jawab.\n\n<i>Wassalamu\'alaikum Warahmatullahi Wabarakatuh.</i>',
  },
  {
    category: 'Lainnya',
    label: 'Surat Kosong (Custom)',
    description: 'Mulai dari template kosong dan isi sesuai kebutuhan.',
    subject: '',
    recipientTitle: '',
    recipientPlace: 'di Tempat',
    body: "<i>Assalamu'alaikum Warahmatullahi Wabarakatuh.</i>\n\n",
    eventDetails: {
      enabled: false,
      dayDate: '',
      time: '',
      location: '',
      agenda: '',
    },
    closingText:
      "Demikian surat ini kami sampaikan, atas perhatiannya kami ucapkan terima kasih.\n\n<i>Wassalamu'alaikum Warahmatullahi Wabarakatuh.</i>",
  },
];

export function suggestLetterNumber(seq = 1): string {
  const now = new Date();
  const romanMonths = [
    'I', 'II', 'III', 'IV', 'V', 'VI',
    'VII', 'VIII', 'IX', 'X', 'XI', 'XII',
  ];
  const monthRoman = romanMonths[now.getMonth()] || 'I';
  const padded = String(seq).padStart(3, '0');
  return `${padded}/TPQ-NK/${monthRoman}/${now.getFullYear()}`;
}

export function createLetterFromPreset(
  preset: LetterTemplatePreset,
  createdBy: string,
  seq = 1
): Omit<LetterDocument, 'id' | 'createdAt' | 'updatedAt'> {
  const today = new Date().toISOString().split('T')[0];
  return {
    category: preset.category,
    letterNumber: suggestLetterNumber(seq),
    attachment: '-',
    subject: preset.subject,
    city: 'Bekasi',
    letterDate: today,
    recipientTitle: preset.recipientTitle,
    recipientPlace: preset.recipientPlace,
    body: preset.body,
    eventDetails: { ...preset.eventDetails },
    closingText: preset.closingText,
    signerRole: 'Kepala TPQ Nurul Karomah',
    signerName: 'Kepala TPQ Nurul Karomah',
    secondarySignerEnabled: false,
    secondarySignerRole: 'Sekretaris TPQ',
    secondarySignerName: '',
    createdBy,
  };
}

export function formatIndonesianLetterDate(dateStr: string): string {
  if (!dateStr) return '..............................';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}
