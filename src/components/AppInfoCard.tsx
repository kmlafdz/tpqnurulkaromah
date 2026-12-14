import { Info, CheckCircle2, ExternalLink } from '@/components/VadivamIcons';
import { CURRENT_APP_VERSION } from '@/lib/appVersion';

const FEATURES = [
  'Memantau kehadiran harian & ringkasan absensi santri',
  'Mengakses rapot nilai, catatan guru, dan materi belajar',
  'Melihat kalender akademik, pengumuman, dan tagihan/riwayat pembayaran',
  'Berkomunikasi langsung melalui grup pesan TPQ dan notifikasi pengingat otomatis',
];

export default function AppInfoCard() {
  return (
    <div className="bg-white rounded-3xl p-5 border border-gray-100 shadow-sm space-y-4">
      <div className="flex items-start gap-3">
        <div className="w-11 h-11 rounded-2xl bg-purple-50 border border-purple-100 p-1.5 flex items-center justify-center shrink-0">
          <img src="/logo_tpq.png" alt="Logo TPQ Nurul Karomah" className="w-full h-full object-contain" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-sm font-black text-[#2E0B85] leading-tight">TPQ Nurul Karomah</h3>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-[#5A29D6]">
              Versi {CURRENT_APP_VERSION}
            </span>
          </div>
          <p className="text-[11px] text-slate-500 font-medium mt-0.5">
            Aplikasi Resmi Akademik &amp; Komunikasi TPQ
          </p>
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-xs text-slate-600 leading-relaxed">
          Aplikasi pendamping belajar santri TPQ Nurul Karomah untuk memudahkan wali santri dan pengajar dalam:
        </p>
        <ul className="space-y-1.5">
          {FEATURES.map((item) => (
            <li key={item} className="flex items-start gap-2 text-xs text-slate-600 leading-snug">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#5A29D6] shrink-0 mt-0.5" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-2xl bg-purple-50/70 border border-purple-100 text-xs">
        <span className="font-semibold text-slate-600 flex items-center gap-1.5">
          <Info className="w-3.5 h-3.5 text-[#5A29D6]" />
          Website Resmi
        </span>
        <a
          href="https://tpqnurulkaromah.my.id"
          target="_blank"
          rel="noopener noreferrer"
          className="font-bold text-[#5A29D6] hover:underline inline-flex items-center gap-1"
        >
          tpqnurulkaromah.my.id
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>

      <div className="pt-3 border-t border-gray-100">
        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2.5">
          Dikembangkan oleh
        </p>
        <div className="flex items-center gap-3">
          <img
            src="/images/kml.jpg"
            alt="Muhammad Kamal Afrilidzi"
            className="w-12 h-12 rounded-full object-cover ring-2 ring-purple-100 shrink-0 shadow-xs"
          />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-black text-slate-800 truncate">
              Muhammad Kamal Afrilidzi
            </p>
            <p className="text-[11px] text-slate-500 font-medium">
              Pengembang Aplikasi TPQ Nurul Karomah
            </p>
            <a
              href="https://github.com/kmlafdz"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-bold text-[#5A29D6] hover:underline mt-0.5"
            >
              github.com/kmlafdz
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
