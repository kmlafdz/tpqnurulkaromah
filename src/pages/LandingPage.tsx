import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  BookOpen, Compass, Target, GraduationCap,
  MapPin, Mail, Phone, Clock, ArrowRight, Menu, X, ExternalLink,
  Calendar, Check, ChevronLeft, ChevronRight, Image as ImageIcon, Download, Smartphone
} from '@/components/VadivamIcons';
import { db } from '@/lib/firebase';
import { doc, onSnapshot, collection, updateDoc } from 'firebase/firestore';

// Types for settings
interface SystemSettings {
  tpqName: string;
  address: string;
  whatsapp: string;
  announcementText: string;
  announcementActive: boolean;
  announcementLink: string;
  announcementSpeed: number; // seconds for one full ticker cycle
  latitude: number;
  longitude: number;
  mapEmbedUrl: string;
}

interface AlbumCoverSlideshowProps {
  images: string[];
  coverUrl: string;
  title: string;
}

function AlbumCoverSlideshow({ images, coverUrl, title }: AlbumCoverSlideshowProps) {
  const albumImages = images && images.length > 0 ? images : [coverUrl];
  const [currentIdx, setCurrentIdx] = useState(0);

  useEffect(() => {
    if (albumImages.length <= 1) return;
    const interval = setInterval(() => {
      setCurrentIdx(prev => (prev + 1) % albumImages.length);
    }, 4000);
    return () => clearInterval(interval);
  }, [albumImages]);

  return (
    <div className="aspect-[4/3] w-full relative overflow-hidden bg-slate-100">
      <AnimatePresence mode="popLayout">
        <motion.img
          key={currentIdx}
          src={albumImages[currentIdx]}
          alt={title}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.8, ease: 'easeInOut' }}
          className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      </AnimatePresence>
    </div>
  );
}


interface OrgMember {
  id: string;
  name: string;
  role: string;
  level: 1 | 2 | 3 | 4;
  description: string;
  motto: string;
  colorClass: string;
  photoUrl?: string; // static or fetched from Firestore
}

const orgMembers: OrgMember[] = [
  {
    id: 'pembina',
    name: 'Mochamad Samsudin, S.Kep,. Ns',
    role: 'Pembina',
    level: 1,
    description: 'Memberikan pembinaan, bimbingan, arahan, serta pengawasan berkala terhadap seluruh program perkembangan dan operasional TPQ.',
    motto: 'Menuntut ilmu adalah taqwa, menyampaikan ilmu adalah ibadah.',
    colorClass: 'from-[#4F46E5] to-[#7C3AED]'
  },
  {
    id: 'ketua',
    name: 'Fitriyani, S. Pd.I',
    role: 'Ketua',
    level: 2,
    description: 'Memimpin operasional harian, mengoordinasikan seluruh jajaran pengurus dan staf pengajar, serta menetapkan arah kebijakan akademis TPQ.',
    motto: 'Mendidik dengan hati, membentuk karakter qurani untuk generasi masa depan.',
    colorClass: 'from-[#10B981] to-[#059669]'
  },
  {
    id: 'sekretaris',
    name: 'Tri Astuti',
    role: 'Sekretaris',
    level: 3,
    description: 'Mengelola urusan administrasi kesekretariatan, pendataan berkas santri, penyusunan agenda kegiatan, serta persuratan resmi lembaga.',
    motto: 'Tertib administrasi, ikhlas mengabdi demi kemaslahatan santri.',
    colorClass: 'from-[#2563EB] to-[#1D4ED8]'
  },
  {
    id: 'bendahara',
    name: 'Tri Wahyu Handayani',
    role: 'Bendahara',
    level: 3,
    description: 'Mengelola dan mengawasi keuangan lembaga, merinci kas pemasukan dan pengeluaran operasional, serta menyusun laporan keuangan bulanan secara berkala.',
    motto: 'Amanah dalam pengelolaan keuangan bulanan, jujur dalam setiap pelaporan.',
    colorClass: 'from-[#F59E0B] to-[#D97706]'
  },
  {
    id: 'kurikulum',
    name: 'Yessi Lukito Ningtyas',
    role: 'Kurikulum',
    level: 3,
    description: 'Merancang silabus pembelajaran, menyusun jadwal materi pengajaran kelas, memformulasikan target kelulusan santri, serta menilai mutu akademis guru.',
    motto: 'Kurikulum kreatif dan aplikatif memudahkan santri mencintai Al-Qur\'an.',
    colorClass: 'from-[#06B6D4] to-[#0891B2]'
  },
  {
    id: 'pengajar1',
    name: 'Siti Helvina Sembiring S.Pd.I',
    role: 'Staf Pengajar',
    level: 4,
    description: 'Membimbing pembelajaran membaca Al-Qur\'an kelas lanjutan (tahsin), membina hafalan Juz 30 (tahfidz), dan menanamkan akhlak mulia.',
    motto: 'Sebaik-baik kalian adalah yang belajar Al-Qur\'an dan mengajarkannya.',
    colorClass: 'from-[#EC4899] to-[#D946EF]'
  },
  {
    id: 'pengajar2',
    name: 'Muhammad Kemal Afrilidzi',
    role: 'Staf Pengajar',
    level: 4,
    description: 'Mengajar wudhu dan shalat praktis, membimbing hafalan doa-doa harian, memimpin pembacaan zikir pagi/petang, serta mengajarkan adab dasar.',
    motto: 'Ibadah yang benar dimulai sejak dini dengan adab dan kebiasaan baik harian.',
    colorClass: 'from-[#84CC16] to-[#65A30D]'
  },
  {
    id: 'pengajar3',
    name: 'Indah Lestari S.Pd',
    role: 'Staf Pengajar',
    level: 4,
    description: 'Mengampu kelas Iqra dasar bagi anak-anak pemula, melatih pelafalan makhraj huruf hijaiyah, serta membimbing hafalan surat pendek.',
    motto: 'Sabar dan ceria membimbing langkah pertama santri mengenal kalam Allah.',
    colorClass: 'from-[#6366F1] to-[#4F46E5]'
  }
];

interface OrgMemberCardProps {
  member: OrgMember;
  photoUrl?: string;
}

function OrgMemberCard({ member, photoUrl }: OrgMemberCardProps) {
  const initials = member.name
    .split(' ')
    .filter((n) => n && !n.includes('.') && !n.includes(','))
    .slice(0, 2)
    .map((n) => n[0])
    .join('') || member.name[0];

  const resolvedPhoto = photoUrl || member.photoUrl || null;

  return (
    <motion.div
      layout
      className="w-full backdrop-blur-lg bg-white/30 border border-white/30 rounded-3xl p-6 shadow-soft hover:shadow-lg hover:bg-white/40 hover:border-white/50 hover:-translate-y-0.5 transition-all duration-300 relative overflow-hidden select-none flex flex-col justify-between"
    >
      <div className={`absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r ${member.colorClass}`} />

      <div className="space-y-4">
        {/* Header: Avatar & Info */}
        <div className="flex items-center gap-4">
          <div className={`w-14 h-14 rounded-2xl bg-gradient-to-tr ${member.colorClass} p-[1px] shadow-sm flex items-center justify-center shrink-0`}>
            {resolvedPhoto ? (
              <img
                src={resolvedPhoto}
                alt={member.name}
                className="w-full h-full rounded-2xl object-cover"
                onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
              />
            ) : (
              <div className="w-full h-full rounded-2xl backdrop-blur-md bg-white/85 flex items-center justify-center font-black text-base text-slate-800">
                {initials}
              </div>
            )}
          </div>
          <div className="text-left">
            <span className="text-[10px] uppercase tracking-widest font-black text-slate-400 block mb-0.5">
              {member.role}
            </span>
            <h4 className="text-sm font-black text-slate-900 leading-snug">
              {member.name}
            </h4>
          </div>
        </div>

        {/* Motto / Quote */}
        <div className="backdrop-blur-md bg-white/20 border border-white/25 p-3 rounded-2xl text-left relative overflow-hidden">
          <span className="text-[9px] text-[#7C3AED] font-black block uppercase tracking-widest mb-1">Motto</span>
          <p className="text-slate-700 text-xs italic font-semibold pl-2 border-l-2 border-[#7C3AED]/70 leading-relaxed">
            "{member.motto}"
          </p>
        </div>
      </div>
    </motion.div>
  );
}

export default function LandingPage() {
  // Live Settings State
  const [settings, setSettings] = useState<SystemSettings>({
    tpqName: 'TPQ NURUL KAROMAH',
    address: 'JL. MASJID NURUL KAROMAH NO. 12',
    whatsapp: '+62 812-8080-4211',
    announcementText: 'Penerimaan Santri Baru TPQ Nurul Karomah Tahun Ajaran 2026/2027 Telah Dibuka',
    announcementActive: true,
    announcementLink: '#pendaftaran',
    announcementSpeed: 28,
    latitude: -7.797068,
    longitude: 110.370529,
    mapEmbedUrl: ''
  });

  // UI States
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [galleryFilter, setGalleryFilter] = useState('Semua');
  const [lightboxAlbum, setLightboxAlbum] = useState<{
    title: string;
    category: string;
    date?: string;
    images: string[];
    currentIndex: number;
  } | null>(null);
  const [announcementClosed, setAnnouncementClosed] = useState(false);
  const [openCategories, setOpenCategories] = useState({
    pimpinan: false,
    manajemen: false,
    guru: false
  });

  // Teacher photos fetched from Firestore, keyed by normalized lowercase name
  const [teacherPhotoMap, setTeacherPhotoMap] = useState<Record<string, string>>({});

  const [heroSlides, setHeroSlides] = useState<string[]>([]);
  const [currentHeroIdx, setCurrentHeroIdx] = useState(0);
  const [galleryList, setGalleryList] = useState<any[]>([]);
  const [isMobile, setIsMobile] = useState(false);

  // Handle resize to set responsive image opacity
  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Read live settings from firestore
  useEffect(() => {
    const unsubscribe = onSnapshot(doc(db, 'settings', 'system'), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        if (data.whatsapp !== '+62 812-8080-4211') {
          updateDoc(doc(db, 'settings', 'system'), { whatsapp: '+62 812-8080-4211' }).catch(e => console.error(e));
        }
        setSettings({
          tpqName: data.tpqName || 'TPQ NURUL KAROMAH',
          address: data.address || 'JL. MASJID NURUL KAROMAH NO. 12',
          whatsapp: data.whatsapp || '+62 812-8080-4211',
          announcementText: data.announcementText || '',
          announcementActive: data.announcementActive !== undefined ? data.announcementActive : true,
          announcementLink: data.announcementLink || '#pendaftaran',
          announcementSpeed: data.announcementSpeed !== undefined ? data.announcementSpeed : 28,
          latitude: data.latitude !== undefined ? data.latitude : -7.797068,
          longitude: data.longitude !== undefined ? data.longitude : 110.370529,
          mapEmbedUrl: data.mapEmbedUrl || ''
        });
      }
    });

    return () => unsubscribe();
  }, []);

  // Fetch Hero Slideshow from firestore
  useEffect(() => {
    const unsubscribe = onSnapshot(collection(db, 'hero_slideshow'), (snapshot) => {
      const list: string[] = [];
      snapshot.forEach(docSnap => {
        const data = docSnap.data();
        if (data.url && !data.url.includes('hero_illustration.png')) list.push(data.url);
      });
      setHeroSlides(list);
    });

    return () => unsubscribe();
  }, []);

  // Fetch Gallery Items from firestore
  useEffect(() => {
    const unsubscribe = onSnapshot(collection(db, 'gallery'), (snapshot) => {
      const list: any[] = [];
      snapshot.forEach(docSnap => {
        list.push({ id: docSnap.id, ...docSnap.data() });
      });
      setGalleryList(list.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()));
    });

    return () => unsubscribe();
  }, []);

  // Fetch teacher photos from Firestore to display in org chart
  useEffect(() => {
    const unsubscribe = onSnapshot(collection(db, 'teachers'), (snapshot) => {
      const map: Record<string, string> = {};
      snapshot.forEach(docSnap => {
        const data = docSnap.data();
        if (data.name && data.photoUrl) {
          // Normalize: lowercase, trim → use as lookup key
          map[data.name.trim().toLowerCase()] = data.photoUrl;
        }
      });
      setTeacherPhotoMap(map);
    });
    return () => unsubscribe();
  }, []);

  // Helper: get teacher photo by name (handles spaces, punctuation, and academic degrees like "Fitriyani, S. Pd.I" <-> "Fitri Yani")
  const getTeacherPhoto = (name: string): string | undefined => {
    const key = name.trim().toLowerCase();
    if (teacherPhotoMap[key]) return teacherPhotoMap[key];

    const toCompact = (str: string) =>
      str
        .split(',')[0]
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');

    const targetCompact = toCompact(name);
    if (targetCompact) {
      const exactCompact = Object.keys(teacherPhotoMap).find((k) => toCompact(k) === targetCompact);
      if (exactCompact) return teacherPhotoMap[exactCompact];

      const partialCompact = Object.keys(teacherPhotoMap).find((k) => {
        const c = toCompact(k);
        return c.length >= 4 && (c.startsWith(targetCompact) || targetCompact.startsWith(c));
      });
      if (partialCompact) return teacherPhotoMap[partialCompact];
    }

    const firstWord = key.split(',')[0].trim().split(/\s+/)[0].replace(/[^a-z0-9]/g, '');
    const found = firstWord
      ? Object.keys(teacherPhotoMap).find((k) => k.replace(/[^a-z0-9\s]/g, '').startsWith(firstWord))
      : undefined;
    return found ? teacherPhotoMap[found] : undefined;
  };

  // Timer for Hero Slideshow (switches every 5 seconds)
  useEffect(() => {
    const slidesLength = heroSlides.length > 0 ? heroSlides.length : 3;
    const interval = setInterval(() => {
      setCurrentHeroIdx(prev => (prev + 1) % slidesLength);
    }, 5000);
    return () => clearInterval(interval);
  }, [heroSlides]);

  // SEO & Open Graph Tags Configuration
  useEffect(() => {
    document.title = "TPQ Nurul Karomah - Membentuk Generasi Qurani";

    // Description tag
    let metaDesc = document.querySelector('meta[name="description"]');
    if (!metaDesc) {
      metaDesc = document.createElement('meta');
      metaDesc.setAttribute('name', 'description');
      document.head.appendChild(metaDesc);
    }
    metaDesc.setAttribute('content', 'TPQ Nurul Karomah hadir untuk membantu anak-anak belajar membaca Al-Qur\'an, memahami ajaran Islam, serta membangun karakter Islami sejak dini.');

    // OG Tags
    const ogTags = [
      { property: 'og:title', content: 'TPQ Nurul Karomah - Membentuk Generasi Qurani' },
      { property: 'og:description', content: 'TPQ Nurul Karomah hadir untuk membantu anak-anak belajar membaca Al-Qur\'an, memahami ajaran Islam, serta membangun karakter Islami sejak dini.' },
      { property: 'og:image', content: 'https://tpqnurulkaromah.my.id/images/kegiatan_belajar.png' },
      { property: 'og:url', content: 'https://tpqnurulkaromah.my.id/' },
      { property: 'og:type', content: 'website' }
    ];

    ogTags.forEach(tag => {
      let el = document.querySelector(`meta[property="${tag.property}"]`);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute('property', tag.property);
        document.head.appendChild(el);
      }
      el.setAttribute('content', tag.content);
    });
  }, []);

  // Smooth Scroll Helper
  const scrollToSection = (id: string) => {
    setMobileMenuOpen(false);
    const element = document.getElementById(id);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth' });
    }
  };

  // Active Hero Slides list (with fallback)
  const activeHeroSlides = heroSlides.length > 0
    ? heroSlides
    : [
      '/images/kegiatan_belajar.png',
      '/images/kegiatan_hafalan.png'
    ];

  // Gallery Fallback Data
  const defaultGalleryItems = [
    { id: 'def_1', coverUrl: '/images/kegiatan_belajar.png', images: ['/images/kegiatan_belajar.png', '/images/kegiatan_hafalan.png'], title: 'Belajar Membaca Al-Qur\'an', category: 'Kegiatan Belajar', date: '2026-06-01' },
    { id: 'def_2', coverUrl: '/images/kegiatan_hafalan.png', images: ['/images/kegiatan_hafalan.png'], title: 'Setoran Hafalan Santri', category: 'Kegiatan Belajar', date: '2026-06-02' },
    { id: 'def_3', coverUrl: '/images/kegiatan_ramadhan.png', images: ['/images/kegiatan_ramadhan.png'], title: 'Buka Bersama & Pesantren Ramadhan', category: 'Ramadhan', date: '2026-06-03' },
    { id: 'def_4', coverUrl: '/images/kegiatan_lomba.png', images: ['/images/kegiatan_lomba.png'], title: 'Penerimaan Piala Juara Lomba Adzan', category: 'Lomba', date: '2026-06-04' },
    { id: 'def_5', coverUrl: '/images/kegiatan_wisuda.png', images: ['/images/kegiatan_wisuda.png'], title: 'Prosesi Wisuda Kelulusan Santri', category: 'Wisuda', date: '2026-06-05' },
    { id: 'def_6', coverUrl: '/images/kegiatan_qurban.png', images: ['/images/kegiatan_qurban.png'], title: 'Pendistribusian Daging Qurban', category: 'Qurban', date: '2026-06-06' }
  ];

  const activeGallerySource = galleryList.length > 0 ? galleryList : defaultGalleryItems;

  const categoriesList = Array.from(new Set([
    'Semua',
    ...activeGallerySource.map(item => item.category)
  ]));

  const filteredGallery = galleryFilter === 'Semua'
    ? activeGallerySource
    : activeGallerySource.filter(item => item.category === galleryFilter);

  // Lightbox Album Handlers
  const handleOpenAlbum = (item: any) => {
    const albumImages = item.images && item.images.length > 0 ? item.images : [item.coverUrl || item.url];
    setLightboxAlbum({
      title: item.title,
      category: item.category,
      date: item.date,
      images: albumImages,
      currentIndex: 0
    });
  };

  const handleNextPhoto = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!lightboxAlbum) return;
    setLightboxAlbum(prev => {
      if (!prev) return null;
      return { ...prev, currentIndex: (prev.currentIndex + 1) % prev.images.length };
    });
  };

  const handlePrevPhoto = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!lightboxAlbum) return;
    setLightboxAlbum(prev => {
      if (!prev) return null;
      return { ...prev, currentIndex: (prev.currentIndex - 1 + prev.images.length) % prev.images.length };
    });
  };

  // Animations configuration
  const fadeUp = {
    hidden: { opacity: 0, y: 30 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.6, ease: 'easeOut' } }
  } as const;

  const slideInLeft = {
    hidden: { opacity: 0, x: -40 },
    visible: { opacity: 1, x: 0, transition: { duration: 0.6, ease: 'easeOut' } }
  } as const;

  const slideInRight = {
    hidden: { opacity: 0, x: 40 },
    visible: { opacity: 1, x: 0, transition: { duration: 0.6, ease: 'easeOut' } }
  } as const;

  const showAnnouncement = settings.announcementActive && settings.announcementText && !announcementClosed;
  const headerHeightClass = showAnnouncement ? 'pt-[104px]' : 'pt-[64px]';

  return (
    <div className="bg-[#F9FAFB] text-slate-800 font-sans antialiased overflow-x-hidden scroll-smooth selection:bg-[#7C3AED] selection:text-white">

      {/* FIXED HEADER WRAPPER */}
      <div className="fixed top-0 left-0 right-0 z-40 w-full">
        {/* 2. NAVBAR */}
        <header className="bg-white/80 backdrop-blur-lg border-b border-gray-100 shadow-sm transition-all duration-300">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
            {/* Logo & Name */}
            <div className="flex items-center gap-3 cursor-pointer" onClick={() => scrollToSection('beranda')}>
              <img src="/logo_tpq.png" alt="Logo TPQ" className="h-10 w-10 object-contain" />
              <div>
                <span className="text-[#7C3AED] font-black text-base md:text-lg block tracking-tight">TPQ NURUL KAROMAH</span>
                <span className="text-slate-400 text-[9px] tracking-wider uppercase font-bold block -mt-1">Membentuk Generasi Qurani</span>
              </div>
            </div>

            {/* Desktop Nav Items */}
            <nav className="hidden lg:flex items-center gap-8 font-semibold text-xs text-slate-600">
              {['Beranda', 'Tentang Kami', 'Struktur', 'Program', 'Kegiatan', 'Galeri', 'Kontak'].map((menu) => {
                const ids: Record<string, string> = {
                  'Beranda': 'beranda',
                  'Tentang Kami': 'tentang',
                  'Struktur': 'struktur',
                  'Program': 'program',
                  'Kegiatan': 'kegiatan',
                  'Galeri': 'galeri',
                  'Kontak': 'kontak'
                };
                return (
                  <button
                    key={menu}
                    onClick={() => scrollToSection(ids[menu])}
                    className="hover:text-[#7C3AED] transition-colors relative py-1.5 group cursor-pointer"
                  >
                    {menu}
                    <span className="absolute bottom-0 left-0 w-0 h-0.5 bg-[#7C3AED] transition-all group-hover:w-full" />
                  </button>
                );
              })}
            </nav>

            {/* Action Buttons */}
            <div className="hidden lg:flex items-center gap-3">
              <button
                onClick={() => scrollToSection('kontak')}
                className="border border-[#7C3AED] text-[#7C3AED] hover:bg-purple-50 px-4 py-2 rounded-full font-bold text-[11px] transition-all active:scale-[0.97] cursor-pointer"
              >
                Hubungi Kami
              </button>
              <motion.div
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
              >
                <Link
                  to="/login"
                  className="bg-[#7C3AED] text-white hover:bg-[#6D28D9] px-5 py-2 rounded-full font-bold text-[11px] block text-center transition-all shadow-md shadow-purple-100 cursor-pointer"
                >
                  Masuk Sistem
                </Link>
              </motion.div>
            </div>

            {/* Hamburger Menu Icon */}
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 text-slate-600 hover:text-[#7C3AED] focus:outline-none cursor-pointer"
            >
              <Menu className="w-6 h-6" />
            </button>
          </div>
        </header>

        {/* 1. ANNOUNCEMENT BAR — Running Text Ticker */}
        <AnimatePresence>
          {showAnnouncement && (() => {
            // Split by newline → join with separator for ticker segments
            const segments = settings.announcementText
              .split('\n')
              .map(s => s.trim())
              .filter(Boolean);
            const tickerText = segments.join('   ✦   ');

            return (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="bg-[#7C3AED] text-white relative z-30 overflow-hidden shadow-md border-b border-purple-600/60"
              >
                <div className="flex items-center h-9">
                  {/* Left badge */}
                  <div className="shrink-0 flex items-center gap-1.5 bg-white/15 px-3 h-full border-r border-white/20 z-10">
                    <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-ping" />
                    <span className="text-[10px] font-black uppercase tracking-widest whitespace-nowrap text-white/90">
                      Info
                    </span>
                  </div>

                  {/* Scrolling text area */}
                  <div className="flex-1 overflow-hidden relative">
                    {/* Fade masks on left & right */}
                    <div className="absolute left-0 top-0 bottom-0 w-8 bg-gradient-to-r from-[#7C3AED] to-transparent z-10 pointer-events-none" />
                    <div className="absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-[#7C3AED] to-transparent z-10 pointer-events-none" />

                    {/* The ticker track — width: max-content ensures -50% = exactly one text copy */}
                    <div
                      className="flex items-center"
                      style={{
                        width: 'max-content',
                        animation: `ticker-scroll ${settings.announcementSpeed}s linear infinite`
                      }}
                    >
                      <span className="text-xs font-semibold text-white/95 px-6 whitespace-nowrap">
                        {tickerText}
                      </span>
                      {/* Duplicate for seamless looping */}
                      <span className="text-xs font-semibold text-white/95 px-6 whitespace-nowrap" aria-hidden="true">
                        {tickerText}
                      </span>
                    </div>
                  </div>

                  {/* Close button */}
                  <button
                    onClick={() => setAnnouncementClosed(true)}
                    className="shrink-0 px-3 h-full flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 transition-colors border-l border-white/20 cursor-pointer"
                    aria-label="Tutup pengumuman"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </motion.div>
            );
          })()}
        </AnimatePresence>
      </div>

      {/* Mobile Navigation Side Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <>
            {/* Backdrop Overlay */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs cursor-pointer"
            />

            {/* Drawer Panel */}
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'tween', duration: 0.3, ease: 'easeInOut' }}
              className="fixed top-0 right-0 bottom-0 z-50 w-[290px] sm:w-[320px] bg-white p-6 shadow-2xl flex flex-col justify-between"
            >
              <div>
                {/* Header inside Menu */}
                <div className="flex items-center justify-between pb-6 border-b border-gray-100">
                  <div className="flex items-center gap-2">
                    <img src="/logo_tpq.png" alt="Logo" className="h-8 w-8 object-contain" />
                    <div>
                      <span className="text-[#7C3AED] font-black text-xs block tracking-tight">TPQ NURUL KAROMAH</span>
                      <span className="text-slate-400 text-[8px] tracking-wider uppercase font-bold block -mt-1">Generasi Qurani</span>
                    </div>
                  </div>
                  <button
                    onClick={() => setMobileMenuOpen(false)}
                    className="p-1.5 text-slate-500 hover:text-[#7C3AED] hover:bg-slate-50 rounded-lg cursor-pointer transition-colors"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Navigation Links */}
                <nav className="flex flex-col gap-3 pt-8 text-xs font-black text-slate-700">
                  {[
                    { label: 'Beranda', id: 'beranda' },
                    { label: 'Tentang Kami', id: 'tentang' },
                    { label: 'Struktur Organisasi', id: 'struktur' },
                    { label: 'Program Pembelajaran', id: 'program' },
                    { label: 'Kegiatan TPQ', id: 'kegiatan' },
                    { label: 'Galeri Foto', id: 'galeri' },
                    { label: 'Hubungi Kami', id: 'kontak' }
                  ].map((item) => (
                    <button
                      key={item.id}
                      onClick={() => {
                        setMobileMenuOpen(false);
                        scrollToSection(item.id);
                      }}
                      className="text-left py-2.5 px-3 hover:bg-purple-50/60 hover:text-[#7C3AED] rounded-xl transition-all cursor-pointer flex items-center justify-between group"
                    >
                      <span>{item.label}</span>
                      <ArrowRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity text-[#7C3AED]" />
                    </button>
                  ))}
                </nav>
              </div>

              {/* Mobile Footer CTAs */}
              <div className="space-y-3 pt-6 border-t border-gray-100">
                <motion.div
                  whileTap={{ scale: 0.97 }}
                >
                  <Link
                    to="/login"
                    onClick={() => setMobileMenuOpen(false)}
                    className="block text-center bg-[#7C3AED] text-white py-3 rounded-xl font-bold text-xs shadow-md shadow-purple-100 hover:bg-[#6D28D9] transition-colors w-full"
                  >
                    Masuk Sistem
                  </Link>
                </motion.div>
                <a
                  href="https://tpq-fcm-relay.kemzkun.workers.dev/download/TPQ.Nurul.Karomah.apk"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center justify-center gap-2 w-full text-center bg-emerald-600 text-white py-3 rounded-xl font-bold text-xs shadow-md shadow-emerald-100 hover:bg-emerald-700 transition-colors"
                >
                  <Download className="w-4 h-4" />
                  <span>Unduh Aplikasi (Android)</span>
                </a>
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    scrollToSection('kontak');
                  }}
                  className="block w-full text-center border border-gray-200 text-slate-700 py-3 rounded-xl font-bold text-xs bg-slate-50 hover:bg-slate-100 transition-colors"
                >
                  Hubungi Kami
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* 3. HERO SECTION (DYNAMIC SLIDESHOW BACKGROUND BLENDING WITH TEXT) */}
      <section id="beranda" className={`relative overflow-hidden min-h-screen ${headerHeightClass} scroll-mt-16 flex items-center bg-[#F9FAFB]`}>
        {/* Slideshow background */}
        <div className="absolute inset-0 z-0">
          <AnimatePresence mode="wait">
            <motion.img
              key={currentHeroIdx}
              src={activeHeroSlides[currentHeroIdx]}
              initial={{ opacity: 0, scale: 1.05 }}
              animate={{ opacity: isMobile ? 0.5 : 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.2, ease: 'easeInOut' }}
              className="w-full h-full object-cover object-center"
            />
          </AnimatePresence>
          {/* Blend Overlay: Fades from solid background color to transparent */}
          <div className="absolute inset-0 bg-gradient-to-b from-[#F9FAFB] via-[#F9FAFB]/40 to-[#F9FAFB] md:bg-gradient-to-r md:from-[#F9FAFB] md:via-[#F9FAFB] md:via-45% md:to-transparent" />
        </div>

        {/* Subtle Islamic Geometrical Background Ornaments */}
        <div className="absolute inset-0 opacity-[0.02] pointer-events-none flex items-center justify-center z-10">
          <svg className="w-[800px] h-[800px] text-[#7C3AED]" fill="currentColor" viewBox="0 0 100 100">
            <polygon points="50,0 65,35 100,50 65,65 50,100 35,65 0,50 35,35" />
            <circle cx="50" cy="50" r="15" fill="none" stroke="currentColor" strokeWidth="2" />
          </svg>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-20 w-full pt-10 pb-16 md:pt-14 md:pb-20">
          <div className="max-w-2xl text-center md:text-left space-y-5">

            <motion.h1
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true }}
              variants={fadeUp}
              className="text-3xl sm:text-4xl lg:text-5xl font-black text-slate-900 leading-[1.2] tracking-tight"
            >
              Membentuk <span className="text-[#7C3AED]">Generasi Qurani</span>, Berakhlak Mulia & Berprestasi
            </motion.h1>

            <motion.p
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true }}
              variants={fadeUp}
              className="text-slate-700 text-sm sm:text-base leading-relaxed font-semibold max-w-xl"
            >
              TPQ Nurul Karomah hadir untuk membantu anak-anak belajar membaca Al-Qur'an dengan benar, memahami pokok ajaran Islam, serta membangun karakter Islami yang kuat sejak usia dini.
            </motion.p>

            {/* CTA Buttons */}
            <motion.div
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true }}
              variants={fadeUp}
              className="flex flex-col sm:flex-row items-center gap-3 pt-2 justify-center md:justify-start"
            >
              <button
                onClick={() => scrollToSection('pendaftaran')}
                className="w-full sm:w-auto bg-[#16A34A] hover:bg-[#15803D] text-white px-7 py-3.5 rounded-3xl font-bold text-xs transition-all shadow-lg shadow-green-100 transform hover:-translate-y-0.5 active:translate-y-0 cursor-pointer flex items-center justify-center gap-2"
              >
                Daftar Santri Baru
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                onClick={() => scrollToSection('kontak')}
                className="w-full sm:w-auto border border-slate-300 bg-white/80 hover:bg-white hover:border-slate-400 text-slate-700 px-7 py-3.5 rounded-3xl font-bold text-xs transition-all shadow-sm transform hover:-translate-y-0.5 active:translate-y-0 cursor-pointer"
              >
                Hubungi Kami
              </button>
              <a
                href="https://tpq-fcm-relay.kemzkun.workers.dev/download/TPQ.Nurul.Karomah.apk"
                target="_blank"
                rel="noopener noreferrer"
                className="lg:hidden w-full sm:w-auto bg-[#7C3AED] hover:bg-[#6D28D9] text-white px-7 py-3.5 rounded-3xl font-bold text-xs transition-all shadow-lg shadow-purple-200 flex items-center justify-center gap-2"
              >
                <Smartphone className="w-4 h-4" />
                <span>Unduh Aplikasi Android</span>
                <Download className="w-3.5 h-3.5 opacity-90" />
              </a>
            </motion.div>
          </div>
        </div>
      </section>

      {/* 4. TENTANG KAMI SECTION */}
      <section id="tentang" className="py-20 bg-white relative overflow-hidden scroll-mt-16">
        {/* Decorative thin grid */}
        <div className="absolute inset-0 opacity-[0.02] bg-[radial-gradient(#7C3AED_1px,transparent_1px)] [background-size:16px_16px] pointer-events-none" />

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">

          <div className="text-center max-w-3xl mx-auto mb-16 space-y-4">
            <span className="text-sm font-black text-[#7C3AED] uppercase tracking-wider">Profil Lembaga</span>
            <h2 className="text-3xl sm:text-4xl font-black text-slate-950">Mengenal Lebih Dekat TPQ Nurul Karomah</h2>
            <p className="text-slate-500 font-medium leading-relaxed">
              Didirikan dengan visi mulia untuk melahirkan generasi penerus bangsa yang shalih, cerdas, berkarakter mulia, serta cinta Al-Qur'an.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              {
                title: 'Sejarah Singkat',
                desc: 'Didirikan sejak tahun 2012, berawal dari pembangunan Masjid Nurul Karomah hingga kini membangun lembaga TPQ dengan kurikulum terstruktur dan puluhan santri aktif',
                icon: BookOpen,
                color: 'bg-purple-100 text-[#7C3AED] group-hover:bg-[#7C3AED] group-hover:text-white',
                border: 'hover:border-purple-200'
              },
              {
                title: 'Visi Lembaga',
                desc: 'Terwujudnya lembaga pendidikan Al-Qur\'an yang unggul, menyenangkan, serta mampu mencetak generasi qurani yang berakhlak mulia dan mandiri.',
                icon: Compass,
                color: 'bg-green-100 text-[#16A34A] group-hover:bg-[#16A34A] group-hover:text-white',
                border: 'hover:border-green-200'
              },
              {
                title: 'Misi Utama',
                desc: 'Menyelenggarakan pembelajaran Al-Qur\'an yang efektif, menanamkan nilai-nilai adab islami harian, serta mengembangkan potensi minat bakat santri.',
                icon: Target,
                color: 'bg-amber-100 text-amber-600 group-hover:bg-amber-500 group-hover:text-white',
                border: 'hover:border-amber-200'
              },
              {
                title: 'Tujuan Pendidikan',
                desc: 'Membekali lulusan agar mampu membaca Al-Qur\'an secara tartil tajwid, menguasai hafalan juz 30, mempraktikkan ibadah harian secara benar, dan beradab luhur.',
                icon: GraduationCap,
                color: 'bg-blue-100 text-blue-600 group-hover:bg-blue-500 group-hover:text-white',
                border: 'hover:border-blue-200'
              }
            ].map((card, idx) => (
              <motion.div
                key={idx}
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true, margin: '-50px' }}
                variants={fadeUp}
                custom={idx}
                className={`group bg-white p-8 rounded-[24px] shadow-soft border border-slate-100 transition-all duration-300 hover:shadow-xl hover:-translate-y-1 ${card.border}`}
              >
                <div className={`w-12 h-12 rounded-2xl flex items-center justify-center mb-6 transition-all duration-300 ${card.color}`}>
                  <card.icon className="w-6 h-6" />
                </div>
                <h3 className="text-lg font-black text-slate-900 group-hover:text-[#7C3AED] transition-colors mb-3">
                  {card.title}
                </h3>
                <p className="text-slate-500 text-sm font-medium leading-relaxed">
                  {card.desc}
                </p>
              </motion.div>
            ))}
          </div>

        </div>
      </section>

      {/* 5. STRUKTUR ORGANISASI SECTION (INTERACTIVE CARDS) */}
      <section id="struktur" className="py-20 bg-gradient-to-b from-slate-50 to-slate-100/50 relative overflow-hidden scroll-mt-16">
        {/* Soft decorative background shapes */}
        <div className="absolute top-0 right-0 w-96 h-96 bg-purple-100/20 rounded-full blur-3xl -z-10 pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-96 h-96 bg-emerald-50/30 rounded-full blur-3xl -z-10 pointer-events-none" />

        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">

          <div className="text-center max-w-3xl mx-auto mb-16 space-y-4">
            <span className="text-xs font-black text-[#7C3AED] bg-purple-50 border border-purple-100 px-4 py-1.5 rounded-full uppercase tracking-wider inline-block">
              Struktur Organisasi
            </span>
            <h2 className="text-3xl sm:text-4xl font-black text-slate-950">Manajemen & Dewan Pengajar</h2>
            <p className="text-slate-500 font-medium leading-relaxed">
              Sinergi pengurus dan pendidik dalam menyelenggarakan pendidikan Al-Qur'an terbaik bagi santri. Klik judul kategori untuk menyembunyikan atau menampilkan daftar.
            </p>
          </div>

          <div className="space-y-8 max-w-5xl mx-auto">

            {/* Kelompok Pimpinan & Dewan Pembina */}
            <div className="space-y-4 bg-white/30 backdrop-blur-xs p-4 sm:p-6 rounded-[32px] border border-white/40 shadow-xs">
              <button
                onClick={() => setOpenCategories(prev => ({ ...prev, pimpinan: !prev.pimpinan }))}
                className="w-full flex items-center justify-between group cursor-pointer focus:outline-none"
              >
                <div className="flex items-center gap-3">
                  <span className="w-1.5 h-6 bg-[#7C3AED] rounded-full" />
                  <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider group-hover:text-[#7C3AED] transition-colors">
                    Pimpinan & Dewan Pembina
                  </h3>
                </div>
                <div className="text-slate-400 group-hover:text-slate-600 transition-transform duration-300" style={{ transform: openCategories.pimpinan ? 'rotate(180deg)' : 'rotate(0)' }}>
                  ▼
                </div>
              </button>

              <AnimatePresence initial={false}>
                {openCategories.pimpinan && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.3 }}
                    className="overflow-hidden pt-4"
                  >
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {orgMembers.slice(0, 2).map((member) => (
                        <OrgMemberCard
                          key={member.id}
                          member={member}
                          photoUrl={member.id === 'pembina' ? '/images/pembina.jpg' : getTeacherPhoto(member.name)}
                        />
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Kelompok Staf Inti & Manajemen */}
            <div className="space-y-4 bg-white/30 backdrop-blur-xs p-4 sm:p-6 rounded-[32px] border border-white/40 shadow-xs">
              <button
                onClick={() => setOpenCategories(prev => ({ ...prev, manajemen: !prev.manajemen }))}
                className="w-full flex items-center justify-between group cursor-pointer focus:outline-none"
              >
                <div className="flex items-center gap-3">
                  <span className="w-1.5 h-6 bg-[#10B981] rounded-full" />
                  <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider group-hover:text-[#10B981] transition-colors">
                    Manajemen & Staf Inti
                  </h3>
                </div>
                <div className="text-slate-400 group-hover:text-slate-600 transition-transform duration-300" style={{ transform: openCategories.manajemen ? 'rotate(180deg)' : 'rotate(0)' }}>
                  ▼
                </div>
              </button>

              <AnimatePresence initial={false}>
                {openCategories.manajemen && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.3 }}
                    className="overflow-hidden pt-4"
                  >
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                      {orgMembers.slice(2, 5).map((member) => (
                        <OrgMemberCard
                          key={member.id}
                          member={member}
                          photoUrl={getTeacherPhoto(member.name)}
                        />
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Kelompok Dewan Guru */}
            <div className="space-y-4 bg-white/30 backdrop-blur-xs p-4 sm:p-6 rounded-[32px] border border-white/40 shadow-xs">
              <button
                onClick={() => setOpenCategories(prev => ({ ...prev, guru: !prev.guru }))}
                className="w-full flex items-center justify-between group cursor-pointer focus:outline-none"
              >
                <div className="flex items-center gap-3">
                  <span className="w-1.5 h-6 bg-rose-500 rounded-full" />
                  <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider group-hover:text-rose-500 transition-colors">
                    Staf Pengajar / Dewan Guru
                  </h3>
                </div>
                <div className="text-slate-400 group-hover:text-slate-600 transition-transform duration-300" style={{ transform: openCategories.guru ? 'rotate(180deg)' : 'rotate(0)' }}>
                  ▼
                </div>
              </button>

              <AnimatePresence initial={false}>
                {openCategories.guru && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.3 }}
                    className="overflow-hidden pt-4"
                  >
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                      {orgMembers.slice(5).map((member) => (
                        <OrgMemberCard
                          key={member.id}
                          member={member}
                          photoUrl={getTeacherPhoto(member.name)}
                        />
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

          </div>

        </div>
      </section>

      {/* 6. PROGRAM PEMBELAJARAN SECTION */}
      <section id="program" className="py-20 bg-[#F9FAFB] scroll-mt-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">

          <div className="text-center max-w-3xl mx-auto mb-16 space-y-4">
            <span className="text-sm font-black text-[#16A34A] uppercase tracking-wider">Layanan Pendidikan</span>
            <h2 className="text-3xl sm:text-4xl font-black text-slate-950">Program Unggulan TPQ Nurul Karomah</h2>
            <p className="text-slate-500 font-medium leading-relaxed">
              Kami menyusun kurikulum holistik yang menggabungkan aspek tartil bacaan, hafalan Al-Qur'an, pemahaman syariat, serta pembangunan adab islami.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {[
              {
                title: 'Tahsin Al-Qur\'an',
                desc: 'Bimbingan intensif membaca Al-Qur\'an dari dasar (Iqra) hingga tartil, fokus pada pelafalan huruf (makharijul huruf) dan hukum tajwid yang benar.',
                image: '/images/tahsin.png'
              },
              {
                title: 'Tahfidz Al-Qur\'an',
                desc: 'Program setoran hafalan juz 30 dan surat-surat pilihan secara berkala dengan pendampingan mutqin, serta pengulangan (muraja\'ah) yang disiplin.',
                image: '/images/tahfidz.png'
              },
              {
                title: 'Adab dan Akhlak',
                desc: 'Penanaman tata krama islami, rasa hormat kepada orang tua/guru, kasih sayang sesama teman, serta pembentukan etika luhur dalam pergaulan sehari-hari.',
                image: '/images/adab.png'
              },
              {
                title: 'Fiqih Dasar',
                desc: 'Pembelajaran dasar-dasar syariat islam meliputi tata cara thaharah (bersuci), wudhu, rukun islam, dan pemahaman halal-haram sederhana.',
                image: '/images/fiqih.png'
              },
              {
                title: 'Doa Harian',
                desc: 'Hafalan dan pembiasaan doa-doa harian penting, mulai doa bangun tidur, doa makan, masuk masjid, hingga doa memohon ampunan orang tua.',
                image: '/images/doa.png'
              },
              {
                title: 'Praktik Ibadah',
                desc: 'Pelatihan langsung gerakan shalat fardhu dan sunnah, shalat berjamaah, praktek manasik haji cilik, hingga adzan secara benar dan percaya diri.',
                image: '/images/ibadah.png'
              }
            ].map((prog, idx) => (
              <motion.div
                key={idx}
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true, margin: '-50px' }}
                variants={fadeUp}
                className="bg-white p-8 rounded-[24px] border border-slate-100 hover:border-purple-100 shadow-soft hover:shadow-xl transition-all duration-300"
              >
                <div className="w-16 h-16 flex items-center justify-center mb-6">
                  <img src={prog.image} alt={prog.title} className="w-full h-full object-contain" />
                </div>
                <h3 className="text-xl font-black text-slate-900 mb-3">{prog.title}</h3>
                <p className="text-slate-500 text-sm sm:text-base leading-relaxed font-medium">
                  {prog.desc}
                </p>
              </motion.div>
            ))}
          </div>

        </div>
      </section>

      {/* 6. KEGIATAN TPQ SECTION (GRID GALLERY WITH OVERLAY) */}
      <section id="kegiatan" className="py-20 bg-white scroll-mt-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">

          <div className="text-center max-w-3xl mx-auto mb-16 space-y-4">
            <span className="text-sm font-black text-[#7C3AED] uppercase tracking-wider">Aktivitas Santri</span>
            <h2 className="text-3xl sm:text-4xl font-black text-slate-950">Ragam Kegiatan Di TPQ Nurul Karomah</h2>
            <p className="text-slate-500 font-medium leading-relaxed">
              Dokumentasi berbagai agenda rutin dan temporer santri dalam membangun kecintaan terhadap nilai-nilai keislaman dan ukhuwah.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              { title: 'Belajar Mengaji Harian', desc: 'Mengaji bersama dengan bimbingan ustadz/ustadzah.', img: '/images/kegiatan_belajar.png' },
              { title: 'Muroja\'ah & Hafalan Qur\'an', desc: 'Melatih konsentrasi dan kekuatan hafalan santri.', img: '/images/kegiatan_hafalan.png' },
              { title: 'Pesantren Kilat Ramadhan', desc: 'Pendalaman agama, buka puasa bersama, dan tadarus malam.', img: '/images/kegiatan_ramadhan.png' }
            ].map((keg, idx) => (
              <motion.div
                key={idx}
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true, margin: '-50px' }}
                variants={fadeUp}
                className="group relative overflow-hidden rounded-[24px] shadow-soft aspect-[4/3] cursor-pointer"
              >
                {/* Background Image */}
                <img
                  src={keg.img}
                  alt={keg.title}
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
                />
                {/* Dark Overlay Gradient */}
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent opacity-85 group-hover:opacity-95 transition-opacity duration-300" />

                {/* Text Content */}
                <div className="absolute inset-0 p-6 flex flex-col justify-end text-white">
                  <h3 className="text-lg md:text-xl font-black tracking-tight">{keg.title}</h3>
                  <p className="text-white/80 text-xs md:text-sm mt-1 transform translate-y-2 opacity-0 group-hover:translate-y-0 group-hover:opacity-100 transition-all duration-300 font-medium">
                    {keg.desc}
                  </p>
                </div>
              </motion.div>
            ))}
          </div>

        </div>
      </section>

      {/* 7. GALERI KEGIATAN (MASONRY GALLERY + FILTER + LIGHTBOX) */}
      <section id="galeri" className="py-20 bg-[#F9FAFB] scroll-mt-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">

          <div className="text-center max-w-3xl mx-auto mb-12 space-y-4">
            <span className="text-sm font-black text-[#16A34A] uppercase tracking-wider">Galeri Foto</span>
            <h2 className="text-3xl sm:text-4xl font-black text-slate-950">Koleksi Dokumentasi Kegiatan</h2>
            <p className="text-slate-500 font-medium leading-relaxed">
              Jelajahi momen-momen terbaik dan kenangan indah santri dalam menuntut ilmu agama.
            </p>
          </div>

          {/* Filter Categories Tabs */}
          <div className="flex flex-wrap items-center justify-center gap-2 mb-10">
            {categoriesList.map((cat) => (
              <button
                key={cat}
                onClick={() => setGalleryFilter(cat)}
                className={`px-5 py-2.5 rounded-full text-xs font-black transition-all cursor-pointer ${galleryFilter === cat
                  ? 'bg-[#7C3AED] text-white shadow-md shadow-purple-100'
                  : 'bg-slate-50 border border-slate-200 text-slate-600 hover:bg-slate-100 hover:border-slate-300'
                  }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Grid Layout */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 w-full">
            <AnimatePresence mode="popLayout">
              {filteredGallery.map((item, idx) => (
                <motion.div
                  layout
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.3 }}
                  key={idx}
                  onClick={() => handleOpenAlbum(item)}
                  className="bg-white rounded-[24px] overflow-hidden border border-slate-100 shadow-soft hover:shadow-xl transition-all duration-300 cursor-zoom-in group relative block"
                >
                  {/* Album Badge */}
                  <div className="absolute top-3 left-3 bg-[#2E0B85]/85 backdrop-blur-md text-white text-[10px] font-black px-2.5 py-1 rounded-full flex items-center gap-1 shadow-md z-10">
                    <ImageIcon className="w-3.5 h-3.5 text-emerald-400" />
                    {(item.images?.length || 1)} Foto
                  </div>

                  {/* 4:3 Aspect Ratio Image Wrapper */}
                  <AlbumCoverSlideshow
                    images={item.images}
                    coverUrl={item.coverUrl || item.url}
                    title={item.title}
                  />

                  {/* Subtle info card at bottom */}
                  <div className="p-4 bg-white border-t border-slate-50 flex items-center justify-between">
                    <div>
                      <h4 className="text-xs font-black text-slate-800">{item.title}</h4>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="text-[10px] text-[#7C3AED] font-bold">{item.category}</span>
                        {item.date && (
                          <>
                            <span className="text-slate-300 text-[9px] font-black">&bull;</span>
                            <span className="text-[9px] text-slate-400 font-bold">{item.date}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <span className="text-[10px] bg-slate-50 border border-slate-100 text-slate-400 font-bold px-2 py-0.5 rounded-full">Lihat Album</span>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>

        </div>
      </section>

      {/* Lightbox Modal */}
      <AnimatePresence>
        {lightboxAlbum && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/95 flex flex-col justify-center items-center p-4"
            onClick={() => setLightboxAlbum(null)}
          >
            {/* Close Button */}
            <button
              onClick={() => setLightboxAlbum(null)}
              className="absolute top-4 right-4 text-white hover:text-red-400 p-2 focus:outline-none cursor-pointer z-20"
            >
              <X className="w-8 h-8" />
            </button>

            {/* Left Arrow */}
            {lightboxAlbum.images.length > 1 && (
              <button
                onClick={handlePrevPhoto}
                className="absolute left-4 top-1/2 -translate-y-1/2 bg-white/10 hover:bg-white/20 text-white rounded-full p-2.5 transition-colors cursor-pointer z-10"
                title="Foto Sebelumnya"
              >
                <ChevronLeft className="w-8 h-8" />
              </button>
            )}

            {/* Right Arrow */}
            {lightboxAlbum.images.length > 1 && (
              <button
                onClick={handleNextPhoto}
                className="absolute right-4 top-1/2 -translate-y-1/2 bg-white/10 hover:bg-white/20 text-white rounded-full p-2.5 transition-colors cursor-pointer z-10"
                title="Foto Berikutnya"
              >
                <ChevronRight className="w-8 h-8" />
              </button>
            )}

            {/* Image Container */}
            <motion.div
              initial={{ scale: 0.9 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.9 }}
              className="relative max-w-4xl max-h-[80vh] flex flex-col items-center"
              onClick={(e) => e.stopPropagation()} // Prevent close on click inside image
            >
              <img
                src={lightboxAlbum.images[lightboxAlbum.currentIndex]}
                alt={lightboxAlbum.title}
                className="max-w-full max-h-[70vh] object-contain rounded-2xl shadow-2xl border-2 border-white/10"
              />

              {/* Caption */}
              <div className="text-center mt-4 text-white max-w-xl">
                <span className="text-[10px] tracking-widest uppercase font-bold text-[#16A34A]">{lightboxAlbum.category}</span>
                <h3 className="text-lg md:text-xl font-bold mt-1">{lightboxAlbum.title}</h3>
                {lightboxAlbum.date && (
                  <span className="text-xs text-slate-400 font-semibold block mt-1">Tanggal: {lightboxAlbum.date}</span>
                )}
                {lightboxAlbum.images.length > 1 && (
                  <span className="block text-xs text-slate-300 mt-2 font-bold bg-white/5 border border-white/10 rounded-full px-3 py-0.5 inline-block">
                    Foto {lightboxAlbum.currentIndex + 1} dari {lightboxAlbum.images.length}
                  </span>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 8. INFORMASI PENDAFTARAN SECTION */}
      <section id="pendaftaran" className="py-20 bg-white scroll-mt-16">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">

          <motion.div
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true }}
            variants={fadeUp}
            className="bg-gradient-to-br from-white to-purple-50/30 rounded-[32px] border border-slate-100 p-8 md:p-12 shadow-soft hover:shadow-xl transition-all duration-300"
          >
            <div className="text-center max-w-2xl mx-auto mb-10 space-y-3">
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-green-100 text-[#16A34A] text-xs font-extrabold tracking-wider uppercase">
                <Calendar className="w-3.5 h-3.5" />
                Penerimaan Santri Baru
              </span>
              <h2 className="text-3xl font-black text-slate-900">Alur & Informasi Pendaftaran</h2>
              <p className="text-slate-500 font-medium text-sm sm:text-base">
                Siapkan berkas administrasi dan daftarkan putra-putri tercinta untuk memulai petualangan spiritual mulia.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 md:gap-12">
              {/* Left Column: Requirements */}
              <div className="space-y-6">
                <h3 className="text-lg font-black text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
                  <span className="w-6 h-6 rounded-lg bg-[#7C3AED] text-white text-xs font-black flex items-center justify-center">1</span>
                  Persyaratan Dokumen
                </h3>
                <ul className="space-y-4">
                  {[
                    'Fotokopi Kartu Keluarga (KK) - 1 Lembar',
                    'Fotokopi Akta Kelahiran Anak - 1 Lembar',
                    'Pas Foto Berwarna Terbaru 3x4 - 2 Lembar',
                    'Usia Santri Minimal 5 Tahun & Maksimal 15 Tahun'
                  ].map((req, i) => (
                    <li key={i} className="flex items-start gap-3 text-sm text-slate-600 font-semibold leading-normal">
                      <div className="p-0.5 bg-green-100 text-[#16A34A] rounded-full mt-0.5 shrink-0">
                        <Check className="w-4 h-4" />
                      </div>
                      {req}
                    </li>
                  ))}
                </ul>
              </div>

              {/* Right Column: Schedule & Contact */}
              <div className="space-y-6">
                <h3 className="text-lg font-black text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
                  <span className="w-6 h-6 rounded-lg bg-[#7C3AED] text-white text-xs font-black flex items-center justify-center">2</span>
                  Jadwal & Kontak
                </h3>
                <div className="space-y-4 text-sm text-slate-600 font-semibold">
                  <div>
                    <span className="text-xs text-slate-400 block font-bold">Periode Pendaftaran</span>
                    <p className="text-slate-800 font-black mt-0.5">Setiap Hari Kerja (Senin - Sabtu) sepanjang tahun ajaran baru.</p>
                  </div>
                  <div>
                    <span className="text-xs text-slate-400 block font-bold">Narahubung Panitia (WhatsApp)</span>
                    <a
                      href={`https://wa.me/${settings.whatsapp}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#7C3AED] hover:text-[#5A29D6] font-black flex items-center gap-1 mt-0.5 group/wa"
                    >
                      {settings.whatsapp}
                      <ExternalLink className="w-3.5 h-3.5 transition-transform group-hover/wa:translate-x-0.5" />
                    </a>
                  </div>
                  <div>
                    <span className="text-xs text-slate-400 block font-bold">Alamat Email</span>
                    <span className="text-slate-800 font-black">tpqnurulkaromah@gmail.com</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Quick Action Info Banner */}
            <div className="mt-10 p-5 bg-[#7C3AED]/5 border border-purple-100 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left">
              <div>
                <h4 className="text-sm font-black text-slate-900">Butuh bantuan proses pendaftaran online?</h4>
                <p className="text-xs text-slate-500 font-medium mt-0.5">Hubungi admin hotline kami via WhatsApp, respons cepat dalam 24 jam.</p>
              </div>
              <a
                href={`https://wa.me/${settings.whatsapp}?text=Assalamualaikum%20Admin%20TPQ%20Nurul%20Karomah,%20saya%20ingin%20bertanya%20mengenai%20penerimaan%20santri%20baru...`}
                target="_blank"
                rel="noopener noreferrer"
                className="bg-[#16A34A] hover:bg-[#15803D] text-white px-5 py-2.5 rounded-xl text-xs font-black transition-all transform active:scale-95 whitespace-nowrap cursor-pointer shadow-md shadow-green-100"
              >
                Daftar via WhatsApp
              </a>
            </div>
          </motion.div>

        </div>
      </section>

      {/* 9. LOKASI TPQ & JAM OPERASIONAL SECTION */}
      <section id="kontak" className="py-20 bg-[#F9FAFB] border-t border-slate-100 scroll-mt-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">

            {/* Left Column: Embed Map */}
            <motion.div
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true }}
              variants={slideInLeft}
              className="lg:col-span-7 rounded-[28px] overflow-hidden shadow-soft border border-slate-200 bg-white p-2 min-h-[350px] flex flex-col"
            >
              <iframe
                src={settings.mapEmbedUrl || "https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3952.943621453267!2d110.3683403!3d-7.797068!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x0%3A0x0!2zN8KwNDcnNDkuNCJTIDExMMKwMjInMDYuMCJF!5e0!3m2!1sid!2sid!4v1625000000000!5m2!1sid!2sid"}
                className="w-full h-full min-h-[350px] border-0 rounded-[22px] flex-grow"
                allowFullScreen={true}
                loading="lazy"
                title="Google Maps Lokasi TPQ Nurul Karomah"
              />
            </motion.div>

            {/* Right Column: Address and Operasional */}
            <motion.div
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true }}
              variants={slideInRight}
              className="lg:col-span-5 flex flex-col justify-between space-y-6"
            >
              {/* Alamat & Kontak Card */}
              <div className="bg-white rounded-[24px] shadow-soft border border-slate-100 p-6 md:p-8 space-y-5 flex-grow">
                <h3 className="text-lg font-black text-slate-900 border-b border-slate-50 pb-3 flex items-center gap-2">
                  <MapPin className="w-5 h-5 text-[#7C3AED]" />
                  Lokasi & Kontak
                </h3>

                <div className="space-y-4 text-sm font-semibold text-slate-600">
                  <div className="flex gap-3">
                    <MapPin className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="text-[10px] text-slate-400 block font-bold">Alamat</span>
                      <span className="text-slate-800 font-bold block mt-0.5">{settings.address}</span>
                    </div>
                  </div>

                  <div className="flex gap-3">
                    <Phone className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="text-[10px] text-slate-400 block font-bold">WhatsApp Hotline</span>
                      <a
                        href={`https://wa.me/${settings.whatsapp.replace(/[^0-9]/g, '')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#7C3AED] hover:text-[#5A29D6] font-bold block mt-0.5"
                      >
                        {settings.whatsapp}
                      </a>
                    </div>
                  </div>

                  <div className="flex gap-3">
                    <Mail className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="text-[10px] text-slate-400 block font-bold">Email Resmi</span>
                      <span className="text-slate-800 font-bold block mt-0.5">tpqnurulkaromah@gmail.com</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Jam Operasional Card */}
              <div className="bg-white rounded-[24px] shadow-soft border border-slate-100 p-6 md:p-8 space-y-5">
                <h3 className="text-lg font-black text-slate-900 border-b border-slate-50 pb-3 flex items-center gap-2">
                  <Clock className="w-5 h-5 text-[#16A34A]" />
                  Jam Operasional Kelas
                </h3>

                <div className="grid grid-cols-2 gap-4">
                  <div className="p-3 bg-purple-50/50 border border-purple-100 rounded-2xl">
                    <span className="text-[10px] text-slate-400 block font-bold">Kelas Sore</span>
                    <span className="text-sm font-black text-[#7C3AED] block mt-1">Senin - Jumat</span>
                    <span className="text-xs text-slate-600 block mt-0.5">16:00 - 17:30 WIB</span>
                  </div>

                  <div className="p-3 bg-green-50/50 border border-green-100 rounded-2xl">
                    <span className="text-[10px] text-slate-400 block font-bold">Kelas Malam</span>
                    <span className="text-sm font-black text-[#16A34A] block mt-1">Senin - Sabtu</span>
                    <span className="text-xs text-slate-600 block mt-0.5">18:00 - 20:00 WIB</span>
                  </div>
                </div>
              </div>

            </motion.div>

          </div>
        </div>
      </section>

      {/* 10. CTA SECTION */}
      <section className="py-16 md:py-24 bg-gradient-to-tr from-[#7C3AED] via-[#6D28D9] to-[#16A34A] relative overflow-hidden text-white">

        {/* Subtle geometric pattern overlay */}
        <div className="absolute inset-0 opacity-[0.04] pointer-events-none flex items-center justify-center">
          <svg className="w-[800px] h-[800px]" fill="currentColor" viewBox="0 0 100 100">
            <polygon points="50,0 65,35 100,50 65,65 50,100 35,65 0,50 35,35" />
          </svg>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <motion.div
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true }}
            variants={fadeUp}
            className="max-w-3xl mx-auto text-center space-y-6"
          >
            <h2 className="text-4xl sm:text-5xl font-black leading-tight">
              Mari Bergabung Bersama TPQ Nurul Karomah
            </h2>
            <p className="text-white/80 text-base sm:text-lg max-w-xl mx-auto font-medium">
              Membangun generasi muda yang berilmu, bertakwa, beradab qurani, dan siap menyongsong masa depan cerah. Pendaftaran santri baru telah dibuka secara langsung maupun online.
            </p>

            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-4">
              <button
                onClick={() => scrollToSection('pendaftaran')}
                className="w-full sm:w-auto bg-[#16A34A] hover:bg-[#15803D] text-white px-8 py-4 rounded-3xl font-black text-sm transition-all transform hover:-translate-y-0.5 active:translate-y-0 cursor-pointer shadow-lg shadow-black/10 flex items-center justify-center gap-2"
              >
                Daftar Sekarang
                <ArrowRight className="w-4 h-4" />
              </button>
              <a
                href={`https://wa.me/${settings.whatsapp.replace(/[^0-9]/g, '')}`}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full sm:w-auto bg-white text-[#7C3AED] hover:bg-slate-50 px-8 py-4 rounded-3xl font-black text-sm transition-all transform hover:-translate-y-0.5 active:translate-y-0 cursor-pointer shadow-md text-center"
              >
                Tanya Administrasi
              </a>
            </div>
          </motion.div>
        </div>
      </section>

      {/* 11. FOOTER */}
      <footer className="bg-slate-900 text-slate-400 pt-16 pb-8 border-t border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-12 mb-12">

            {/* Column 1: Logo & Info */}
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <img src="/logo_tpq.png" alt="Logo TPQ" className="h-12 w-12 object-contain" />
                <span className="text-white font-black text-lg">TPQ NURUL KAROMAH</span>
              </div>
              <p className="text-slate-400 text-xs sm:text-sm leading-relaxed font-semibold">
                Lembaga pendidikan Islam non-formal berfokus membimbing anak-anak terampil membaca Al-Qur'an tartil sesuai hukum tajwid, berakhlaqul karimah sejak usia dini.
              </p>
            </div>

            {/* Column 2: Quick Links */}
            <div className="space-y-4">
              <h4 className="text-white font-black text-sm uppercase tracking-wider">Navigasi Cepat</h4>
              <ul className="space-y-2.5 text-xs sm:text-sm font-semibold">
                {[
                  { name: 'Beranda', id: 'beranda' },
                  { name: 'Tentang Kami', id: 'tentang' },
                  { name: 'Struktur Organisasi', id: 'struktur' },
                  { name: 'Program Pembelajaran', id: 'program' },
                  { name: 'Kegiatan Santri', id: 'kegiatan' },
                  { name: 'Galeri Momen', id: 'galeri' },
                  { name: 'Kontak & Lokasi', id: 'kontak' }
                ].map((item, idx) => (
                  <li key={idx}>
                    <button
                      onClick={() => scrollToSection(item.id)}
                      className="hover:text-white transition-colors cursor-pointer text-left"
                    >
                      {item.name}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            {/* Column 3: Contact Info */}
            <div className="space-y-4">
              <h4 className="text-white font-black text-sm uppercase tracking-wider">Kontak Utama</h4>
              <ul className="space-y-3 text-xs sm:text-sm font-semibold">
                <li className="flex items-center gap-2">
                  <Phone className="w-4 h-4 text-[#7C3AED] shrink-0" />
                  <a href={`https://wa.me/${settings.whatsapp.replace(/[^0-9]/g, '')}`} target="_blank" rel="noopener noreferrer" className="hover:text-white">
                    {settings.whatsapp} (WhatsApp)
                  </a>
                </li>
                <li className="flex items-center gap-2">
                  <Mail className="w-4 h-4 text-[#7C3AED] shrink-0" />
                  <span>tpqnurulkaromah@gmail.com</span>
                </li>
                <li className="flex items-center gap-2">
                  <svg className="w-4 h-4 text-pink-500 shrink-0" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.051.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z" />
                  </svg>
                  <a href="https://instagram.com" target="_blank" rel="noopener noreferrer" className="hover:text-white">
                    @tpq.nurulkaromah
                  </a>
                </li>
                <li className="flex items-center gap-2">
                  <svg className="w-4 h-4 text-blue-500 shrink-0" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M22 12c0-5.52-4.48-10-10-10S2 6.48 2 12c0 4.84 3.44 8.87 8 9.8V15H8v-3h2V9.5C10 7.57 11.57 6 13.5 6H16v3h-2c-.55 0-1 .45-1 1V12h3v3h-3v6.8c4.56-.93 8-4.96 8-9.8z" />
                  </svg>
                  <a href="https://facebook.com" target="_blank" rel="noopener noreferrer" className="hover:text-white">
                    TPQ Nurul Karomah Resmi
                  </a>
                </li>
              </ul>
            </div>

            {/* Column 4: Operational Hours */}
            <div className="space-y-4">
              <h4 className="text-white font-black text-sm uppercase tracking-wider">Jam Operasional</h4>
              <ul className="space-y-3 text-xs sm:text-sm font-semibold">
                <li>
                  <span className="text-white block font-bold">Kelas Sore:</span>
                  <span className="block mt-0.5 text-slate-400">Senin - Jumat</span>
                  <span className="block text-[#7C3AED] font-bold">16:00 - 17:30 WIB</span>
                </li>
                <li>
                  <span className="text-white block font-bold">Kelas Malam:</span>
                  <span className="block mt-0.5 text-slate-400">Senin - Sabtu</span>
                  <span className="block text-[#16A34A] font-bold">18:00 - 20:00 WIB</span>
                </li>
              </ul>
            </div>

          </div>

          {/* Bottom Footer Border */}
          <div className="border-t border-slate-800 pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-center">
            <p className="text-xs font-semibold">
              &copy; {new Date().getFullYear()} TPQ Nurul Karomah. Hak Cipta Dilindungi Undang-Undang.
            </p>
            <p className="text-[10px] text-slate-500 font-bold">
              Dikembangkan oleh kemaldev &bull; Berbasis Modern Islamic Architecture
            </p>
          </div>

        </div>
      </footer>

    </div>
  );
}
