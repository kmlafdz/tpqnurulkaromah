import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { isNativeApp } from '@/lib/platform';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuthStore } from '@/store/authStore';
import { UploadCloud, LogOut } from 'lucide-react';
import ImageCropper from '@/components/ImageCropper';
import { useAlertConfirm } from '@/components/AlertConfirm';

import { db } from '@/lib/firebase';
import { doc, setDoc } from 'firebase/firestore';

export default function FirstLogin() {
  const { userData, setUserData, isHydrated, logout } = useAuthStore();
  const { showAlert, showConfirm } = useAlertConfirm();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isHydrated) {
      if (!userData) {
        navigate('/login', { replace: true });
      } else if (!userData.isFirstLogin) {
        navigate('/guru', { replace: true });
      }
    }
  }, [userData, isHydrated, navigate]);

  const [formData, setFormData] = useState({
    birthDate: '',
    address: '',
    whatsapp: '',
    newPassword: '',
    gender: '',
    photo: null as File | null
  });

  const [tempImageSrc, setTempImageSrc] = useState<string | null>(null);
  const [showCropper, setShowCropper] = useState(false);

  const uploadToCloudinary = async (file: File): Promise<string> => {
    const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME;
    const apiKey = import.meta.env.VITE_CLOUDINARY_API_KEY;
    const apiSecret = import.meta.env.VITE_CLOUDINARY_API_SECRET;

    if (!cloudName || !apiKey || !apiSecret) {
      throw new Error('Cloudinary credentials are not fully configured in .env');
    }

    const timestamp = Math.round(new Date().getTime() / 1000);
    const stringToSign = `timestamp=${timestamp}${apiSecret}`;
    
    // SHA-1 signature using browser web crypto API (Cloudinary signed upload requires SHA-1)
    const msgBuffer = new TextEncoder().encode(stringToSign);
    const hashBuffer = await crypto.subtle.digest('SHA-1', msgBuffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const signature = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');

    const bodyData = new FormData();
    bodyData.append('file', file);
    bodyData.append('api_key', apiKey);
    bodyData.append('timestamp', timestamp.toString());
    bodyData.append('signature', signature);

    const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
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

  const handleCropComplete = (croppedFile: File) => {
    setFormData(prev => ({ ...prev, photo: croppedFile }));
    setShowCropper(false);
  };

  const handleCropCancel = () => {
    setShowCropper(false);
    setTempImageSrc(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userData) return;
    if (!formData.photo) {
      await showAlert('Peringatan', 'Silakan upload foto profil Anda.', 'warning');
      return;
    }
    setLoading(true);

    try {
      // 1. Upload photo to Cloudinary with fallback if fails
      let photoUrl = '';
      try {
        photoUrl = await uploadToCloudinary(formData.photo);
      } catch (uploadError) {
        console.error('Cloudinary upload error, using fallback:', uploadError);
        const confirmFallback = await showConfirm(
          'Unggah Gagal',
          'Gagal mengunggah foto ke Cloudinary (periksa jaringan atau kredensial Cloudinary Anda).\n\nApakah Anda ingin tetap menyimpan profil menggunakan foto/avatar default?',
          { confirmText: 'Ya, Gunakan Default', cancelText: 'Batal' }
        );
        if (!confirmFallback) {
          throw uploadError; // User cancelled, stops execution
        }
        // Use default avatar
        photoUrl = `https://ui-avatars.com/api/?name=${userData.username}&background=random&size=128`;
      }
      
      // 2. Update Teacher document in Firestore (using setDoc with merge: true to avoid document not found error)
      const teacherRef = doc(db, 'teachers', userData.username);
      await setDoc(teacherRef, {
        birthDate: formData.birthDate,
        address: formData.address.toUpperCase(),
        whatsapp: formData.whatsapp,
        photoUrl: photoUrl,
        gender: formData.gender,
        isFirstLogin: false
      }, { merge: true });

      // 3. Update User document in Firestore
      const userRef = doc(db, 'users', userData.username);
      await setDoc(userRef, {
        password: formData.newPassword,
        isFirstLogin: false
      }, { merge: true });

      // Update local auth store
      setUserData({ 
        ...userData, 
        isFirstLogin: false 
      });
      
      await showAlert('Sukses', 'Registrasi profil berhasil! Anda akan diarahkan ke Dashboard.', 'success');
      navigate('/guru');
    } catch (error: any) {
      console.error('Error during first login update:', error);
      await showAlert('Kesalahan', `Gagal melengkapi profil: ${error?.message || error}`, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    const confirm = await showConfirm(
      'Logout',
      'Apakah Anda yakin ingin keluar dari aplikasi?',
      { confirmText: 'Keluar', cancelText: 'Batal', isDestructive: true }
    );
    if (confirm) {
      logout();
      navigate(isNativeApp() ? '/login' : '/', { replace: true });
    }
  };

  if (!isHydrated) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-background">
        <div className="flex flex-col items-center gap-4">
          <div className="w-10 h-10 rounded-full border-4 border-[#5A29D6]/30 border-t-[#5A29D6] animate-spin" />
          <p className="text-slate-500 font-semibold text-xs">Memuat...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-background">
      <Card className="w-full max-w-lg shadow-soft border-primary/20 bg-white">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl font-bold text-primary">Selamat Datang, {userData?.username}</CardTitle>
          <CardDescription>Silakan lengkapi profil Anda sebelum mengakses dashboard.</CardDescription>
        </CardHeader>
        <form onSubmit={handleSubmit}>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="birthDate">Tanggal Lahir</Label>
              <Input 
                id="birthDate" 
                type="date"
                required
                value={formData.birthDate}
                onChange={(e) => setFormData({...formData, birthDate: e.target.value})}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="gender">Jenis Kelamin</Label>
              <select
                id="gender"
                className="flex h-10 w-full rounded-xl border border-input bg-white px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus:ring-[#7C3AED]/35 focus:border-[#7C3AED]"
                required
                value={formData.gender}
                onChange={(e) => setFormData({...formData, gender: e.target.value})}
              >
                <option value="">Pilih Jenis Kelamin</option>
                <option value="L">Laki-laki</option>
                <option value="P">Perempuan</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="address">Alamat Domisili</Label>
              <Input 
                id="address" 
                placeholder="Masukkan alamat lengkap"
                required
                value={formData.address}
                onChange={(e) => setFormData({...formData, address: e.target.value.toUpperCase()})}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="whatsapp">Nomor WhatsApp Aktif</Label>
              <Input 
                id="whatsapp" 
                type="tel"
                placeholder="Contoh: 08123456789"
                required
                value={formData.whatsapp}
                onChange={(e) => setFormData({...formData, whatsapp: e.target.value})}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="newPassword">Password Baru</Label>
              <Input 
                id="newPassword" 
                type="password"
                placeholder="Buat password baru"
                required
                minLength={6}
                value={formData.newPassword}
                onChange={(e) => setFormData({...formData, newPassword: e.target.value})}
              />
            </div>
            <div className="space-y-2 pt-2">
              <Label htmlFor="photo-upload">Foto Profil (ID Card)</Label>
              <label 
                htmlFor="photo-upload"
                className="border-2 border-dashed rounded-xl p-6 flex flex-col items-center justify-center text-center cursor-pointer hover:bg-muted/50 transition-colors block bg-slate-50"
              >
                {formData.photo ? (
                  <div className="flex flex-col items-center gap-2">
                    <img 
                      src={URL.createObjectURL(formData.photo)} 
                      alt="Preview" 
                      className="w-24 h-24 rounded-full object-cover border-4 border-primary/20 shadow-md"
                    />
                    <p className="text-xs text-primary font-semibold">Foto terpilih (Telah dipotong)</p>
                    <p className="text-[10px] text-muted-foreground">Klik lagi jika ingin mengganti</p>
                  </div>
                ) : (
                  <>
                    <UploadCloud className="w-8 h-8 text-muted-foreground mb-2" />
                    <p className="text-sm font-medium">Klik untuk upload foto</p>
                    <p className="text-xs text-muted-foreground">Format JPG/PNG (Maks 2MB)</p>
                  </>
                )}
                <input 
                  id="photo-upload"
                  type="file" 
                  className="hidden" 
                  accept="image/png, image/jpeg" 
                  onChange={handleFileChange}
                />
              </label>
            </div>
          </CardContent>
          <CardFooter className="flex flex-col gap-2">
            <Button className="w-full rounded-xl shadow-md" type="submit" disabled={loading}>
              {loading ? 'Menyimpan Profil...' : 'Simpan & Lanjutkan'}
            </Button>
            <Button 
              variant="outline" 
              className="w-full rounded-xl border-slate-200 text-slate-500 hover:text-red-600 hover:bg-red-50 hover:border-red-100 transition-colors" 
              type="button" 
              onClick={handleLogout}
              disabled={loading}
            >
              <LogOut className="w-4 h-4 mr-2" />
              Keluar
            </Button>
          </CardFooter>
        </form>
      </Card>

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
