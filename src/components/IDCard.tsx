import { useRef, useState, useEffect } from 'react';
import { animate, motion, useMotionValue } from 'framer-motion';
import { QRCodeCanvas } from 'qrcode.react';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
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
}

const DEFAULT_META: SystemCardMeta = {
  tpqName: 'TPQ NURUL KAROMAH',
  address: 'Jl. Masjid Nurul Karomah No. 12',
  whatsapp: '+62 812-8080-4211',
};

const CARD_BG_PATTERN =
  "url(\"data:image/svg+xml,%3Csvg width='64' height='64' viewBox='0 0 64 64' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' stroke='%236D28D9' stroke-opacity='0.045' stroke-width='1'%3E%3Cpath d='M32 6 L38 26 L58 32 L38 38 L32 58 L26 38 L6 32 L26 26 Z'/%3E%3Ccircle cx='32' cy='32' r='10'/%3E%3C/g%3E%3C/svg%3E\")";

const HEADER_BG_PATTERN =
  "url(\"data:image/svg+xml,%3Csvg width='48' height='48' viewBox='0 0 48 48' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' stroke='%23ffffff' stroke-opacity='0.14' stroke-width='1'%3E%3Cpath d='M24 4 L29 19 L44 24 L29 29 L24 44 L19 29 L4 24 L19 19 Z'/%3E%3Crect x='14' y='14' width='20' height='20' transform='rotate(45 24 24)'/%3E%3Ccircle cx='24' cy='24' r='4'/%3E%3C/g%3E%3C/svg%3E\"), linear-gradient(145deg, #3B0764 0%, #6D28D9 58%, #7C3AED 100%)";

export default function IDCard({ id, name, role, subText, photoUrl }: IDCardProps) {
  const frontCaptureRef = useRef<HTMLDivElement>(null);
  const backCaptureRef = useRef<HTMLDivElement>(null);
  const { showAlert } = useAlertConfirm();

  const [activeSide, setActiveSide] = useState<'FRONT' | 'BACK'>('FRONT');
  const [localPhotoUrl, setLocalPhotoUrl] = useState<string | undefined>(undefined);
  const [photoLoading, setPhotoLoading] = useState<boolean>(false);
  const [downloadingPdf, setDownloadingPdf] = useState<boolean>(false);
  const rotateY = useMotionValue(0);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startTime: number;
    baseAngle: number;
    axis: 'none' | 'x' | 'y';
  } | null>(null);
  const [meta, setMeta] = useState<SystemCardMeta>(DEFAULT_META);
  const [windowWidth, setWindowWidth] = useState(
    typeof window !== 'undefined' ? window.innerWidth : 375
  );

  useEffect(() => {
    const handleResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Load real TPQ info (name, address, whatsapp) from Firestore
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

  const handleDownloadPdf = async () => {
    if (!frontCaptureRef.current || !backCaptureRef.current) return;

    setDownloadingPdf(true);
    try {
      const applyPdfTextBaselineFix = (clonedDoc: Document) => {
        clonedDoc.querySelectorAll<HTMLElement>('[data-pdf-lift]').forEach((el) => {
          const lift = el.getAttribute('data-pdf-lift');
          if (lift) {
            el.style.position = 'relative';
            el.style.top = `${lift}px`;
          }
        });
      };

      const [frontCanvas, backCanvas] = await Promise.all([
        html2canvas(frontCaptureRef.current, {
          scale: 3,
          useCORS: true,
          backgroundColor: '#FFFFFF',
          logging: false,
          onclone: applyPdfTextBaselineFix,
        }),
        html2canvas(backCaptureRef.current, {
          scale: 3,
          useCORS: true,
          backgroundColor: '#FFFFFF',
          logging: false,
          onclone: applyPdfTextBaselineFix,
        }),
      ]);

      const frontDataUrl = frontCanvas.toDataURL('image/png');
      const backDataUrl = backCanvas.toDataURL('image/png');

      // Standard CR80 Portrait dimensions (53.98mm x 85.6mm) with clean 5mm white margin around the card
      const cardW = 53.98;
      const cardH = 85.6;
      const margin = 5;
      const pageW = cardW + margin * 2;
      const pageH = cardH + margin * 2;
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: [pageW, pageH],
      });

      pdf.addImage(frontDataUrl, 'PNG', margin, margin, cardW, cardH, undefined, 'FAST');
      pdf.addPage([pageW, pageH], 'portrait');
      pdf.addImage(backDataUrl, 'PNG', margin, margin, cardW, cardH, undefined, 'FAST');

      const pdfBlob = pdf.output('blob');
      const safeName = (name || 'TPQ').replace(/[^a-zA-Z0-9_-]+/g, '_');
      await downloadBlobOrDataUrl(pdfBlob, `ID_Card_${role}_${safeName}.pdf`, 'application/pdf');
    } catch (error) {
      console.error('Error generating ID card PDF:', error);
      await showAlert('Kesalahan', 'Gagal membuat atau mengunduh PDF ID Card', 'error');
    } finally {
      setDownloadingPdf(false);
    }
  };

  // Progressive clamped 3D flip (FRONT=0deg: swipe left -> 180deg; BACK=180deg: swipe right -> 0deg)
  const handleCardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    (e.currentTarget as HTMLDivElement).setPointerCapture?.(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTime: Date.now(),
      baseAngle: activeSide === 'FRONT' ? 0 : 180,
      axis: 'none',
    };
  };

  const handleCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;

    if (st.axis === 'none') {
      if (Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(dy) * 1.1) {
        st.axis = 'x';
      } else if (Math.abs(dy) > 10) {
        st.axis = 'y';
        return;
      } else {
        return;
      }
    }
    if (st.axis !== 'x') return;
    e.stopPropagation();

    // Drag left (dx < 0) increases angle 0 -> 180; drag right (dx > 0) decreases angle 180 -> 0
    const dragSpan = Math.max(150, 220 * cardScale);
    const rawAngle = st.baseAngle + (-dx / dragSpan) * 180;

    // Strictly clamp to [0, 180] with tiny rubber-band resistance so card never flips twice in one direction
    let clampedAngle = rawAngle;
    if (rawAngle < 0) clampedAngle = rawAngle * 0.12;
    else if (rawAngle > 180) clampedAngle = 180 + (rawAngle - 180) * 0.12;

    rotateY.set(clampedAngle);
  };

  const handleCardPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    dragRef.current = null;
    if (st.axis !== 'x') return;
    e.stopPropagation();

    const dx = e.clientX - st.startX;
    const elapsed = Math.max(1, Date.now() - st.startTime);
    const velocity = Math.abs(dx) / elapsed;
    const currentAngle = rotateY.get();

    let targetSide: 'FRONT' | 'BACK' = activeSide;
    if (activeSide === 'FRONT') {
      // Only swipe left (dx < 0) can flip FRONT -> BACK
      if (dx < 0 && (currentAngle > 55 || (Math.abs(dx) > 28 && velocity > 0.35))) {
        targetSide = 'BACK';
      }
    } else {
      // Only swipe right (dx > 0) can flip BACK -> FRONT
      if (dx > 0 && (currentAngle < 125 || (Math.abs(dx) > 28 && velocity > 0.35))) {
        targetSide = 'FRONT';
      }
    }

    setActiveSide(targetSide);
    animate(rotateY, targetSide === 'BACK' ? 180 : 0, {
      type: 'spring',
      stiffness: 300,
      damping: 28,
      mass: 0.85,
    });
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
      {/* Header Ungu Melengkung (Pure CSS border-radius agar 100% akurat di html2canvas) */}
      <div
        style={{
          position: 'relative',
          backgroundColor: '#6D28D9',
          backgroundImage: HEADER_BG_PATTERN,
          backgroundSize: '44px 44px, 100% 100%',
          color: '#FFFFFF',
          textAlign: 'center',
          padding: '20px 20px 64px',
          borderBottomLeftRadius: '50% 34px',
          borderBottomRightRadius: '50% 34px',
        }}
      >
        {/* Logo Tanpa Background & Diperbesar */}
        <div
          style={{
            width: '60px',
            height: '60px',
            margin: '0 auto 6px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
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
      </div>

      {/* Bingkai Foto */}
      <div
        style={{
          position: 'relative',
          marginTop: '-54px',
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
          padding: '14px 24px 18px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          textAlign: 'center',
        }}
      >
        <div>
          <div style={{ marginBottom: '10px', display: 'flex', justifyContent: 'center' }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                height: '24px',
                padding: '0 16px',
                borderRadius: '999px',
                backgroundColor: '#F5F3FF',
                color: '#6D28D9',
                border: '1px solid #DDD6FE',
                fontSize: '10.5px',
                fontWeight: 700,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                lineHeight: 1,
              }}
            >
              <span data-pdf-lift="-4" style={{ display: 'inline-block', lineHeight: 1 }}>
                {isTeacher ? 'Pengajar' : 'Santri'}
              </span>
            </span>
          </div>
          <h2
            data-pdf-lift="-2"
            style={{
              fontSize: '18.5px',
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

        {/* Info Box (Tanpa Masa Berlaku) */}
        <div
          style={{
            backgroundColor: 'rgba(255, 255, 255, 0.96)',
            border: '1px solid #DDD6FE',
            borderRadius: '12px',
            padding: '10px 14px',
            textAlign: 'left',
            boxShadow: '0 2px 8px rgba(109, 40, 217, 0.05)',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: '11.5px',
              lineHeight: 1.2,
              paddingBottom: '9px',
              borderBottom: '1px solid #EDE9FE',
              gap: '8px',
            }}
          >
            <span data-pdf-lift="-3" style={{ color: '#5B5370', fontWeight: 500 }}>
              {isTeacher ? 'ID Pengajar' : 'NIS Santri'}
            </span>
            <span data-pdf-lift="-3" style={{ color: '#2E1065', fontWeight: 700, fontFamily: 'monospace' }}>
              {id}
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: '11.5px',
              lineHeight: 1.2,
              paddingTop: '9px',
              gap: '8px',
            }}
          >
            <span data-pdf-lift="-3" style={{ color: '#5B5370', fontWeight: 500 }}>
              {isTeacher ? 'Bidang / Kelas' : 'Kelas'}
            </span>
            <span
              data-pdf-lift="-3"
              style={{
                color: '#6D28D9',
                fontWeight: 600,
                textAlign: 'right',
              }}
            >
              {cleanSubText}
            </span>
          </div>
        </div>
      </div>

      {/* Footer Ungu */}
      <div
        style={{
          background: 'linear-gradient(90deg, #3B0764 0%, #6D28D9 60%, #7C3AED 100%)',
          color: '#EDE9FE',
          height: '34px',
          padding: '0 20px',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          fontSize: '9.5px',
          fontWeight: 600,
          letterSpacing: '0.06em',
          textTransform: 'uppercase',
          lineHeight: 1,
        }}
      >
        <span data-pdf-lift="-4" style={{ display: 'inline-block', lineHeight: 1 }}>
          Kartu Identitas Resmi
        </span>
      </div>
    </div>
  );

  const renderBackCard = () => (
    <div style={cardShellStyle}>
      {/* Header Belakang Melengkung (Pure CSS border-radius) */}
      <div
        style={{
          position: 'relative',
          backgroundColor: '#6D28D9',
          backgroundImage: HEADER_BG_PATTERN,
          backgroundSize: '44px 44px, 100% 100%',
          color: '#FFFFFF',
          textAlign: 'center',
          padding: '18px 20px 22px',
          borderBottomLeftRadius: '50% 18px',
          borderBottomRightRadius: '50% 18px',
        }}
      >
        <div
          data-pdf-lift="-2"
          style={{
            fontSize: '12px',
            fontWeight: 800,
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            lineHeight: 1.2,
            color: '#FFFFFF',
          }}
        >
          {isTeacher ? 'KARTU IDENTITAS PENGAJAR' : 'KARTU IDENTITAS SANTRI'}
        </div>
        <div
          data-pdf-lift="-2"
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
      </div>

      {/* Badan Kartu Belakang (Tanpa Tanda Tangan) */}
      <div
        style={{
          flex: 1,
          padding: '16px 20px 14px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          textAlign: 'left',
        }}
      >
        <div>
          <div
            style={{
              fontSize: '10.5px',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              color: '#6D28D9',
              display: 'flex',
              alignItems: 'center',
              gap: '7px',
              marginBottom: '10px',
              lineHeight: 1,
            }}
          >
            <span
              style={{
                width: '4px',
                height: '13px',
                borderRadius: '999px',
                background: 'linear-gradient(180deg, #3B0764, #7C3AED)',
                display: 'inline-block',
                flexShrink: 0,
              }}
            />
            <span data-pdf-lift="-3" style={{ display: 'inline-block', lineHeight: 1 }}>
              Ketentuan Penggunaan
            </span>
          </div>
          <div
            style={{
              fontSize: '10.5px',
              color: '#4B445C',
              lineHeight: 1.48,
              display: 'flex',
              flexDirection: 'column',
              gap: '5px',
            }}
          >
            {[
              <>
                Kartu ini adalah identitas resmi {isTeacher ? 'pengajar' : 'santri'}{' '}
                <strong style={{ color: '#2E1065' }}>TPQ Nurul Karomah</strong>.
              </>,
              'Wajib dibawa/dipakai selama kegiatan belajar mengajar berlangsung.',
              'Kartu tidak dapat dipindahtangankan kepada pihak lain.',
              'Apabila menemukan kartu ini, mohon mengembalikan ke sekretariat TPQ.',
            ].map((item, idx) => (
              <div key={idx} style={{ display: 'flex', alignItems: 'flex-start', gap: '6px' }}>
                <span
                  data-pdf-lift="-2"
                  style={{
                    width: '13px',
                    flexShrink: 0,
                    fontWeight: 700,
                    color: '#6D28D9',
                  }}
                >
                  {idx + 1}.
                </span>
                <span data-pdf-lift="-2" style={{ flex: 1 }}>
                  {item}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Sekretariat */}
        <div
          style={{
            backgroundColor: '#F5F3FF',
            border: '1px solid #DDD6FE',
            borderRadius: '12px',
            padding: '10px 12px',
            fontSize: '10.5px',
            color: '#4B445C',
            lineHeight: 1.45,
          }}
        >
          <div
            data-pdf-lift="-2"
            style={{
              fontSize: '10px',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              color: '#6D28D9',
              marginBottom: '3px',
            }}
          >
            Sekretariat TPQ Nurul Karomah
          </div>
          <p data-pdf-lift="-2" style={{ margin: 0 }}>
            {meta.address}
          </p>
          <p data-pdf-lift="-2" style={{ margin: '2px 0 0' }}>
            Kontak: <strong style={{ color: '#2E1065' }}>{meta.whatsapp}</strong>
          </p>
        </div>

        {/* QR Code Terpusat */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            paddingTop: '4px',
          }}
        >
          <div
            style={{
              width: '92px',
              height: '92px',
              padding: '6px',
              borderRadius: '10px',
              backgroundColor: '#FFFFFF',
              border: '1px solid #DDD6FE',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 2px 8px rgba(109, 40, 217, 0.08)',
            }}
          >
            <QRCodeCanvas value={id} size={78} level="H" fgColor="#3B0764" bgColor="#FFFFFF" />
          </div>
          <span
            style={{
              display: 'block',
              fontSize: '10px',
              fontWeight: 700,
              color: '#5B5370',
              marginTop: '5px',
              letterSpacing: '0.08em',
              fontFamily: 'monospace',
            }}
          >
            {id}
          </span>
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

      {/* Responsive Progressive 3D Flip Preview (Slide left for Back, slide right for Front) */}
      <div
        onTouchStart={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        onTouchEnd={(e) => e.stopPropagation()}
        onPointerDown={handleCardPointerDown}
        onPointerMove={handleCardPointerMove}
        onPointerUp={handleCardPointerUp}
        onPointerCancel={handleCardPointerUp}
        className="flex justify-center w-full cursor-grab active:cursor-grabbing select-none touch-pan-y"
        style={{ maxWidth: '324px', height: `${scaledHeight + 8}px`, perspective: '1200px' }}
      >
        <div
          style={{
            width: '324px',
            height: '514px',
            transform: `scale(${cardScale})`,
            transformOrigin: 'top center',
          }}
        >
          <motion.div
            style={{
              rotateY,
              width: '324px',
              height: '514px',
              position: 'relative',
              transformStyle: 'preserve-3d',
            }}
          >
            {/* Front Face */}
            <div
              style={{
                position: 'absolute',
                inset: 0,
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
              }}
            >
              {renderFrontCard()}
            </div>

            {/* Back Face */}
            <div
              style={{
                position: 'absolute',
                inset: 0,
                transform: 'rotateY(180deg)',
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
              }}
            >
              {renderBackCard()}
            </div>
          </motion.div>
        </div>
      </div>

      <div className="flex items-center justify-center gap-2 -mt-1">
        <span
          className={`h-1.5 rounded-full transition-all ${
            activeSide === 'FRONT' ? 'w-5 bg-[#6D28D9]' : 'w-1.5 bg-purple-200'
          }`}
        />
        <span
          className={`h-1.5 rounded-full transition-all ${
            activeSide === 'BACK' ? 'w-5 bg-[#6D28D9]' : 'w-1.5 bg-purple-200'
          }`}
        />
      </div>
      <p className="text-[11px] font-semibold text-slate-400 text-center -mt-1.5">
        {activeSide === 'FRONT'
          ? '← Geser kiri untuk melihat sisi belakang'
          : 'Geser kanan untuk kembali ke sisi depan →'}
      </p>

      {/* Single PDF Download Button (Front & Back combined into 1 CR80 PDF) */}
      <div className="w-full max-w-[324px]">
        <Button
          type="button"
          onClick={handleDownloadPdf}
          disabled={photoLoading || downloadingPdf}
          className="w-full rounded-xl font-bold py-2.5 text-xs bg-[#6D28D9] hover:bg-[#5B21B6] text-white shadow-md cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 mr-1.5" />
          {downloadingPdf ? 'Menyiapkan PDF Depan & Belakang...' : 'Unduh Kartu (PDF Depan & Belakang)'}
        </Button>
      </div>
    </div>
  );
}
