import { useRef, useState, useEffect } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import html2canvas from 'html2canvas';
import { Button } from '@/components/ui/button';
import { Download } from '@/components/VadivamIcons';
import { useAlertConfirm } from './AlertConfirm';

interface IDCardProps {
  id: string; // NIP atau NIS
  name: string;
  role: 'GURU' | 'SANTRI';
  subText: string; // Kelas atau Jabatan
  photoUrl?: string;
}

export default function IDCard({ id, name, role, subText, photoUrl }: IDCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const captureRef = useRef<HTMLDivElement>(null);
  const { showAlert } = useAlertConfirm();
  const [localPhotoUrl, setLocalPhotoUrl] = useState<string | undefined>(undefined);
  const [photoLoading, setPhotoLoading] = useState<boolean>(false);
  const [windowWidth, setWindowWidth] = useState(typeof window !== 'undefined' ? window.innerWidth : 375);

  useEffect(() => {
    const handleResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Calculate dynamic scale to fit smaller mobile screens perfectly without clipping
  const availableWidth = Math.min(320, windowWidth - 80);
  const cardScale = availableWidth < 320 ? Math.max(0.7, availableWidth / 320) : 1;
  const collapsedHeight = 500 * cardScale;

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
        const cacheBusterUrl = photoUrl + (photoUrl.includes('?') ? '&' : '?') + 'cb=' + new Date().getTime();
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
      } catch (err) {
        console.error('Failed to fetch image for ID Card, falling back to direct URL:', err);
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
    const rawLength = raw.length;
    const uInt8Array = new Uint8Array(rawLength);
    for (let i = 0; i < rawLength; ++i) {
      uInt8Array[i] = raw.charCodeAt(i);
    }
    return new Blob([uInt8Array], { type: contentType });
  };

  const handleDownload = async () => {
    if (!captureRef.current) return;
    
    try {
      const canvas = await html2canvas(captureRef.current, { 
        scale: 3, 
        useCORS: true,
        logging: true 
      });
      const dataUrl = canvas.toDataURL('image/png');
      const blob = dataURLToBlob(dataUrl);
      const blobUrl = URL.createObjectURL(blob);
      
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = `ID_Card_${role}_${name}.png`;
      link.style.visibility = 'hidden';
      document.body.appendChild(link);
      link.click();
      
      document.body.removeChild(link);
      setTimeout(() => {
        URL.revokeObjectURL(blobUrl);
      }, 100);
    } catch (error) {
      console.error('Error generating ID card', error);
      await showAlert('Kesalahan', 'Gagal membuat atau mengunduh ID Card', 'error');
    }
  };

  const isTeacher = role === 'GURU';

  // Helper to render the shared card inner structure
  // Crucial: All text and background styles use explicit Hex/RGBA inline styling 
  // to prevent html2canvas oklch color parsing crash in Tailwind v4.
  const renderCardInner = () => (
    <>
      {/* 1. Subtle Wave Overlay SVG (Full-card background element) */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none select-none rounded-[24px]">
        <svg 
          xmlns="http://www.w3.org/2000/svg" 
          viewBox="0 0 1440 320" 
          className="absolute bottom-3 left-0 w-full opacity-[0.08]"
        >
          <path 
            fill="#ffffff" 
            d="M0,96L48,112C96,128,192,160,288,186.7C384,213,480,235,576,213.3C672,192,768,128,864,122.7C960,117,1056,171,1152,197.3C1248,224,1344,224,1392,224L1440,224L1440,320L1392,320C1344,320,1248,320,1152,320C1056,320,960,320,864,320C768,320,672,320,576,320C480,320,384,320,288,320C192,320,96,320,48,320L0,320Z"
          />
        </svg>
      </div>
      
      {/* 2. Islamic Star Watermark Accent */}
      <div 
        className="absolute top-12 left-1/2 -translate-x-1/2 opacity-[0.06] select-none pointer-events-none"
        style={{ color: '#ffffff' }}
      >
        <svg xmlns="http://www.w3.org/2000/svg" width="220" height="220" viewBox="0 0 100 100" fill="currentColor">
          <path d="M50 0 L64 36 L100 50 L64 64 L50 100 L36 64 L0 50 L36 36 Z" />
          <path d="M50 10 L78 22 L90 50 L78 78 L50 90 L22 78 L10 50 L22 22 Z" opacity="0.6"/>
        </svg>
      </div>

      {/* 3. Logo & Title Header */}
      <div className="relative z-10 pt-6 pb-2 text-center" style={{ color: '#ffffff' }}>
        <h2 
          className="font-black uppercase tracking-widest text-center"
          style={{ fontSize: '15px', letterSpacing: '0.15em' }}
        >
          TPQ Nurul Karomah
        </h2>
        <p 
          className="text-[9px] tracking-widest mt-1.5 uppercase font-bold text-center"
          style={{ color: isTeacher ? '#FBBF24' : '#a7f3d0', letterSpacing: '0.12em' }}
        >
          {isTeacher ? 'Kartu Tanda Pengajar' : 'Kartu Tanda Santri'}
        </p>
      </div>

      {/* 4. Photo Container with Double Border Accent */}
      <div className="relative z-10 mt-1 flex justify-center">
        <div 
          className="w-28 h-28 rounded-full border-4 border-white overflow-hidden flex items-center justify-center shrink-0"
          style={{ 
            backgroundColor: '#ffffff', 
            boxShadow: '0 10px 25px rgba(0, 0, 0, 0.25)' 
          }}
        >
          {photoLoading ? (
            <div className="w-full h-full bg-slate-100 animate-pulse flex items-center justify-center">
              <span className="text-[10px] font-semibold text-slate-400">Loading...</span>
            </div>
          ) : localPhotoUrl ? (
            <img 
              src={localPhotoUrl} 
              alt={name} 
              className="w-full h-full object-cover" 
              crossOrigin={localPhotoUrl.startsWith('data:') ? undefined : "anonymous"} 
            />
          ) : (
            <span 
              className="text-4xl font-black"
              style={{ color: isTeacher ? '#5A29D6' : '#059669' }}
            >
              {name.charAt(0)}
            </span>
          )}
        </div>
      </div>

      {/* 5. Details Section */}
      <div className="relative z-10 flex-1 flex flex-col justify-between items-center px-6 pt-3 pb-5 mt-1">
        {/* Pill Badge */}
        <div 
          className="px-3.5 py-1 rounded-full text-[9px] font-extrabold tracking-widest uppercase border"
          style={isTeacher ? { 
            backgroundColor: 'rgba(251, 191, 36, 0.2)', 
            color: '#FBBF24', 
            borderColor: 'rgba(251, 191, 36, 0.4)' 
          } : { 
            backgroundColor: 'rgba(16, 185, 129, 0.2)', 
            color: '#a7f3d0', 
            borderColor: 'rgba(16, 185, 129, 0.4)' 
          }}
        >
          {isTeacher ? 'Ustadz / Ustadzah' : 'Santri Aktif'}
        </div>

        {/* Name & Class info */}
        <div className="text-center w-full mt-2">
          <h3 
            className="font-black uppercase tracking-wide truncate text-center" 
            style={{ color: '#ffffff', fontSize: '15px' }}
          >
            {name}
          </h3>
          <p className="text-[11px] font-bold mt-1 text-center" style={{ color: '#e2e8f0' }}>
            {subText}
          </p>
        </div>

        {/* ID Number Monospace Badge */}
        <div 
          className="mt-1.5 px-4 py-1.5 rounded-xl font-mono font-bold tracking-widest text-[11px] border"
          style={isTeacher ? { 
            backgroundColor: '#ffffff', 
            color: '#5A29D6', 
            borderColor: 'rgba(255, 255, 255, 0.3)' 
          } : { 
            backgroundColor: '#ffffff', 
            color: '#059669', 
            borderColor: 'rgba(255, 255, 255, 0.3)' 
          }}
        >
          {id}
        </div>

        {/* QR Code Card Wrapper */}
        <div 
          className="mt-2.5 p-2 rounded-2xl border flex items-center justify-center"
          style={{ 
            backgroundColor: '#ffffff', 
            borderColor: 'rgba(255, 255, 255, 0.2)', 
            boxShadow: '0 4px 12px rgba(0, 0, 0, 0.15)' 
          }}
        >
          <QRCodeCanvas value={id} size={76} level="H" />
        </div>
      </div>
      
      {/* 6. Footer Line with Brand Color Stripe */}
      <div 
        className="w-full h-3 shrink-0" 
        style={{ 
          background: 'linear-gradient(90deg, #5A29D6 0%, #7C3AED 50%, #10B981 100%)'
        }}
      />
    </>
  );

  return (
    <div className="flex flex-col items-center gap-4 w-full max-w-full">
      {/* 1. OFF-SCREEN CONTAINER FOR CAPTURING (scale 1.0, absolute positioning, no parent transform issues) */}
      <div style={{ position: 'absolute', top: '-9999px', left: '-9999px', overflow: 'hidden' }}>
        <div 
          ref={captureRef} 
          className="relative w-[320px] h-[500px] rounded-[24px] overflow-hidden flex flex-col justify-between"
          style={{ 
            background: 'linear-gradient(135deg, #5A29D6 0%, #3B0D8C 45%, #059669 100%)', 
            border: '1px solid rgba(255, 255, 255, 0.15)',
            boxShadow: 'none'
          }}
        >
          {renderCardInner()}
        </div>
      </div>

      {/* 2. VISIBLE CONTAINER FOR MOBILE/DESKTOP RESPONSIVE PREVIEW */}
      <div 
        className="overflow-hidden flex justify-center w-full bg-white p-2 rounded-3xl border border-slate-50/50" 
        style={{ 
          maxWidth: '320px', 
          height: `${collapsedHeight + 16}px` 
        }}
      >
        <div 
          style={{ 
            transform: `scale(${cardScale})`, 
            transformOrigin: 'top center',
            marginTop: '8px'
          }}
        >
          <div 
            ref={cardRef} 
            className="relative w-[320px] h-[500px] rounded-[24px] overflow-hidden flex flex-col justify-between"
            style={{ 
              background: 'linear-gradient(135deg, #5A29D6 0%, #3B0D8C 45%, #059669 100%)',
              border: '1px solid rgba(255, 255, 255, 0.15)',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.15), 0 10px 10px -5px rgba(0, 0, 0, 0.05)'
            }}
          >
            {renderCardInner()}
          </div>
        </div>
      </div>

      {/* Download Button */}
      <Button 
        onClick={handleDownload} 
        disabled={photoLoading}
        className={`w-full max-w-[320px] rounded-xl font-bold py-2.5 shadow-md transition-all active:scale-[0.98] cursor-pointer ${
          isTeacher 
            ? 'bg-[#5A29D6] hover:bg-[#4C1D95]' 
            : 'bg-emerald-600 hover:bg-emerald-700'
        }`}
      >
        <Download className="w-4 h-4 mr-2" /> 
        {photoLoading ? 'Memuat Foto...' : 'Download ID Card'}
      </Button>
    </div>
  );
}
