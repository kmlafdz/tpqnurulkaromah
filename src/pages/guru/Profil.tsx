import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { useAuthStore } from '@/store/authStore';
import { db } from '@/lib/firebase';
import { doc, onSnapshot, updateDoc } from 'firebase/firestore';
import { Upload, User, BookOpen, MapPin, Phone, Award, LogOut } from '@/components/VadivamIcons';
import ImageCropper from '@/components/ImageCropper';
import { useAlertConfirm } from '@/components/AlertConfirm';
import IDCard from '@/components/IDCard';
import AccountSwitcher from '@/components/AccountSwitcher';
import { uploadFileToCloudinary } from '@/lib/cloudinaryUpload';
import { getHomePathForRole } from '@/lib/authHelper';
import { isNativeApp } from '@/lib/platform';

export default function Profil() {
  const { userData, logout } = useAuthStore();
  const { showAlert, showConfirm } = useAlertConfirm();
  const navigate = useNavigate();
  const [teacherData, setTeacherData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [tempImageSrc, setTempImageSrc] = useState<string | null>(null);
  const [showCropper, setShowCropper] = useState(false);

  // Listen to profile data in real-time
  useEffect(() => {
    if (!userData?.username) return;

    const unsubscribe = onSnapshot(doc(db, 'teachers', userData.username), (docSnap) => {
      if (docSnap.exists()) {
        setTeacherData(docSnap.data());
      }
      setLoading(false);
    }, (error) => {
      console.error("Error fetching teacher profile:", error);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [userData]);

  const getFriendlyClassName = (name: string) => {
    switch (name) {
      case 'KELAS A': return 'Kelas A (Sore)';
      case 'KELAS B': return 'Kelas B (Sore)';
      case 'KELAS C': return 'Kelas C (Sore)';
      case 'KELAS D': return 'Kelas D (Malam)';
      case 'KELAS E': return 'Kelas E (Malam)';
      default: return name;
    }
  };

  const uploadToCloudinary = (file: File): Promise<string> => uploadFileToCloudinary(file, 'image');

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.[0]) {
      const file = e.target.files[0];
      const reader = new FileReader();
      reader.onload = () => {
        setTempImageSrc(reader.result as string);
        setShowCropper(true);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleCropComplete = async (croppedFile: File) => {
    if (!userData?.username) {
      await showAlert('Peringatan', 'Sesi login telah berakhir. Silakan login kembali.', 'warning');
      return;
    }
    setShowCropper(false);
    setUploading(true);
    try {
      const photoUrl = await uploadToCloudinary(croppedFile);
      
      // Update Firestore
      const teacherRef = doc(db, 'teachers', userData.username);
      await updateDoc(teacherRef, { photoUrl });
      
      await showAlert('Sukses', 'Foto profil berhasil diperbarui!', 'success');
    } catch (err: any) {
      console.error('Failed to upload/update photo:', err);
      await showAlert('Kesalahan', `Gagal memperbarui foto profil: ${err.message || err}`, 'error');
    } finally {
      setUploading(false);
      setTempImageSrc(null);
    }
  };

  const handleCropCancel = () => {
    setShowCropper(false);
    setTempImageSrc(null);
  };

  if (loading) {
    return <div className="p-8 text-center text-muted-foreground">Memuat profil pengajar...</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-3xl font-bold tracking-tight text-secondary">Profil Pengajar</h2>
        <p className="text-muted-foreground mt-1">Kelola foto profil dan lihat ID Card digital Anda.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Profile Card & Info */}
        <div className="lg:col-span-2 space-y-6">
          <Card className="shadow-soft bg-white border-0">
            <CardHeader className="border-b pb-4">
              <CardTitle>Data Pribadi</CardTitle>
              <CardDescription>Informasi akun pengajar terdaftar Anda.</CardDescription>
            </CardHeader>
            <CardContent className="pt-6 space-y-6">
              {/* Photo Upload Section */}
              <div className="flex flex-col sm:flex-row items-center gap-6 pb-6 border-b">
                <div className="relative group w-28 h-28 rounded-full overflow-hidden border-4 border-secondary/20 shadow-md">
                  {teacherData?.photoUrl ? (
                    <img 
                      src={teacherData.photoUrl} 
                      alt={teacherData.name} 
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-secondary/10 text-secondary flex items-center justify-center text-3xl font-bold">
                      {(teacherData?.name || userData?.username || 'G').charAt(0)}
                    </div>
                  )}
                  {uploading && (
                    <div className="absolute inset-0 bg-black/50 flex items-center justify-center text-white text-[10px] font-semibold">
                      Uploading...
                    </div>
                  )}
                </div>

                <div className="flex-1 text-center sm:text-left space-y-3">
                  <div>
                    <h4 className="font-semibold text-lg">{teacherData?.name || 'Nama Guru'}</h4>
                    <p className="text-sm text-muted-foreground">NIP: {userData?.username}</p>
                  </div>
                  
                  <div>
                    <label 
                      htmlFor="profile-photo-input" 
                      className="inline-flex items-center gap-2 px-4 py-2 bg-secondary text-white text-sm font-semibold rounded-xl cursor-pointer hover:bg-secondary/90 transition-colors shadow-sm"
                    >
                      <Upload className="w-4 h-4" /> Ubah Foto Profil
                    </label>
                    <input 
                      id="profile-photo-input"
                      type="file"
                      accept="image/png, image/jpeg"
                      className="hidden"
                      onChange={handleFileChange}
                      disabled={uploading}
                    />
                  </div>
                  <p className="text-[10px] text-muted-foreground">Format JPG/PNG. Maksimal ukuran file 2MB.</p>
                </div>
              </div>

              {/* Profile Details List */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div className="space-y-1">
                  <span className="text-xs text-muted-foreground flex items-center gap-1.5 font-semibold">
                    <User className="w-3.5 h-3.5" /> Nama Lengkap
                  </span>
                  <p className="text-sm font-bold text-foreground">{teacherData?.name || '-'}</p>
                </div>
                <div className="space-y-1">
                  <span className="text-xs text-muted-foreground flex items-center gap-1.5 font-semibold">
                    <BookOpen className="w-3.5 h-3.5" /> Kelas Diampu
                  </span>
                  <p className="text-sm font-bold text-foreground">
                    {teacherData?.className ? getFriendlyClassName(teacherData.className) : '-'}
                  </p>
                </div>
                <div className="space-y-1">
                  <span className="text-xs text-muted-foreground flex items-center gap-1.5 font-semibold">
                    <Phone className="w-3.5 h-3.5" /> Nomor WhatsApp
                  </span>
                  <p className="text-sm font-bold text-foreground">{teacherData?.whatsapp || '-'}</p>
                </div>
                <div className="space-y-1">
                  <span className="text-xs text-muted-foreground flex items-center gap-1.5 font-semibold">
                    <Award className="w-3.5 h-3.5" /> Tanggal Lahir
                  </span>
                  <p className="text-sm font-bold text-foreground">{teacherData?.birthDate || '-'}</p>
                </div>
                <div className="space-y-1">
                  <span className="text-xs text-muted-foreground flex items-center gap-1.5 font-semibold">
                    <User className="w-3.5 h-3.5" /> Jenis Kelamin
                  </span>
                  <p className="text-sm font-bold text-foreground">
                    {teacherData?.gender === 'L' ? 'Laki-laki' : teacherData?.gender === 'P' ? 'Perempuan' : '-'}
                  </p>
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <span className="text-xs text-muted-foreground flex items-center gap-1.5 font-semibold">
                    <MapPin className="w-3.5 h-3.5" /> Alamat Domisili
                  </span>
                  <p className="text-sm font-bold text-foreground leading-relaxed">{teacherData?.address || '-'}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Digital ID Card Display */}
        <div className="space-y-6">
          <Card className="shadow-soft bg-white border-0">
            <CardHeader>
              <CardTitle>ID Card Digital</CardTitle>
              <CardDescription>Preview kartu pengajar resmi Anda.</CardDescription>
            </CardHeader>
            <CardContent className="flex justify-center pb-6">
              {teacherData && userData && (
                <IDCard 
                  id={userData.username}
                  name={teacherData.name}
                  role="GURU"
                  subText={`Kelas: ${getFriendlyClassName(teacherData.className)}`}
                  photoUrl={teacherData.photoUrl}
                />
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Mobile-only Account Switcher & Logout (since mobile uses Bottom Bar without hamburger) */}
      <div className="md:hidden space-y-4">
        <AccountSwitcher variant="card" />
        <div className="bg-white rounded-3xl p-5 border border-gray-100 shadow-sm flex flex-col items-center">
          <p className="text-xs text-gray-400 mb-3 text-center">Ingin keluar dari Portal Guru?</p>
          <button
            type="button"
            onClick={async () => {
              const ok = await showConfirm(
                'Konfirmasi Keluar',
                'Apakah Anda yakin ingin keluar dari aplikasi?',
                { confirmText: 'Keluar', isDestructive: true }
              );
              if (ok) {
                const nextActive = logout();
                if (nextActive) {
                  navigate(getHomePathForRole(nextActive.role), { replace: true });
                } else {
                  navigate(isNativeApp() ? '/login' : '/', { replace: true });
                }
              }
            }}
            className="w-full h-11 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-2xl font-bold text-sm transition-all flex items-center justify-center gap-2 cursor-pointer border border-rose-100"
          >
            <LogOut className="w-4 h-4" />
            Keluar dari Akun
          </button>
        </div>
      </div>

      {showCropper && tempImageSrc && (
        <ImageCropper 
          imageSrc={tempImageSrc}
          onCrop={handleCropComplete}
          onCancel={handleCropCancel}
        />
      )}
    </div>
  );
}
