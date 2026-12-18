import { useRef, useState, useEffect } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import html2canvas from 'html2canvas';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { Button } from '@/components/ui/button';
import { Download } from '@/components/VadivamIcons';
import { downloadBlobOrDataUrl } from '@/lib/downloadFile';
import { useAlertConfirm } from './AlertConfirm';

interface IDCardProps {
  id: string; // NIP atau NIS
  name: string;
  role: 'GURU' | 'SANTRI';
  subText: string; // Kelas atau Jabatan
  photoUrl?: string;
}

interface SystemCardMeta {
  tpqName: string;
  address: string;
  whatsapp: string;
  principalName: string;
  academicYear: string;
}

const DEFAULT_META: SystemCardMeta = {
  tpqName: 'TPQ NURUL KAROMAH',
  address: 'Jl. Masjid Nurul Karomah No. 12',
  whatsapp: '+62 812-8080-4211',
  principalName: 'Kepala TPQ Nurul Karomah',
  academicYear: '2026 - 2027',
};

const CARD_BG_PATTERN =
  "url(\"data:image/svg+xml,%3Csvg width='64' height='64' viewBox='0 0 64 64' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' stroke='%236D28D9' stroke-opacity='0.045' stroke-width='1'%3E%3Cpath d='M32 6 L38 26 L58 32 L38 38 L32 58 L26 38 L6 32 L26 26 Z'/%3E%3Ccircle cx='32' cy='32' r='10'/%3E%3C/g%3E%3C/svg%3E\")";

const HEADER_BG_PATTERN =
  "url(\"data:image/svg+xml,%3Csvg width='48' height='48' viewBox='0 0 48 48' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' stroke='%23ffffff' stroke-opacity='0.16' stroke-width='1'%3E%3Cpath d='M24 4 L29 19 L44 24 L29 29 L24 44 L19 29 L4 24 L19 19 Z'/%3E%3Crect x='14' y='14' width='20' height='20' transform='rotate(45 24 24)'/%3E%3Ccircle cx='24' cy='24' r='4'/%3E%3C/g%3E%3C/svg%3E\"), linear-gradient(145deg, #3B0764 0%, #6D28D9 58%, #7C3AED 100%)";

export default function IDCard({ id, name, role, subText, photoUrl }: IDCardProps) {
  const frontCaptureRef = useRef<HTMLDivElement>(null);
  const backCaptureRef = useRef<HTMLDivElement>(null);
  const { showAlert } = useAlertConfirm();

  const [activeSide, setActiveSide] = useState<'FRONT' | 'BACK'>('FRONT');
  const [localPhotoUrl, setLocalPhotoUrl] = useState<string | undefined>(undefined);
  const [photoLoading, setPhotoLoading] = useState<boolean>(false);
  const [downloadingSide, setDownloadingSide] = useState<'FRONT' | 'BACK' | null>(null);
  const [meta, setMeta] = useState<SystemCardMeta>(DEFAULT_META);
  const [windowWidth, setWindowWidth] = useState(
    typeof window !== 'undefined' ? window.innerWidth : 375
  );

  useEffect(() => {
    const handleResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Load real TPQ info (name, address, whatsapp, principalName, academicYear) from Firestore
  useEffect(() => {
    let active = true;
    getDoc(doc(db, 'settings', 'system'))
      .then((snap) => {
        if (!active || !snap.exists()) return;
        const d = snap.data();
        setMeta({
          tpqName: (d.tpqName || DEFAULT_META.tpqName).toUpperCase(),
          address: d.address || DEFAULT_META.address,
          whatsapp: d.whatsapp || DEFAULT_META.whatsapp,
          principalName: d.principalName || DEFAULT_META.principalName,
          academicYear: d.academicYear || DEFAULT_META.academicYear,
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Responsive scale for CR80 Portrait (324 x 514)
  const availableWidth = Math.min(324, windowWidth - 76);
  const cardScale = availableWidth < 324 ? Math.max(0.68, availableWidth / 324) : 1;
  const scaledHeight = Math.ceil(514 * cardScale);

  // Convert remote photo to local Data URL so html2canvas never hits CORS taint
  useEffect(() => {
    if (!photoUrl) {
      setLocalPhotoUrl(undefined);
      setPhotoLoading(false);
      return;
    }

    let active = true;
    setPhotoLoading(true);

    const fetchImage = async () => {
      try {
        const cacheBusterUrl =
          photoUrl + (photoUrl.includes('?') ? '&' : '?') + 'cb=' + Date.now();
        const response = await fetch(cacheBusterUrl, { mode: 'cors' });
        if (!response.ok) throw new Error('Failed to fetch image');
        const blob = await response.blob();
        const reader = new FileReader();
        reader.onloadend = () => {
          if (active) {
            setLocalPhotoUrl(reader.result as string);
            setPhotoLoading(false);
          }
        };
        reader.readAsDataURL(blob);
      } catch {
        if (active) {
          setLocalPhotoUrl(photoUrl);
          setPhotoLoading(false);
        }
      }
    };

    fetchImage();
    return () => {
      active = false;
    };
  }, [photoUrl]);

  const dataURLToBlob = (dataURL: string) => {
    const parts = dataURL.split(';base64,');
    const contentType = parts[0].split(':')[1];
    const raw = window.atob(parts[1]);
    const uInt8Array = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; ++i) {
      uInt8Array[i] = raw.charCodeAt(i);
    }
    return new Blob([uInt8Array], { type: contentType });
  };

  const handleDownloadSide = async (side: 'FRONT' | 'BACK') => {
    const targetEl = side === 'FRONT' ? frontCaptureRef.current : backCaptureRef.current;
    if (!targetEl) return;

    setDownloadingSide(side);
    try {
      const canvas = await html2canvas(targetEl, {
        scale: 3,
        useCORS: true,
        backgroundColor: null,
        logging: false,
      });
      const dataUrl = canvas.toDataURL('image/png');
      const blob = dataURLToBlob(dataUrl);
      const safeName = (name || 'TPQ').replace(/[^a-zA-Z0-9_-]+/g, '_');
      const sideLabel = side === 'FRONT' ? 'Depan' : 'Belakang';
      await downloadBlobOrDataUrl(blob, `ID_Card_${role}_${safeName}_${sideLabel}.png`, 'image/png');
    } catch (error) {
      console.error('Error generating ID card:', error);
      await showAlert('Kesalahan', 'Gagal membuat atau mengunduh ID Card', 'error');
    } finally {
      setDownloadingSide(null);
    }
  };

  const isTeacher = role === 'GURU';
  const cleanSubText = (subText || '-')
    .replace(/^(kelas|mengampu|bidang)\s*:\s*/i, '')
    .trim();

  // Base card container inline style (100% hex/rgba to prevent Tailwind v4 oklch issues in html2canvas)
  const cardShellStyle: React.CSSProperties = {
    width: '324px',
    height: '514px',
    backgroundColor: '#FFFFFF',
    backgroundImage: CARD_BG_PATTERN,
    backgroundSize: '60px 60px',
    borderRadius: '18px',
    overflow: 'hidden',
    display: 'flex',
    flexDirection: 'column',
    fontFamily: "'Inter', 'Segoe UI', system-ui, -apple-system, sans-serif",
    boxShadow:
      '0 20px 45px -12px rgba(76, 29, 149, 0.22), 0 0 0 1px rgba(109, 40, 217, 0.12)',
  };

  const renderFrontCard = () => (
    <div style={cardShellStyle}>
      {/* Header Ungu + Motif Geometris Islami */}
      <div
        style={{
          position: 'relative',
          backgroundColor: '#6D28D9',
          backgroundImage: HEADER_BG_PATTERN,
          backgroundSize: '44px 44px, 100% 100%',
          color: '#FFFFFF',
          textAlign: 'center',
          padding: '12px 20px 54px',
        }}
      >
        {/* Lanyard slot */}
        <div
          style={{
            width: '52px',
            height: '11px',
            margin: '0 auto 10px',
            borderRadius: '999px',
            backgroundColor: '#F1EEF9',
            boxShadow: 'inset 0 1.5px 3px rgba(46, 16, 101, 0.35)',
            border: '1px solid rgba(255, 255, 255, 0.45)',
          }}
        />
        {/* Logo Box */}
        <div
          style={{
            width: '44px',
            height: '44px',
            margin: '0 auto 8px',
            borderRadius: '12px',
            backgroundColor: 'rgba(255, 255, 255, 0.16)',
            border: '1px solid rgba(255, 255, 255, 0.32)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '5px',
          }}
        >
          <img
            src="/logo_tpq.png"
            alt="Logo TPQ"
            style={{ width: '100%', height: '100%', objectFit: 'contain' }}
          />
        </div>
        <div
          style={{
            fontSize: '15px',
            fontWeight: 800,
            letterSpacing: '0.04em',
            textTransform: 'uppercase',
            lineHeight: 1.2,
            color: '#FFFFFF',
          }}
        >
          {meta.tpqName}
        </div>
        <div
          style={{
            fontSize: '10px',
            fontWeight: 500,
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            color: '#EDE9FE',
            marginTop: '3px',
          }}
        >
          Taman Pendidikan Al-Qur&apos;an
        </div>
        {/* Curved White Wave */}
        <svg
          style={{
            position: 'absolute',
            bottom: 0,
            left: 0,
            width: '100%',
            height: '36px',
            display: 'block',
          }}
          viewBox="0 0 324 36"
          preserveAspectRatio="none"
          fill="#FFFFFF"
        >
          <path d="M0,12 C88,42 236,42 324,12 L324,36 L0,36 Z" />
        </svg>
      </div>

      {/* Bingkai Foto */}
      <div
        style={{
          position: 'relative',
          marginTop: '-48px',
          display: 'flex',
          justifyContent: 'center',
          zIndex: 2,
        }}
      >
        <div
          style={{
            width: '108px',
            height: '108px',
            padding: '3.5px',
            borderRadius: '50%',
            background: 'linear-gradient(135deg, #A78BFA, #6D28D9, #3B0764)',
            boxShadow: '0 10px 24px rgba(59, 7, 100, 0.2)',
          }}
        >
          <div
            style={{
              width: '100%',
              height: '100%',
              padding: '3px',
              borderRadius: '50%',
              backgroundColor: '#FFFFFF',
            }}
          >
            <div
              style={{
                width: '100%',
                height: '100%',
                borderRadius: '50%',
                backgroundColor: '#F5F3FF',
                overflow: 'hidden',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {photoLoading ? (
                <span style={{ fontSize: '10px', fontWeight: 600, color: '#7C3AED' }}>
                  Memuat...
                </span>
              ) : localPhotoUrl ? (
                <img
                  src={localPhotoUrl}
                  alt={name}
                  crossOrigin={localPhotoUrl.startsWith('data:') ? undefined : 'anonymous'}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              ) : (
                <svg
                  width="64"
                  height="64"
                  viewBox="0 0 24 24"
                  fill="#C4B5FD"
                  style={{ transform: 'translateY(6px)' }}
                >
                  <circle cx="12" cy="8" r="4.2" />
                  <path d="M4 21c0-4.2 3.6-7 8-7s8 2.8 8 7" />
                </svg>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Badan Kartu Depan */}
      <div
        style={{
          flex: 1,
          padding: '12px 24px 16px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          textAlign: 'center',
        }}
      >
        <div>
          <span
            style={{
              display: 'inline-block',
              padding: '4px 14px',
              borderRadius: '999px',
              backgroundColor: '#F5F3FF',
              color: '#6D28D9',
              border: '1px solid #DDD6FE',
              fontSize: '10px',
              fontWeight: 700,
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              marginBottom: '8px',
            }}
          >
            {isTeacher ? 'GURU PENGAJAR' : 'SANTRI AKTIF'}
          </span>
          <h2
            style={{
              fontSize: '18px',
              fontWeight: 800,
              color: '#2E1065',
              lineHeight: 1.25,
              margin: 0,
              wordBreak: 'break-word',
            }}
          >
            {name}
          </h2>
        </div>

        {/* Info Box */}
        <div
          style={{
            backgroundColor: 'rgba(255, 255, 255, 0.96)',
            border: '1px solid #DDD6FE',
            borderRadius: '12px',
            padding: '12px',
            textAlign: 'left',
            boxShadow: '0 2px 8px rgba(109, 40, 217, 0.05)',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: '11px',
              paddingBottom: '6px',
              borderBottom: '1px solid #DDD6FE',
              gap: '8px',
            }}
          >
            <span style={{ color: '#5B5370', fontWeight: 500 }}>
              {isTeacher ? 'ID Pengajar' : 'NIS Santri'}
            </span>
            <span style={{ color: '#2E1065', fontWeight: 700, fontFamily: 'monospace' }}>
              {id}
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: '11px',
              padding: '6px 0',
              borderBottom: '1px solid #DDD6FE',
              gap: '8px',
            }}
          >
            <span style={{ color: '#5B5370', fontWeight: 500 }}>
              {isTeacher ? 'Bidang / Kelas' : 'Kelas'}
            </span>
            <span
              style={{
                color: '#6D28D9',
                fontWeight: 600,
                textAlign: 'right',
              }}
            >
              {cleanSubText}
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: '11px',
              paddingTop: '6px',
              gap: '8px',
            }}
          >
            <span style={{ color: '#5B5370', fontWeight: 500 }}>Masa Berlaku</span>
            <span style={{ color: '#2E1065', fontWeight: 700 }}>{meta.academicYear}</span>
          </div>
        </div>
      </div>

      {/* Footer Ungu */}
      <div
        style={{
          background: 'linear-gradient(90deg, #3B0764 0%, #6D28D9 60%, #7C3AED 100%)',
          color: '#EDE9FE',
          padding: '10px 20px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: '9.5px',
          fontWeight: 600,
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
        }}
      >
        <span>Kartu Identitas Resmi</span>
        <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
          <span
            style={{
              width: '6px',
              height: '6px',
              borderRadius: '999px',
              backgroundColor: 'rgba(255, 255, 255, 0.65)',
            }}
          />
          <span
            style={{
              width: '6px',
              height: '6px',
              borderRadius: '999px',
              backgroundColor: 'rgba(255, 255, 255, 0.65)',
            }}
          />
          <span
            style={{
              width: '16px',
              height: '6px',
              borderRadius: '999px',
              backgroundColor: '#FFFFFF',
            }}
          />
        </div>
      </div>
    </div>
  );

  const renderBackCard = () => (
    <div style={cardShellStyle}>
      {/* Header Belakang */}
      <div
        style={{
          position: 'relative',
          backgroundColor: '#6D28D9',
          backgroundImage: HEADER_BG_PATTERN,
          backgroundSize: '44px 44px, 100% 100%',
          color: '#FFFFFF',
          textAlign: 'center',
          padding: '12px 20px 24px',
        }}
      >
        <div
          style={{
            width: '52px',
            height: '11px',
            margin: '0 auto 10px',
            borderRadius: '999px',
            backgroundColor: '#F1EEF9',
            boxShadow: 'inset 0 1.5px 3px rgba(46, 16, 101, 0.35)',
            border: '1px solid rgba(255, 255, 255, 0.45)',
          }}
        />
        <div
          style={{
            fontSize: '12px',
            fontWeight: 800,
            letterSpacing: '0.14em',
            textTransform: 'uppercase',
            lineHeight: 1.2,
            color: '#FFFFFF',
          }}
        >
          {isTeacher ? 'KARTU IDENTITAS GURU' : 'KARTU IDENTITAS SANTRI'}
        </div>
        <div
          style={{
            fontSize: '10px',
            fontWeight: 500,
            letterSpacing: '0.02em',
            color: '#EDE9FE',
            marginTop: '3px',
          }}
        >
          TPQ Nurul Karomah
        </div>
        <svg
          style={{
            position: 'absolute',
            bottom: 0,
            left: 0,
            width: '100%',
            height: '16px',
            display: 'block',
          }}
          viewBox="0 0 324 16"
          preserveAspectRatio="none"
          fill="#FFFFFF"
        >
          <path d="M0,0 C108,16 216,16 324,0 L324,16 L0,16 Z" />
        </svg>
      </div>

      {/* Badan Kartu Belakang */}
      <div
        style={{
          flex: 1,
          padding: '16px 20px 12px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          textAlign: 'left',
        }}
      >
        <div>
          <div
            style={{
              fontSize: '11px',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              color: '#6D28D9',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              marginBottom: '8px',
            }}
          >
            <span
              style={{
                width: '5px',
                height: '14px',
                borderRadius: '999px',
                background: 'linear-gradient(180deg, #3B0764, #7C3AED)',
                display: 'inline-block',
              }}
            />
            Ketentuan Penggunaan
          </div>
          <ol
            style={{
              fontSize: '10.5px',
              color: '#5B5370',
              lineHeight: 1.55,
              paddingLeft: '16px',
              margin: 0,
            }}
          >
            <li style={{ marginBottom: '5px' }}>
              Kartu ini adalah identitas resmi {isTeacher ? 'pengajar' : 'santri'}{' '}
              <strong style={{ color: '#2E1065' }}>TPQ Nurul Karomah</strong>.
            </li>
            <li style={{ marginBottom: '5px' }}>
              Wajib dibawa/dipakai selama kegiatan belajar mengajar berlangsung.
            </li>
            <li style={{ marginBottom: '5px' }}>
              Kartu tidak dapat dipindahtangankan kepada pihak lain.
            </li>
            <li>
              Apabila menemukan kartu ini, mohon mengembalikan ke sekretariat TPQ.
            </li>
          </ol>
        </div>

        {/* Sekretariat */}
        <div
          style={{
            backgroundColor: '#F5F3FF',
            border: '1px solid #DDD6FE',
            borderRadius: '12px',
            padding: '10px 12px',
            fontSize: '10.5px',
            color: '#5B5370',
            lineHeight: 1.45,
          }}
        >
          <div
            style={{
              fontSize: '10px',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              color: '#6D28D9',
              marginBottom: '3px',
            }}
          >
            Sekretariat TPQ Nurul Karomah
          </div>
          <p style={{ margin: 0 }}>{meta.address}</p>
          <p style={{ margin: '2px 0 0' }}>
            Kontak: <strong style={{ color: '#2E1065' }}>{meta.whatsapp}</strong>
          </p>
        </div>

        {/* QR Code + Tanda Tangan */}
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div style={{ textAlign: 'center' }}>
            <div
              style={{
                width: '68px',
                height: '68px',
                padding: '5px',
                borderRadius: '8px',
                backgroundColor: '#FFFFFF',
                border: '1px solid #DDD6FE',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <QRCodeCanvas value={id} size={56} level="H" fgColor="#3B0764" bgColor="#FFFFFF" />
            </div>
            <span
              style={{
                display: 'block',
                fontSize: '9px',
                fontWeight: 600,
                color: '#5B5370',
                marginTop: '4px',
                letterSpacing: '0.06em',
                fontFamily: 'monospace',
              }}
            >
              {id}
            </span>
          </div>

          <div
            style={{
              flex: 1,
              textAlign: 'center',
              fontSize: '10px',
              color: '#5B5370',
            }}
          >
            <p style={{ margin: 0 }}>Mengetahui,</p>
            <p style={{ margin: '1px 0 0', fontWeight: 600, color: '#2E1065' }}>
              Kepala TPQ Nurul Karomah
            </p>
            <div
              style={{
                height: '34px',
                margin: '4px 10px',
                borderBottom: '1px dashed #A78BFA',
              }}
            />
            <p style={{ margin: 0, fontSize: '10.5px', fontWeight: 700, color: '#2E1065' }}>
              {meta.principalName}
            </p>
          </div>
        </div>
      </div>

      {/* Slim Footer */}
      <div
        style={{
          height: '10px',
          background: 'linear-gradient(90deg, #3B0764 0%, #6D28D9 60%, #7C3AED 100%)',
        }}
      />
    </div>
  );

  return (
    <div className="flex flex-col items-center gap-3 w-full max-w-full">
      {/* Off-screen 1:1 CR80 Capture Containers (Front & Back) */}
      <div style={{ position: 'fixed', top: '-9999px', left: '-9999px', pointerEvents: 'none' }}>
        <div ref={frontCaptureRef}>{renderFrontCard()}</div>
        <div ref={backCaptureRef}>{renderBackCard()}</div>
      </div>

      {/* Side Switcher (Depan / Belakang) */}
      <div className="grid grid-cols-2 gap-1.5 w-full max-w-[324px] bg-purple-50 p-1 rounded-2xl border border-purple-100">
        <button
          type="button"
          onClick={() => setActiveSide('FRONT')}
          className={`py-1.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
            activeSide === 'FRONT'
              ? 'bg-[#6D28D9] text-white shadow-xs'
              : 'text-slate-600 hover:text-[#6D28D9]'
          }`}
        >
          Sisi Depan
        </button>
        <button
          type="button"
          onClick={() => setActiveSide('BACK')}
          className={`py-1.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
            activeSide === 'BACK'
              ? 'bg-[#6D28D9] text-white shadow-xs'
              : 'text-slate-600 hover:text-[#6D28D9]'
          }`}
        >
          Sisi Belakang
        </button>
      </div>

      {/* Responsive Preview Wrapper */}
      <div
        className="overflow-hidden flex justify-center w-full"
        style={{ maxWidth: '324px', height: `${scaledHeight + 8}px` }}
      >
        <div style={{ transform: `scale(${cardScale})`, transformOrigin: 'top center' }}>
          {activeSide === 'FRONT' ? renderFrontCard() : renderBackCard()}
        </div>
      </div>

      {/* Download Buttons (Front & Back PNG) */}
      <div className="grid grid-cols-2 gap-2 w-full max-w-[324px]">
        <Button
          type="button"
          onClick={() => handleDownloadSide('FRONT')}
          disabled={photoLoading || downloadingSide !== null}
          className="rounded-xl font-bold py-2.5 text-xs bg-[#6D28D9] hover:bg-[#5B21B6] text-white shadow-md cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 mr-1.5" />
          {downloadingSide === 'FRONT' ? 'Menyimpan...' : 'Unduh Depan'}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => handleDownloadSide('BACK')}
          disabled={downloadingSide !== null}
          className="rounded-xl font-bold py-2.5 text-xs border-purple-200 text-[#6D28D9] hover:bg-purple-50 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 mr-1.5" />
          {downloadingSide === 'BACK' ? 'Menyimpan...' : 'Unduh Belakang'}
        </Button>
      </div>
    </div>
  );
}
