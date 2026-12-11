import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Settings, Save, Lock, Building, FlaskConical, Trash2, RefreshCw, Play, Volume2, UploadCloud, Image as ImageIcon, ShieldAlert, UserCheck, Shield } from 'lucide-react';
import { db, storage } from '@/lib/firebase';
import { doc, getDoc, setDoc, updateDoc, onSnapshot, collection, getDocs, deleteDoc, query, where } from 'firebase/firestore';
import { ref, deleteObject } from 'firebase/storage';
import { useAlertConfirm } from '@/components/AlertConfirm';
import ImageCropperLandscape from '@/components/ImageCropperLandscape';
import { useAuthStore } from '@/store/authStore';

const getTodayDateString = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function Pengaturan() {
  const { showAlert, showConfirm } = useAlertConfirm();
  const { userData } = useAuthStore();
  const isDeveloper = userData?.username === 'kemaldev';

  const [loading, setLoading] = useState(true);
  const [savingSystem, setSavingSystem] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [scheduleOverride, setScheduleOverride] = useState(false);
  const [togglingOverride, setTogglingOverride] = useState(false);
  const [resettingPasswords, setResettingPasswords] = useState(false);

  // Class Reset States
  const [classesList, setClassesList] = useState<string[]>([]);
  const [selectedClass, setSelectedClass] = useState<string>('ALL');
  const [selectedDate, setSelectedDate] = useState<string>(getTodayDateString());
  const [resetting, setResetting] = useState(false);

  // Hero Slides & Gallery States
  const [heroSlides, setHeroSlides] = useState<any[]>([]);
  const [uploadingHero, setUploadingHero] = useState(false);
  const [tempHeroImageSrc, setTempHeroImageSrc] = useState<string | null>(null);
  const [showHeroCropper, setShowHeroCropper] = useState(false);
  const [tempHeroFileName, setTempHeroFileName] = useState<string>('');

  // Admin Management States
  const [adminsList, setAdminsList] = useState<any[]>([]);
  const [newAdminUsername, setNewAdminUsername] = useState('');
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [submittingAdmin, setSubmittingAdmin] = useState(false);

  // Pure JS SHA-1 implementation as fallback for non-secure contexts
  const sha1 = (str: string): string => {
    const buffer = new TextEncoder().encode(str);
    const words: number[] = [];
    const len = buffer.length;
    for (let i = 0; i < len; i++) {
      words[i >> 2] |= buffer[i] << (24 - (i % 4) * 8);
    }
    const bits = len * 8;
    words[bits >> 5] |= 0x80 << (24 - (bits % 32));
    words[(((bits + 64) >> 9) << 4) + 15] = bits;

    const w = new Array(80);
    let a = 1732584193;
    let b = -271733879;
    let c = -1732584194;
    let d = 271733878;
    let e = -1009589776;

    for (let i = 0; i < words.length; i += 16) {
      const olda = a;
      const oldb = b;
      const oldc = c;
      const oldd = d;
      const olde = e;

      for (let j = 0; j < 80; j++) {
        if (j < 16) w[j] = words[i + j] || 0;
        else w[j] = rol(w[j - 3] ^ w[j - 8] ^ w[j - 14] ^ w[j - 16], 1);

        const t = safeAdd(safeAdd(rol(a, 5), sha1_ft(j, b, c, d)), safeAdd(safeAdd(e, w[j]), sha1_kt(j)));
        e = d;
        d = c;
        c = rol(b, 30);
        b = a;
        a = t;
      }

      a = safeAdd(a, olda);
      b = safeAdd(b, oldb);
      c = safeAdd(c, oldc);
      d = safeAdd(d, oldd);
      e = safeAdd(e, olde);
    }

    return [a, b, c, d, e].map(h => {
      const s = (h >>> 0).toString(16);
      return s.padStart(8, '0');
    }).join('');

    function sha1_ft(t: number, b: number, c: number, d: number) {
      if (t < 20) return (b & c) | ((~b) & d);
      if (t < 40) return b ^ c ^ d;
      if (t < 60) return (b & c) | (b & d) | (c & d);
      return b ^ c ^ d;
    }

    function sha1_kt(t: number) {
      return (t < 20) ? 1518500249 : (t < 40) ? 1859775393 : (t < 60) ? -1894007588 : -899497514;
    }

    function safeAdd(x: number, y: number) {
      const lsw = (x & 0xFFFF) + (y & 0xFFFF);
      const msw = (x >> 16) + (y >> 16) + (lsw >> 16);
      return (msw << 16) | (lsw & 0xFFFF);
    }

    function rol(num: number, cnt: number) {
      return (num << cnt) | (num >>> (32 - cnt));
    }
  };

  const uploadToCloudinary = async (file: File, resourceType: 'image' | 'video' | 'auto' = 'auto'): Promise<string> => {
    const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME;
    const apiKey = import.meta.env.VITE_CLOUDINARY_API_KEY;
    const apiSecret = import.meta.env.VITE_CLOUDINARY_API_SECRET;

    if (!cloudName) {
      throw new Error('Cloudinary Cloud Name is not configured in .env');
    }

    // 1. Try signed upload first if credentials are set
    if (apiKey && apiSecret) {
      try {
        const timestamp = Math.round(new Date().getTime() / 1000);
        const stringToSign = `timestamp=${timestamp}${apiSecret}`;

        let signature = '';
        try {
          if (window.crypto && window.crypto.subtle) {
            const msgBuffer = new TextEncoder().encode(stringToSign);
            const hashBuffer = await crypto.subtle.digest('SHA-1', msgBuffer);
            const hashArray = Array.from(new Uint8Array(hashBuffer));
            signature = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
          } else {
            signature = sha1(stringToSign);
          }
        } catch (e) {
          signature = sha1(stringToSign);
        }

        const bodyData = new FormData();
        bodyData.append('file', file);
        bodyData.append('api_key', apiKey);
        bodyData.append('timestamp', timestamp.toString());
        bodyData.append('signature', signature);

        const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/upload`, {
          method: 'POST',
          body: bodyData,
        });

        if (res.ok) {
          const data = await res.json();
          return data.secure_url;
        } else {
          const errText = await res.text();
          console.warn('Signed upload failed, falling back to unsigned upload...', errText);
        }
      } catch (err) {
        console.warn('Signed upload error, falling back to unsigned upload...', err);
      }
    }

    // 2. Unsigned upload fallback using ml_default preset
    const bodyData = new FormData();
    bodyData.append('file', file);
    bodyData.append('upload_preset', 'ml_default');

    const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/upload`, {
      method: 'POST',
      body: bodyData,
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Cloudinary upload failed: ${errText}`);
    }

    const data = await res.json();
    return data.secure_url;
  };

  // Fetch slideshow (real-time)
  useEffect(() => {
    const unsubHero = onSnapshot(collection(db, 'hero_slideshow'), (snapshot) => {
      const list: any[] = [];
      snapshot.forEach(docSnap => {
        const data = docSnap.data();
        if (data.url && !data.url.includes('hero_illustration.png')) {
          list.push({ id: docSnap.id, ...data });
        }
      });
      setHeroSlides(list);
    });

    return () => {
      unsubHero();
    };
  }, []);

  // Upload Slide Hero
  const handleUploadHeroSlide = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showAlert('Kesalahan', 'Ukuran gambar tidak boleh melebihi 5MB.', 'error');
      return;
    }
    setTempHeroFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setTempHeroImageSrc(reader.result as string);
      setShowHeroCropper(true);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleHeroCropComplete = async (croppedFile: File) => {
    setShowHeroCropper(false);
    setUploadingHero(true);
    try {
      const fileId = `slide_${Date.now()}`;
      const secureUrl = await uploadToCloudinary(croppedFile, 'image');

      await setDoc(doc(db, 'hero_slideshow', fileId), {
        url: secureUrl,
        filename: tempHeroFileName || 'slide_hero.jpg',
        createdAt: new Date().toISOString()
      });
      await showAlert('Sukses', 'Slide hero berhasil ditambahkan!', 'success');
    } catch (err) {
      console.error(err);
      await showAlert('Kesalahan', 'Gagal mengunggah slide hero.', 'error');
    } finally {
      setUploadingHero(false);
      setTempHeroImageSrc(null);
    }
  };

  const handleHeroCropCancel = () => {
    setShowHeroCropper(false);
    setTempHeroImageSrc(null);
  };

  // Hapus Slide Hero
  const handleDeleteHeroSlide = async (slideId: string, url: string) => {
    const ok = await showConfirm(
      'Hapus Slide',
      'Apakah Anda yakin ingin menghapus slide ini dari slideshow hero?',
      { confirmText: 'Ya, Hapus', isDestructive: true }
    );
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'hero_slideshow', slideId));
      if (url && url.includes('firebasestorage.googleapis.com')) {
        try {
          const fileRef = ref(storage, url);
          await deleteObject(fileRef);
        } catch (err) {
          console.warn("Storage delete failed:", err);
        }
      }
      await showAlert('Sukses', 'Slide hero berhasil dihapus.', 'success');
    } catch (err) {
      console.error(err);
      await showAlert('Kesalahan', 'Gagal menghapus slide hero.', 'error');
    }
  };



  // System Settings states
  const [systemSettings, setSystemSettings] = useState({
    tpqName: 'TPQ NURUL KAROMAH',
    address: 'JL. MASJID NURUL KAROMAH NO. 12',
    principalName: 'Kepala TPQ Nurul Karomah',
    academicYear: '2025/2026',
    whatsapp: '+62 812-8080-4211',
    latitude: -7.797068,
    longitude: 110.370529,
    radius: 100,
    successSoundUrl: '',
    successSoundName: '',
    errorSoundUrl: '',
    errorSoundName: '',
    announcementText: 'Penerimaan Santri Baru TPQ Nurul Karomah Tahun Ajaran 2026/2027 Telah Dibuka',
    announcementActive: true,
    announcementLink: '#pendaftaran',
    announcementSpeed: 28,
    mapEmbedUrl: 'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3952.943621453267!2d110.3683403!3d-7.797068!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x0%3A0x0!2zN8KwNDcnNDkuNCJTIDExMMKwMjInMDYuMCJF!5e0!3m2!1sid!2sid!4v1625000000000!5m2!1sid!2sid'
  });

  // Password Update states
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: ''
  });

  // Load current settings from Firestore (real-time) and fetch classes
  useEffect(() => {
    const unsubscribe = onSnapshot(doc(db, 'settings', 'system'), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data() as any;
        setSystemSettings({
          tpqName: data.tpqName || 'TPQ NURUL KAROMAH',
          address: data.address || 'JL. MASJID NURUL KAROMAH NO. 12',
          principalName: data.principalName || 'Kepala TPQ Nurul Karomah',
          academicYear: data.academicYear || '2025/2026',
          whatsapp: data.whatsapp || '+62 812-8080-4211',
          latitude: data.latitude !== undefined ? data.latitude : -7.797068,
          longitude: data.longitude !== undefined ? data.longitude : 110.370529,
          radius: data.radius !== undefined ? data.radius : 100,
          successSoundUrl: data.successSoundUrl || '',
          successSoundName: data.successSoundName || '',
          errorSoundUrl: data.errorSoundUrl || '',
          errorSoundName: data.errorSoundName || '',
          announcementText: data.announcementText || 'Penerimaan Santri Baru TPQ Nurul Karomah Tahun Ajaran 2026/2027 Telah Dibuka',
          announcementActive: data.announcementActive !== undefined ? data.announcementActive : true,
          announcementLink: data.announcementLink || '#pendaftaran',
          announcementSpeed: data.announcementSpeed !== undefined ? data.announcementSpeed : 28,
          mapEmbedUrl: data.mapEmbedUrl || 'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3952.943621453267!2d110.3683403!3d-7.797068!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x0%3A0x0!2zN8KwNDcnNDkuNCJTIDExMMKwMjInMDYuMCJF!5e0!3m2!1sid!2sid!4v1625000000000!5m2!1sid!2sid'
        });
        setScheduleOverride(data.scheduleOverride === true);
      } else {
        // Initialize defaults if not present
        setDoc(doc(db, 'settings', 'system'), { ...systemSettings, scheduleOverride: false });
      }
      setLoading(false);
    }, (err) => {
      console.error("Error fetching settings:", err);
      setLoading(false);
    });

    const fetchClasses = async () => {
      try {
        const snap = await getDocs(collection(db, 'classes'));
        const list: string[] = [];
        snap.forEach(d => {
          list.push(d.id);
        });
        setClassesList(list.sort());
      } catch (err) {
        console.error("Error fetching classes:", err);
      }
    };
    fetchClasses();

    return () => unsubscribe();
  }, []);

  // 5. Listen to Admins list (Only for Developer)
  useEffect(() => {
    if (!isDeveloper) return;

    const qAdmins = query(collection(db, 'users'), where('role', '==', 'admin'));
    const unsub = onSnapshot(qAdmins, (snap) => {
      const list: any[] = [];
      snap.forEach((docSnap) => {
        list.push({ id: docSnap.id, ...docSnap.data() });
      });
      list.sort((a, b) => a.username.localeCompare(b.username));
      setAdminsList(list);
    });

    return () => unsub();
  }, [isDeveloper]);

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAdminUsername.trim() || !newAdminPassword.trim()) {
      await showAlert('Peringatan', 'Harap isi semua kolom.', 'warning');
      return;
    }
    if (newAdminPassword.length < 4) {
      await showAlert('Peringatan', 'Password minimal 4 karakter.', 'warning');
      return;
    }

    const rawUsername = newAdminUsername.trim();
    if (rawUsername.toLowerCase() === 'kemaldev') {
      await showAlert('Kesalahan', 'Username kemaldev sudah ada sebagai Developer Utama.', 'error');
      return;
    }

    const targetId = rawUsername.toUpperCase();

    setSubmittingAdmin(true);
    try {
      // Check if username already exists in users collection
      const docRef = doc(db, 'users', targetId);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        await showAlert('Kesalahan', 'Username ini sudah terdaftar di sistem.', 'error');
        setSubmittingAdmin(false);
        return;
      }

      await setDoc(docRef, {
        username: targetId,
        password: newAdminPassword,
        role: 'admin',
        isActive: true
      });

      // Write audit log
      const logId = `log_${Date.now()}`;
      await setDoc(doc(db, 'audit_logs', logId), {
        action: 'ADD_ADMIN',
        user: `${userData?.username || 'kemaldev'} (Admin)`,
        details: `Mendaftarkan akun administrator baru: ${targetId}`,
        timestamp: new Date().toISOString()
      });

      setNewAdminUsername('');
      setNewAdminPassword('');
      await showAlert('Sukses', `Berhasil menambahkan Administrator baru: ${targetId}`, 'success');
    } catch (err) {
      console.error("Error adding admin:", err);
      await showAlert('Kesalahan', 'Gagal menambahkan admin baru.', 'error');
    } finally {
      setSubmittingAdmin(false);
    }
  };

  const handleToggleAdminStatus = async (adminId: string, currentStatus: boolean, name: string) => {
    if (name.toLowerCase() === 'kemaldev') {
      await showAlert('Ditolak', 'Akun Developer Utama tidak boleh dinonaktifkan.', 'warning');
      return;
    }
    try {
      await updateDoc(doc(db, 'users', adminId), { isActive: !currentStatus });

      // Write audit log
      const logId = `log_${Date.now()}`;
      await setDoc(doc(db, 'audit_logs', logId), {
        action: 'TOGGLE_ADMIN_STATUS',
        user: `${userData?.username || 'kemaldev'} (Admin)`,
        details: `${!currentStatus ? 'Mengaktifkan' : 'Menonaktifkan'} akun administrator ${name}`,
        timestamp: new Date().toISOString()
      });

      await showAlert('Sukses', `Status akun ${name} berhasil diperbarui.`, 'success');
    } catch (err) {
      console.error(err);
      await showAlert('Kesalahan', 'Gagal mengubah status admin.', 'error');
    }
  };

  const handleDeleteAdmin = async (adminId: string, name: string) => {
    if (name.toLowerCase() === 'kemaldev') {
      await showAlert('Ditolak', 'Akun Developer Utama tidak boleh dihapus.', 'warning');
      return;
    }
    const proceed = await showConfirm(
      'Hapus Akun Admin',
      `Apakah Anda yakin ingin menghapus akun administrator "${name}" secara permanen?`,
      { confirmText: 'Hapus', isDestructive: true }
    );
    if (!proceed) return;
    try {
      await deleteDoc(doc(db, 'users', adminId));

      // Write audit log
      const logId = `log_${Date.now()}`;
      await setDoc(doc(db, 'audit_logs', logId), {
        action: 'DELETE_ADMIN',
        user: `${userData?.username || 'kemaldev'} (Admin)`,
        details: `Menghapus akun administrator: ${name}`,
        timestamp: new Date().toISOString()
      });

      await showAlert('Sukses', `Akun administrator ${name} berhasil dihapus.`, 'success');
    } catch (err) {
      console.error(err);
      await showAlert('Kesalahan', 'Gagal menghapus akun admin.', 'error');
    }
  };

  const handleToggleOverride = async () => {
    setTogglingOverride(true);
    try {
      const newValue = !scheduleOverride;
      await updateDoc(doc(db, 'settings', 'system'), { scheduleOverride: newValue });

      // Audit log
      const logId = `log_${Date.now()}`;
      await setDoc(doc(db, 'audit_logs', logId), {
        action: 'TOGGLE_SCHEDULE_OVERRIDE',
        user: 'Admin',
        details: `Override jadwal kelas: ${newValue ? 'DIAKTIFKAN (Mode Testing)' : 'DINONAKTIFKAN'}`,
        timestamp: new Date().toISOString()
      });
    } catch (err) {
      console.error('Error toggling override:', err);
      await showAlert('Kesalahan', 'Gagal mengubah status override jadwal.', 'error');
    } finally {
      setTogglingOverride(false);
    }
  };

  const handleSaveSystem = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSystem(true);
    try {
      await setDoc(doc(db, 'settings', 'system'), {
        tpqName: systemSettings.tpqName.toUpperCase(),
        address: systemSettings.address.toUpperCase(),
        principalName: systemSettings.principalName.trim() || 'Kepala TPQ Nurul Karomah',
        academicYear: systemSettings.academicYear.trim() || '2025/2026',
        whatsapp: systemSettings.whatsapp,
        latitude: parseFloat(systemSettings.latitude.toString()) || 0,
        longitude: parseFloat(systemSettings.longitude.toString()) || 0,
        radius: parseInt(systemSettings.radius.toString()) || 100,
        scheduleOverride: scheduleOverride,
        successSoundUrl: systemSettings.successSoundUrl || '',
        successSoundName: systemSettings.successSoundName || '',
        errorSoundUrl: systemSettings.errorSoundUrl || '',
        errorSoundName: systemSettings.errorSoundName || '',
        announcementText: systemSettings.announcementText,
        announcementActive: systemSettings.announcementActive,
        announcementLink: systemSettings.announcementLink,
        announcementSpeed: systemSettings.announcementSpeed,
        mapEmbedUrl: systemSettings.mapEmbedUrl
      });

      // Write log to audit log
      const logId = `log_${Date.now()}`;
      await setDoc(doc(db, 'audit_logs', logId), {
        action: 'UPDATE_SETTINGS',
        user: 'kemaldev (Admin)',
        details: 'Memperbarui identitas sistem, lokasi koordinat, dan kontak TPQ',
        timestamp: new Date().toISOString()
      });

      await showAlert('Sukses', 'Pengaturan sistem berhasil disimpan!', 'success');
    } catch (error) {
      console.error("Error saving system settings:", error);
      await showAlert('Kesalahan', 'Gagal menyimpan pengaturan sistem.', 'error');
    } finally {
      setSavingSystem(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userData) return;
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      await showAlert('Kesalahan', 'Konfirmasi password baru tidak cocok.', 'error');
      return;
    }
    if (passwordForm.newPassword.length < 4) {
      await showAlert('Kesalahan', 'Password minimal 4 karakter.', 'error');
      return;
    }

    setSavingPassword(true);
    try {
      // 1. Verify current admin password from users collection
      const adminDocRef = doc(db, 'users', userData.uid);
      const adminSnap = await getDoc(adminDocRef);

      if (adminSnap.exists()) {
        const currentDbPassword = adminSnap.data().password;
        if (passwordForm.currentPassword !== currentDbPassword) {
          await showAlert('Kesalahan', 'Password saat ini yang Anda masukkan salah.', 'error');
          setSavingPassword(false);
          return;
        }

        // 2. Save new password
        await updateDoc(adminDocRef, {
          password: passwordForm.newPassword
        });

        // Write log to audit log
        const logId = `log_${Date.now()}`;
        await setDoc(doc(db, 'audit_logs', logId), {
          action: 'RESET_PASSWORD',
          user: `${userData.username} (Admin)`,
          details: `Memperbarui kata sandi keamanan akun admin: ${userData.username}`,
          timestamp: new Date().toISOString()
        });

        setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
        await showAlert('Sukses', 'Password Anda berhasil diperbarui!', 'success');
      } else {
        await showAlert('Kesalahan', 'Dokumen akun administrator tidak ditemukan.', 'error');
      }
    } catch (error) {
      console.error("Error updating admin password:", error);
      await showAlert('Kesalahan', 'Gagal memperbarui password.', 'error');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleResetClass = async () => {
    const isAll = selectedClass === 'ALL';
    const dateStr = selectedDate;

    if (!dateStr) {
      await showAlert('Peringatan', 'Pilih tanggal terlebih dahulu.', 'warning');
      return;
    }

    const confirmMsg = isAll
      ? `Semua sesi kelas dan rekaman kehadiran (termasuk guru & santri) pada tanggal ${dateStr} akan dihapus secara permanen dari basis data. Tindakan ini tidak dapat dibatalkan.`
      : `Sesi kelas ${selectedClass} dan rekaman kehadiran (termasuk guru & santri) pada tanggal ${dateStr} akan dihapus secara permanen dari basis data. Tindakan ini tidak dapat dibatalkan.`;

    const ok = await showConfirm(
      'Reset Sesi & Absensi Harian',
      confirmMsg,
      { confirmText: 'Ya, Reset Data', isDestructive: true }
    );
    if (!ok) return;

    setResetting(true);
    try {
      // 1. Get attendance records to delete
      let attQuery;
      if (isAll) {
        attQuery = query(collection(db, 'attendance'), where('date', '==', dateStr));
      } else {
        attQuery = query(collection(db, 'attendance'), where('classId', '==', selectedClass), where('date', '==', dateStr));
      }
      const attSnap = await getDocs(attQuery);

      // 2. Get class sessions to delete
      let sessionQuery;
      if (isAll) {
        sessionQuery = query(collection(db, 'class_sessions'), where('date', '==', dateStr));
      } else {
        sessionQuery = query(collection(db, 'class_sessions'), where('classId', '==', selectedClass), where('date', '==', dateStr));
      }
      const sessionSnap = await getDocs(sessionQuery);

      // 3. Get teacher attendance records to delete
      let teacherAttQuery;
      if (isAll) {
        teacherAttQuery = query(collection(db, 'teacher_attendance'), where('date', '==', dateStr));
      } else {
        teacherAttQuery = query(collection(db, 'teacher_attendance'), where('date', '==', dateStr));
      }
      const teacherAttSnap = await getDocs(teacherAttQuery);

      // Perform deletions
      const deletePromises: Promise<void>[] = [];

      attSnap.forEach(d => {
        deletePromises.push(deleteDoc(doc(db, 'attendance', d.id)));
      });

      sessionSnap.forEach(d => {
        deletePromises.push(deleteDoc(doc(db, 'class_sessions', d.id)));
      });

      if (isAll) {
        teacherAttSnap.forEach(d => {
          deletePromises.push(deleteDoc(doc(db, 'teacher_attendance', d.id)));
        });
      } else {
        // Find teachers assigned to this class
        const teachersQuery = query(collection(db, 'teachers'), where('className', '==', selectedClass));
        const teachersSnap = await getDocs(teachersQuery);
        const teacherIds: string[] = [];
        teachersSnap.forEach(t => {
          teacherIds.push(t.id);
        });

        teacherAttSnap.forEach(d => {
          const data = d.data();
          if (teacherIds.includes(data.teacherId)) {
            deletePromises.push(deleteDoc(doc(db, 'teacher_attendance', d.id)));
          }
        });
      }

      await Promise.all(deletePromises);

      // 4. Audit Log
      const logId = `log_${Date.now()}`;
      await setDoc(doc(db, 'audit_logs', logId), {
        action: 'RESET_DAILY_CLASS',
        user: 'kemaldev (Admin)',
        details: `Mereset data sesi & absensi harian (${dateStr}) untuk: ${isAll ? 'SEMUA KELAS' : selectedClass}`,
        timestamp: new Date().toISOString()
      });

      await showAlert('Sukses', `Berhasil mereset data sesi & absensi harian untuk ${isAll ? 'Semua Kelas' : selectedClass} pada tanggal ${dateStr}.`, 'success');
    } catch (err) {
      console.error('Error resetting class data:', err);
      await showAlert('Kesalahan', 'Gagal mereset data harian kelas.', 'error');
    } finally {
      setResetting(false);
    }
  };

  const handleResetParentPasswords = async () => {
    const confirmed = await showConfirm(
      'Reset Sandi Wali Santri',
      'Apakah Anda yakin ingin mengatur ulang kata sandi SEMUA Wali Santri yang terdaftar ke kata sandi default "tpqnk2026"?\n\nTindakan ini akan mempengaruhi semua wali santri.',
      { confirmText: 'Ya, Reset Semua', isDestructive: true }
    );
    if (!confirmed) return;

    setResettingPasswords(true);
    try {
      const usersRef = collection(db, 'users');
      const q = query(usersRef, where('role', '==', 'parent'));
      const snapshot = await getDocs(q);

      if (snapshot.empty) {
        await showAlert('Info', 'Tidak ada akun Wali Santri yang ditemukan.', 'info');
        setResettingPasswords(false);
        return;
      }

      const promises = snapshot.docs.map(docSnap => {
        return updateDoc(docSnap.ref, {
          password: 'tpqnk2026'
        });
      });

      await Promise.all(promises);

      // Write audit log
      const logId = `log_${Date.now()}`;
      await setDoc(doc(db, 'audit_logs', logId), {
        action: 'RESET_PARENT_PASSWORDS',
        user: 'Admin',
        details: `Mengatur ulang kata sandi default "tpqnk2026" untuk ${snapshot.size} akun Wali Santri.`,
        timestamp: new Date().toISOString()
      });

      await showAlert('Sukses', `Berhasil mengatur ulang sandi untuk ${snapshot.size} akun Wali Santri menjadi "tpqnk2026".`, 'success');
    } catch (err) {
      console.error('Error resetting parent passwords:', err);
      await showAlert('Kesalahan', 'Gagal mengatur ulang kata sandi Wali Santri.', 'error');
    } finally {
      setResettingPasswords(false);
    }
  };

  const [uploadingSuccess, setUploadingSuccess] = useState(false);
  const [uploadingError, setUploadingError] = useState(false);

  const handleUploadSound = async (e: React.ChangeEvent<HTMLInputElement>, type: 'success' | 'error') => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      await showAlert('Kesalahan', 'Ukuran file tidak boleh melebihi 2MB.', 'error');
      return;
    }

    const validTypes = ['audio/wav', 'audio/mpeg', 'audio/mp3', 'audio/ogg', 'audio/x-wav'];
    if (!validTypes.includes(file.type) && !file.name.endsWith('.wav') && !file.name.endsWith('.mp3')) {
      await showAlert('Kesalahan', 'Format file tidak didukung. Harap unggah file MP3 atau WAV.', 'error');
      return;
    }

    if (type === 'success') setUploadingSuccess(true);
    else setUploadingError(true);

    try {
      const secureUrl = await uploadToCloudinary(file, 'auto');

      const updateData = {
        [`${type}SoundUrl`]: secureUrl,
        [`${type}SoundName`]: file.name
      };

      await updateDoc(doc(db, 'settings', 'system'), updateData);

      setSystemSettings(prev => ({
        ...prev,
        ...updateData
      }));

      const logId = `log_${Date.now()}`;
      await setDoc(doc(db, 'audit_logs', logId), {
        action: 'UPLOAD_SOUND',
        user: 'Admin',
        details: `Mengunggah suara kustom ${type === 'success' ? 'sukses' : 'error'}: ${file.name}`,
        timestamp: new Date().toISOString()
      });

      await showAlert('Sukses', `Berhasil mengunggah suara kustom ${type === 'success' ? 'sukses' : 'error'}.`, 'success');
    } catch (err) {
      console.error(err);
      await showAlert('Kesalahan', 'Gagal mengunggah file suara.', 'error');
    } finally {
      if (type === 'success') setUploadingSuccess(false);
      else setUploadingError(false);
      e.target.value = '';
    }
  };

  const handleResetSound = async (type: 'success' | 'error') => {
    const confirm = await showConfirm(
      'Kembalikan ke Default',
      `Apakah Anda yakin ingin menghapus suara kustom ${type === 'success' ? 'sukses' : 'error'} dan kembali ke suara default bawaan sistem?`,
      { confirmText: 'Ya, Hapus', isDestructive: true }
    );
    if (!confirm) return;

    try {
      const currentUrl = type === 'success' ? systemSettings.successSoundUrl : systemSettings.errorSoundUrl;

      await updateDoc(doc(db, 'settings', 'system'), {
        [`${type}SoundUrl`]: '',
        [`${type}SoundName`]: ''
      });

      setSystemSettings(prev => ({
        ...prev,
        [`${type}SoundUrl`]: '',
        [`${type}SoundName`]: ''
      }));

      if (currentUrl && currentUrl.includes('firebasestorage.googleapis.com')) {
        try {
          const fileRef = ref(storage, currentUrl);
          await deleteObject(fileRef);
        } catch (storageErr) {
          console.warn("Storage deletion error:", storageErr);
        }
      }

      const logId = `log_${Date.now()}`;
      await setDoc(doc(db, 'audit_logs', logId), {
        action: 'RESET_SOUND',
        user: 'Admin',
        details: `Mengembalikan suara ${type === 'success' ? 'sukses' : 'error'} ke default`,
        timestamp: new Date().toISOString()
      });

      await showAlert('Sukses', `Suara ${type === 'success' ? 'sukses' : 'error'} berhasil dikembalikan ke default.`, 'success');
    } catch (err) {
      console.error(err);
      await showAlert('Kesalahan', 'Gagal mereset suara ke default.', 'error');
    }
  };

  const playPreview = (type: 'success' | 'error') => {
    try {
      const url = type === 'success'
        ? (systemSettings.successSoundUrl || '/sounds/success.wav')
        : (systemSettings.errorSoundUrl || '/sounds/error.wav');
      const audioPath = url.startsWith('http') ? url : `${url}?cb=${new Date().getTime()}`;
      const audio = new Audio(audioPath);
      audio.volume = 0.6;
      audio.play().catch(err => {
        console.warn('Audio preview play failed:', err);
      });
    } catch (err) {
      console.error("Play preview error:", err);
    }
  };

  if (loading) {
    return <div className="p-8 text-center text-muted-foreground">Memuat pengaturan...</div>;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-3xl font-extrabold tracking-tight text-[#2E0B85] flex items-center gap-2">
          <Settings className="w-8 h-8 text-[#5A29D6]" />
          Pengaturan
        </h2>
        <p className="text-muted-foreground mt-1 font-medium">Konfigurasi data identitas TPQ dan keamanan akun Administrator.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

        {/* System Settings Form Card */}
        <Card className="shadow-soft bg-white rounded-3xl p-6 border-0">
          <CardHeader className="px-0 pt-0 pb-4 border-b border-gray-100 flex flex-row items-center gap-3 space-y-0">
            <div className="p-2 bg-purple-50 text-[#5A29D6] rounded-xl shrink-0">
              <Building className="w-5 h-5" />
            </div>
            <div>
              <CardTitle className="text-lg font-bold text-[#2E0B85]">Identitas TPQ</CardTitle>
              <CardDescription>Sesuaikan profil institusi TPQ Anda yang akan dicetak di ID Card.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="px-0 pt-6 pb-0">
            <form onSubmit={handleSaveSystem} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="tpqName">Nama TPQ</Label>
                <Input
                  id="tpqName"
                  value={systemSettings.tpqName}
                  onChange={(e) => setSystemSettings({ ...systemSettings, tpqName: e.target.value })}
                  required
                  className="rounded-xl border-gray-200"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="address">Alamat Lembaga</Label>
                <Input
                  id="address"
                  value={systemSettings.address}
                  onChange={(e) => setSystemSettings({ ...systemSettings, address: e.target.value })}
                  required
                  className="rounded-xl border-gray-200"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="principalName">Nama Ketua / Kepala TPQ</Label>
                  <Input
                    id="principalName"
                    value={systemSettings.principalName}
                    onChange={(e) => setSystemSettings({ ...systemSettings, principalName: e.target.value })}
                    placeholder="Nama lengkap Ketua TPQ"
                    required
                    className="rounded-xl border-gray-200"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="academicYear">Tahun Ajaran Aktif</Label>
                  <Input
                    id="academicYear"
                    value={systemSettings.academicYear}
                    onChange={(e) => setSystemSettings({ ...systemSettings, academicYear: e.target.value })}
                    placeholder="Contoh: 2025/2026"
                    required
                    className="rounded-xl border-gray-200"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="whatsapp">WhatsApp Hotline</Label>
                <Input
                  id="whatsapp"
                  value={systemSettings.whatsapp}
                  onChange={(e) => setSystemSettings({ ...systemSettings, whatsapp: e.target.value })}
                  required
                  className="rounded-xl border-gray-200"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="latitude">Latitude TPQ</Label>
                  <Input
                    id="latitude"
                    type="number"
                    step="any"
                    value={systemSettings.latitude}
                    onChange={(e) => setSystemSettings({ ...systemSettings, latitude: parseFloat(e.target.value) || 0 })}
                    required
                    className="rounded-xl border-gray-200"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="longitude">Longitude TPQ</Label>
                  <Input
                    id="longitude"
                    type="number"
                    step="any"
                    value={systemSettings.longitude}
                    onChange={(e) => setSystemSettings({ ...systemSettings, longitude: parseFloat(e.target.value) || 0 })}
                    required
                    className="rounded-xl border-gray-200"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="radius">Radius Toleransi Presensi (Meter)</Label>
                <Input
                  id="radius"
                  type="number"
                  value={systemSettings.radius}
                  onChange={(e) => setSystemSettings({ ...systemSettings, radius: parseInt(e.target.value) || 0 })}
                  required
                  className="rounded-xl border-gray-200"
                />
              </div>
              <div className="border-t border-gray-100 pt-4 mt-4 space-y-4">
                <h3 className="text-sm font-bold text-[#2E0B85]">Pengaturan Pengumuman (Landing Page)</h3>

                <div className="flex items-center space-x-2 pt-1">
                  <input
                    type="checkbox"
                    id="announcementActive"
                    checked={systemSettings.announcementActive}
                    onChange={(e) => setSystemSettings({ ...systemSettings, announcementActive: e.target.checked })}
                    className="w-4 h-4 text-[#5A29D6] border-gray-300 rounded focus:ring-[#5A29D6] cursor-pointer"
                  />
                  <Label htmlFor="announcementActive" className="text-sm font-bold text-slate-700 cursor-pointer">
                    Tampilkan Pengumuman di Landing Page
                  </Label>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="announcementText">Teks Running Text Pengumuman</Label>
                  <textarea
                    id="announcementText"
                    value={systemSettings.announcementText}
                    onChange={(e) => setSystemSettings({ ...systemSettings, announcementText: e.target.value })}
                    placeholder="Masukkan teks pengumuman. Gunakan baris baru (Enter) untuk memberi jeda antar segmen."
                    rows={4}
                    className="flex w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5A29D6]/30 resize-none disabled:opacity-50"
                    disabled={!systemSettings.announcementActive}
                  />
                  <p className="text-xs text-slate-400">💡 Pisahkan setiap pengumuman dengan baris baru (Enter) — akan tampil sebagai segmen berbeda di running text.</p>
                </div>

                {/* Speed Slider */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="announcementSpeed">Kecepatan Running Text</Label>
                    <span className="text-xs font-black text-[#5A29D6] bg-purple-50 border border-purple-100 px-2.5 py-0.5 rounded-full">
                      {systemSettings.announcementSpeed <= 12 ? 'Cepat' : systemSettings.announcementSpeed <= 22 ? 'Sedang' : 'Lambat'}
                      &nbsp;&mdash;&nbsp;{systemSettings.announcementSpeed}s
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-[10px] text-slate-400 font-semibold whitespace-nowrap">Cepat</span>
                    <input
                      id="announcementSpeed"
                      type="range"
                      min={8}
                      max={60}
                      step={2}
                      value={systemSettings.announcementSpeed}
                      onChange={(e) => setSystemSettings({ ...systemSettings, announcementSpeed: parseInt(e.target.value) })}
                      disabled={!systemSettings.announcementActive}
                      className="w-full h-2 rounded-full appearance-none cursor-pointer accent-[#5A29D6] disabled:opacity-40"
                    />
                    <span className="text-[10px] text-slate-400 font-semibold whitespace-nowrap">Lambat</span>
                  </div>
                  <p className="text-xs text-slate-400">Geser ke kiri untuk mempercepat, ke kanan untuk memperlambat running text.</p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="mapEmbedUrl">Tautan Embed Google Maps (Iframe Src)</Label>
                  <textarea
                    id="mapEmbedUrl"
                    value={systemSettings.mapEmbedUrl}
                    onChange={(e) => setSystemSettings({ ...systemSettings, mapEmbedUrl: e.target.value })}
                    rows={3}
                    placeholder="Contoh: https://www.google.com/maps/embed?pb=..."
                    className="flex w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5A29D6]/30 resize-none"
                  />
                  <p className="text-xs text-muted-foreground">Salin URL src dari iframe Google Maps embed. Contoh: <code className="bg-slate-100 px-1 rounded text-[10px]">https://www.google.com/maps/embed?pb=...</code></p>
                </div>
              </div>
              <div className="pt-2 flex justify-end">
                <Button
                  type="submit"
                  disabled={savingSystem}
                  className="shadow-md bg-[#5A29D6] hover:bg-[#4C1D95] text-white rounded-xl py-2.5 px-6 font-bold cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-4 h-4 mr-2" />
                  {savingSystem ? 'Menyimpan...' : 'Simpan Pengaturan'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Change Admin Password Card */}
        <Card className="shadow-soft bg-white rounded-3xl p-6 border-0">
          <CardHeader className="px-0 pt-0 pb-4 border-b border-gray-100 flex flex-row items-center gap-3 space-y-0">
            <div className="p-2 bg-orange-50 text-orange-600 rounded-xl shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <CardTitle className="text-lg font-bold text-[#2E0B85]">Keamanan Akun Anda</CardTitle>
              <CardDescription>Ubah kata sandi untuk masuk ke Akun Administrator (`{userData?.username || 'kemaldev'}`).</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="px-0 pt-6 pb-0">
            <form onSubmit={handleUpdatePassword} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="currentPassword">Password Saat Ini</Label>
                <Input
                  id="currentPassword"
                  type="password"
                  value={passwordForm.currentPassword}
                  onChange={(e) => setPasswordForm({ ...passwordForm, currentPassword: e.target.value })}
                  required
                  placeholder="Masukkan password saat ini"
                  className="rounded-xl border-gray-200"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="newPassword">Password Baru</Label>
                <Input
                  id="newPassword"
                  type="password"
                  value={passwordForm.newPassword}
                  onChange={(e) => setPasswordForm({ ...passwordForm, newPassword: e.target.value })}
                  required
                  placeholder="Masukkan password baru (min 4 karakter)"
                  className="rounded-xl border-gray-200"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirmPassword">Konfirmasi Password Baru</Label>
                <Input
                  id="confirmPassword"
                  type="password"
                  value={passwordForm.confirmPassword}
                  onChange={(e) => setPasswordForm({ ...passwordForm, confirmPassword: e.target.value })}
                  required
                  placeholder="Ulangi password baru"
                  className="rounded-xl border-gray-200"
                />
              </div>
              <div className="pt-2 flex justify-end">
                <Button
                  type="submit"
                  disabled={savingPassword}
                  className="shadow-md bg-orange-600 hover:bg-orange-700 text-white rounded-xl py-2.5 px-6 font-bold cursor-pointer disabled:opacity-50"
                >
                  <Lock className="w-4 h-4 mr-2" />
                  {savingPassword ? 'Memperbarui...' : 'Perbarui Password'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

      </div>

      {isDeveloper && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6">
          {/* Schedule Override Card */}
          <Card className="shadow-soft bg-white rounded-3xl p-6 border-0 border-l-4 border-l-amber-400 flex flex-col justify-between">
            <div>
              <CardHeader className="px-0 pt-0 pb-4 border-b border-gray-100 flex flex-row items-center gap-3 space-y-0">
                <div className="p-2 bg-amber-50 text-amber-600 rounded-xl shrink-0">
                  <FlaskConical className="w-5 h-5" />
                </div>
                <div>
                  <CardTitle className="text-lg font-bold text-[#2E0B85] flex items-center gap-2">
                    Override Jadwal Kelas
                    <span className="text-[10px] font-black uppercase tracking-wider bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full">Testing</span>
                  </CardTitle>
                  <CardDescription className="mt-0.5">
                    Saat aktif, guru dapat membuka kelas kapan saja tanpa batasan jam jadwal.
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="px-0 pt-6 pb-0">
                <div className="space-y-4">
                  <div>
                    <p className="text-sm font-bold text-slate-700">Status Override Sekarang</p>
                    {scheduleOverride ? (
                      <span className="inline-flex items-center gap-1.5 mt-1 text-amber-700 font-black text-sm bg-amber-50 border border-amber-200 px-3 py-1 rounded-full">
                        <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                        AKTIF — Guru bisa buka kelas kapan saja
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 mt-1 text-slate-500 font-bold text-sm bg-slate-50 border border-slate-200 px-3 py-1 rounded-full">
                        <span className="w-2 h-2 rounded-full bg-slate-400" />
                        NONAKTIF — Jadwal normal berlaku
                      </span>
                    )}
                    <p className="text-xs text-muted-foreground mt-2">
                      ⚠️ Pastikan fitur ini dinonaktifkan kembali setelah selesai testing agar guru tidak bisa absen di luar jam pelajaran.
                    </p>
                  </div>
                </div>
              </CardContent>
            </div>
            <div className="pt-6 flex justify-end">
              <button
                id="btn-toggle-schedule-override"
                onClick={handleToggleOverride}
                disabled={togglingOverride}
                className={`relative inline-flex items-center gap-2 px-6 py-2.5 rounded-xl font-bold text-xs transition-all active:scale-[0.97] cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed shadow-md w-full sm:w-auto justify-center ${scheduleOverride
                    ? 'bg-amber-500 hover:bg-amber-600 text-white shadow-amber-200'
                    : 'bg-slate-800 hover:bg-slate-900 text-white shadow-slate-200'
                  }`}
              >
                <FlaskConical className="w-4 h-4" />
                {togglingOverride
                  ? 'Menyimpan...'
                  : scheduleOverride
                    ? 'Nonaktifkan Override'
                    : 'Aktifkan Override'}
              </button>
            </div>
          </Card>

          {/* Daily Reset Card */}
          <Card className="shadow-soft bg-white rounded-3xl p-6 border-0 border-l-4 border-l-red-500 flex flex-col justify-between">
            <div>
              <CardHeader className="px-0 pt-0 pb-4 border-b border-gray-100 flex flex-row items-center gap-3 space-y-0">
                <div className="p-2 bg-red-50 text-red-600 rounded-xl shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <CardTitle className="text-lg font-bold text-[#2E0B85] flex items-center gap-2">
                    Reset Kelas Harian
                    <span className="text-[10px] font-black uppercase tracking-wider bg-red-100 text-red-700 px-2 py-0.5 rounded-full">Testing</span>
                  </CardTitle>
                  <CardDescription className="mt-0.5">
                    Hapus sesi kelas dan semua absensi pada tanggal tertentu untuk uji coba ulang.
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="px-0 pt-6 pb-0 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <Label htmlFor="resetClassSelect" className="text-xs font-bold text-slate-700">Pilih Kelas</Label>
                    <select
                      id="resetClassSelect"
                      value={selectedClass}
                      onChange={(e) => setSelectedClass(e.target.value)}
                      className="w-full h-10 px-3 py-1 bg-white border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#5A29D6] cursor-pointer"
                    >
                      <option value="ALL">Semua Kelas</option>
                      {classesList.map(c => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="resetDateInput" className="text-xs font-bold text-slate-700">Pilih Tanggal</Label>
                    <Input
                      id="resetDateInput"
                      type="date"
                      value={selectedDate}
                      onChange={(e) => setSelectedDate(e.target.value)}
                      className="rounded-xl border-gray-200 h-10"
                    />
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  ⚠️ Tindakan ini akan menghapus secara permanen semua catatan absensi guru/santri serta status kelas pada tanggal tersebut.
                </p>
              </CardContent>
            </div>
            <div className="pt-6 flex justify-end">
              <button
                onClick={handleResetClass}
                disabled={resetting}
                className="relative inline-flex items-center gap-2 px-6 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl font-bold text-xs transition-all active:scale-[0.97] cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed shadow-md shadow-red-200 w-full sm:w-auto justify-center"
              >
                <RefreshCw className={`w-4 h-4 ${resetting ? 'animate-spin' : ''}`} />
                {resetting ? 'Mereset...' : 'Reset Sesi & Absensi'}
              </button>
            </div>
          </Card>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6">
        {isDeveloper && (
          <Card className="shadow-soft bg-white rounded-3xl p-6 border-0 border-l-4 border-l-purple-500 flex flex-col justify-between">
            <div>
              <CardHeader className="px-0 pt-0 pb-4 border-b border-gray-100 flex flex-row items-center gap-3 space-y-0">
                <div className="p-2 bg-purple-50 text-purple-600 rounded-xl shrink-0">
                  <RefreshCw className="w-5 h-5" />
                </div>
                <div>
                  <CardTitle className="text-lg font-bold text-[#2E0B85] flex items-center gap-2">
                    Reset Massal Sandi Orang Tua
                    <span className="text-[10px] font-black uppercase tracking-wider bg-purple-100 text-purple-700 px-2 py-0.5 rounded-full">Utilitas</span>
                  </CardTitle>
                  <CardDescription className="mt-0.5">
                    Setel ulang kata sandi semua akun Wali Santri yang sudah terdaftar menjadi "tpqnk2026".
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="px-0 pt-6 pb-0">
                <p className="text-xs text-muted-foreground">
                  Fitur ini membantu menyinkronkan sandi default seluruh Wali Santri yang sudah ada agar menggunakan password default baru "tpqnk2026". Orang tua dapat menggantinya kembali di halaman profil masing-masing.
                </p>
              </CardContent>
            </div>
            <div className="pt-6 flex justify-end">
              <button
                onClick={handleResetParentPasswords}
                disabled={resettingPasswords}
                className="relative inline-flex items-center gap-2 px-6 py-2.5 bg-[#5A29D6] hover:bg-[#4C1D95] text-white rounded-xl font-bold text-xs transition-all active:scale-[0.97] cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed shadow-md shadow-purple-200 w-full sm:w-auto justify-center"
              >
                <RefreshCw className={`w-4 h-4 ${resettingPasswords ? 'animate-spin' : ''}`} />
                {resettingPasswords ? 'Memproses...' : 'Reset Sandi Orang Tua'}
              </button>
            </div>
          </Card>
        )}

        {/* Efek Suara Scan QR Card */}
        <Card className="shadow-soft bg-white rounded-3xl p-6 border-0 border-l-4 border-l-indigo-500 flex flex-col justify-between">
          <div>
            <CardHeader className="px-0 pt-0 pb-4 border-b border-gray-100 flex flex-row items-center gap-3 space-y-0">
              <div className="p-2 bg-indigo-50 text-indigo-600 rounded-xl shrink-0">
                <Volume2 className="w-5 h-5" />
              </div>
              <div>
                <CardTitle className="text-lg font-bold text-[#2E0B85] flex items-center gap-2">
                  Efek Suara Scan QR
                  <span className="text-[10px] font-black uppercase tracking-wider bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded-full">Audio</span>
                </CardTitle>
                <CardDescription className="mt-0.5">
                  Kustomisasi suara sukses dan error saat melakukan pemindaian QR Code absensi.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="px-0 pt-6 pb-0 space-y-6">
              {/* Success Sound Section */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-slate-700">Suara Sukses Scan</span>
                  <button
                    type="button"
                    onClick={() => playPreview('success')}
                    className="inline-flex items-center gap-1 text-xs text-indigo-600 hover:text-indigo-800 font-bold bg-indigo-50 hover:bg-indigo-100 px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
                  >
                    <Play className="w-3 h-3 fill-indigo-600" />
                    Preview
                  </button>
                </div>
                {systemSettings.successSoundUrl ? (
                  <div className="flex items-center justify-between p-3 bg-slate-50 border border-slate-200 rounded-2xl">
                    <div className="flex items-center gap-2 overflow-hidden mr-2">
                      <Volume2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      <span className="text-xs font-medium text-slate-600 truncate" title={systemSettings.successSoundName}>
                        {systemSettings.successSoundName || 'Suara Kustom Sukses'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleResetSound('success')}
                      className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                      title="Kembalikan ke Default"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div>
                    <label className="relative flex flex-col items-center justify-center border-2 border-dashed border-slate-200 hover:border-indigo-400 rounded-2xl p-4 transition-colors cursor-pointer group bg-slate-50/50">
                      <div className="flex flex-col items-center justify-center space-y-1.5 text-center">
                        <UploadCloud className="w-5 h-5 text-slate-400 group-hover:text-indigo-500 transition-colors" />
                        <p className="text-xs font-bold text-slate-600 group-hover:text-indigo-600 transition-colors">
                          {uploadingSuccess ? 'Mengunggah...' : 'Unggah Suara Sukses (WAV/MP3)'}
                        </p>
                        <p className="text-[10px] text-slate-400">Maks. 2MB</p>
                      </div>
                      <input
                        type="file"
                        accept="audio/wav,audio/mpeg,audio/mp3"
                        disabled={uploadingSuccess}
                        onChange={(e) => handleUploadSound(e, 'success')}
                        className="hidden"
                      />
                    </label>
                  </div>
                )}
              </div>

              {/* Error Sound Section */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-slate-700">Suara Error / Gagal Scan</span>
                  <button
                    type="button"
                    onClick={() => playPreview('error')}
                    className="inline-flex items-center gap-1 text-xs text-indigo-600 hover:text-indigo-800 font-bold bg-indigo-50 hover:bg-indigo-100 px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
                  >
                    <Play className="w-3 h-3 fill-indigo-600" />
                    Preview
                  </button>
                </div>
                {systemSettings.errorSoundUrl ? (
                  <div className="flex items-center justify-between p-3 bg-slate-50 border border-slate-200 rounded-2xl">
                    <div className="flex items-center gap-2 overflow-hidden mr-2">
                      <Volume2 className="w-4 h-4 text-rose-500 shrink-0" />
                      <span className="text-xs font-medium text-slate-600 truncate" title={systemSettings.errorSoundName}>
                        {systemSettings.errorSoundName || 'Suara Kustom Error'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleResetSound('error')}
                      className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                      title="Kembalikan ke Default"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div>
                    <label className="relative flex flex-col items-center justify-center border-2 border-dashed border-slate-200 hover:border-indigo-400 rounded-2xl p-4 transition-colors cursor-pointer group bg-slate-50/50">
                      <div className="flex flex-col items-center justify-center space-y-1.5 text-center">
                        <UploadCloud className="w-5 h-5 text-slate-400 group-hover:text-indigo-500 transition-colors" />
                        <p className="text-xs font-bold text-slate-600 group-hover:text-indigo-600 transition-colors">
                          {uploadingError ? 'Mengunggah...' : 'Unggah Suara Gagal (WAV/MP3)'}
                        </p>
                        <p className="text-[10px] text-slate-400">Maks. 2MB</p>
                      </div>
                      <input
                        type="file"
                        accept="audio/wav,audio/mpeg,audio/mp3"
                        disabled={uploadingError}
                        onChange={(e) => handleUploadSound(e, 'error')}
                        className="hidden"
                      />
                    </label>
                  </div>
                )}
              </div>
            </CardContent>
          </div>
          <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400 mt-4">
            <span>⚙️ Pengaturan suara aktif tersinkronisasi otomatis</span>
          </div>
        </Card>
      </div>

      {/* Kelola Hero Slideshow */}
      <div className="mt-6">
        <Card className="shadow-soft bg-white rounded-3xl p-6 border-0">
          <CardHeader className="px-0 pt-0 pb-4 border-b border-gray-100 flex flex-row items-center gap-3 space-y-0">
            <div className="p-2 bg-purple-50 text-[#5A29D6] rounded-xl shrink-0">
              <ImageIcon className="w-5 h-5" />
            </div>
            <div>
              <CardTitle className="text-lg font-bold text-[#2E0B85]">Hero Slideshow</CardTitle>
              <CardDescription>Unggah gambar kustom untuk tampilan tayangan slide di Landing Page.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="px-0 pt-6 pb-0 space-y-4">
            {/* Upload form */}
            <div>
              <Label className="text-xs font-bold text-slate-700 block mb-2">Unggah Slide Baru (Maks. 5MB)</Label>
              <label className="relative flex flex-col items-center justify-center border-2 border-dashed border-slate-200 hover:border-[#5A29D6] rounded-2xl p-6 transition-colors cursor-pointer group bg-slate-50/50">
                <div className="flex flex-col items-center justify-center space-y-1.5 text-center">
                  <UploadCloud className="w-6 h-6 text-slate-400 group-hover:text-[#5A29D6] transition-colors" />
                  <p className="text-xs font-bold text-slate-600 group-hover:text-[#5A29D6] transition-colors">
                    {uploadingHero ? 'Mengunggah...' : 'Pilih File Gambar'}
                  </p>
                  <p className="text-[10px] text-slate-400">PNG, JPG, JPEG (Rekomendasi rasio landscape)</p>
                </div>
                <input
                  type="file"
                  accept="image/*"
                  disabled={uploadingHero}
                  onChange={handleUploadHeroSlide}
                  className="hidden"
                />
              </label>
            </div>

            {/* List slides */}
            <div className="space-y-2.5">
              <Label className="text-xs font-bold text-slate-700 block">Daftar Slide Aktif ({heroSlides.length})</Label>
              {heroSlides.length === 0 ? (
                <p className="text-xs text-slate-400 italic bg-slate-50 border border-dashed rounded-xl p-3 text-center">
                  Belum ada slide kustom. Menggunakan slide gambar bawaan.
                </p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 max-h-[300px] overflow-y-auto pr-1">
                  {heroSlides.map((slide) => (
                    <div key={slide.id} className="relative group border border-slate-100 rounded-xl overflow-hidden shadow-sm aspect-video">
                      <img src={slide.url} alt="Slide preview" className="w-full h-full object-cover" />
                      <button
                        onClick={() => handleDeleteHeroSlide(slide.id, slide.url)}
                        className="absolute top-2 right-2 bg-red-600 hover:bg-red-700 text-white p-1.5 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity duration-200 shadow-md cursor-pointer"
                        title="Hapus Slide"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Admin Management (Only for Developer) */}
      {isDeveloper && (
        <div className="mt-6">
          <Card className="shadow-soft bg-white rounded-3xl p-6 border-0">
            <CardHeader className="px-0 pt-0 pb-4 border-b border-gray-100 flex flex-row items-center gap-3 space-y-0">
              <div className="p-2 bg-purple-50 text-[#5A29D6] rounded-xl shrink-0">
                <Shield className="w-5 h-5" />
              </div>
              <div>
                <CardTitle className="text-lg font-bold text-[#2E0B85]">Kelola Akun Administrator</CardTitle>
                <CardDescription>Tambah, nonaktifkan, atau hapus akun Administrator tambahan.</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="px-0 pt-6 pb-0">
              <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
                
                {/* Add Admin Form */}
                <div className="lg:col-span-2 bg-slate-50 border border-slate-100 rounded-2xl p-5 space-y-4 h-fit">
                  <h4 className="font-extrabold text-slate-800 text-sm flex items-center gap-1.5">
                    <UserCheck className="w-4 h-4 text-[#5A29D6]" /> Tambah Admin Baru
                  </h4>
                  
                  <form onSubmit={handleAddAdmin} className="space-y-4">
                    <div className="space-y-1">
                      <Label htmlFor="newAdminUser" className="text-xs font-bold text-slate-700">Username</Label>
                      <Input
                        id="newAdminUser"
                        value={newAdminUsername}
                        onChange={(e) => setNewAdminUsername(e.target.value)}
                        placeholder="Contoh: ADMIN_KEUANGAN"
                        required
                        className="rounded-xl border-gray-200 bg-white"
                      />
                    </div>
                    
                    <div className="space-y-1">
                      <Label htmlFor="newAdminPass" className="text-xs font-bold text-slate-700">Password</Label>
                      <Input
                        id="newAdminPass"
                        type="password"
                        value={newAdminPassword}
                        onChange={(e) => setNewAdminPassword(e.target.value)}
                        placeholder="Password (min 4 karakter)"
                        required
                        className="rounded-xl border-gray-200 bg-white"
                      />
                    </div>
                    
                    <Button
                      type="submit"
                      disabled={submittingAdmin}
                      className="w-full bg-[#5A29D6] hover:bg-[#4C1D95] text-white rounded-xl py-2 font-bold border-0 cursor-pointer text-xs flex items-center justify-center gap-1.5 transition-transform active:scale-95"
                    >
                      Tambah Admin
                    </Button>
                  </form>
                </div>
                
                {/* Admins List Table */}
                <div className="lg:col-span-3 space-y-4">
                  <h4 className="font-extrabold text-slate-800 text-sm flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 text-amber-500" /> Daftar Akun Administrator
                  </h4>
                  
                  <div className="overflow-x-auto border border-slate-100 rounded-2xl bg-white max-h-[300px]">
                    <table className="w-full text-xs text-left">
                      <thead className="text-[10px] text-muted-foreground uppercase bg-muted/20 border-b border-gray-100">
                        <tr>
                          <th className="px-4 py-3 font-bold text-[#2E0B85]">Username</th>
                          <th className="px-4 py-3 font-bold text-[#2E0B85] text-center">Status</th>
                          <th className="px-4 py-3 font-bold text-[#2E0B85] text-center">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {adminsList.map((adm) => (
                          <tr key={adm.id} className="hover:bg-muted/10 transition-colors bg-white">
                            <td className="px-4 py-3">
                              <p className="font-bold text-slate-800">{adm.username}</p>
                              {adm.username.toLowerCase() === 'kemaldev' && (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[8px] font-extrabold uppercase bg-purple-100 text-purple-800 mt-0.5">Developer Utama</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-center">
                              <button
                                onClick={() => handleToggleAdminStatus(adm.id, adm.isActive, adm.username)}
                                disabled={adm.username.toLowerCase() === 'kemaldev'}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold border cursor-pointer transition-all ${
                                  adm.isActive 
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-100 hover:bg-emerald-100/50' 
                                    : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100/50'
                                } disabled:opacity-50 disabled:cursor-not-allowed`}
                              >
                                {adm.isActive ? 'Aktif' : 'Nonaktif'}
                              </button>
                            </td>
                            <td className="px-4 py-3 text-center">
                              <button
                                onClick={() => handleDeleteAdmin(adm.id, adm.username)}
                                disabled={adm.username.toLowerCase() === 'kemaldev'}
                                className="p-1 rounded-lg border border-slate-100 hover:border-rose-200 text-slate-400 hover:text-rose-500 bg-white cursor-pointer h-7 w-7 flex items-center justify-center transition-colors disabled:opacity-50 disabled:cursor-not-allowed mx-auto"
                                title="Hapus Akun Admin"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {showHeroCropper && tempHeroImageSrc && (
        <ImageCropperLandscape
          imageSrc={tempHeroImageSrc}
          onCrop={handleHeroCropComplete}
          onCancel={handleHeroCropCancel}
        />
      )}
    </div>
  );
}
