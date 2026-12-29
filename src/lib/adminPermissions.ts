export interface AdminFeatureDef {
  path: string;
  label: string;
  group: 'Akademik' | 'Keuangan & Operasional' | 'Sistem';
}

export const ADMIN_FEATURE_DEFS: AdminFeatureDef[] = [
  { path: '/admin/guru', label: 'Data Guru', group: 'Akademik' },
  { path: '/admin/santri', label: 'Data Santri', group: 'Akademik' },
  { path: '/admin/kelas', label: 'Manajemen Kelas', group: 'Akademik' },
  { path: '/admin/kalender', label: 'Kalender Akademik', group: 'Akademik' },
  { path: '/admin/ujian', label: 'Bank Soal & Ujian', group: 'Akademik' },
  { path: '/admin/rapot', label: 'Rapot Santri', group: 'Akademik' },
  { path: '/admin/materi', label: 'Materi Belajar', group: 'Akademik' },
  { path: '/admin/absensi', label: 'Absensi Harian', group: 'Keuangan & Operasional' },
  { path: '/admin/rekap', label: 'Rekap Absensi', group: 'Keuangan & Operasional' },
  { path: '/admin/pembayaran', label: 'Pembayaran & Kas', group: 'Keuangan & Operasional' },
  { path: '/admin/surat', label: 'Buat Surat Resmi', group: 'Keuangan & Operasional' },
  { path: '/admin/pesan', label: 'Pesan Grup', group: 'Keuangan & Operasional' },
  { path: '/admin/galeri', label: 'Galeri Kegiatan', group: 'Sistem' },
  { path: '/admin/audit', label: 'Audit Log', group: 'Sistem' },
  { path: '/admin/pengaturan', label: 'Pengaturan Sistem', group: 'Sistem' },
];

export const ALL_ADMIN_FEATURE_PATHS = ADMIN_FEATURE_DEFS.map((f) => f.path);

export function isDeveloperAccount(username?: string | null): boolean {
  return String(username || '').trim().toLowerCase() === 'kemaldev';
}

export function canAdminAccessPath(
  username: string | undefined,
  allowedFeatures: string[] | null | undefined,
  path: string
): boolean {
  if (isDeveloperAccount(username)) return true;
  if (path === '/admin') return true;
  // If allowedFeatures has not been explicitly restricted by developer, allow all
  if (!Array.isArray(allowedFeatures)) return true;
  return allowedFeatures.includes(path);
}
