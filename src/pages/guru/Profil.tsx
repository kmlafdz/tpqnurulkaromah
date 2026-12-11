import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { useAuthStore } from '@/store/authStore';
import { db } from '@/lib/firebase';
import { doc, onSnapshot, updateDoc } from 'firebase/firestore';
import { Upload, User, BookOpen, MapPin, Phone, Award } from 'lucide-react';
import ImageCropper from '@/components/ImageCropper';
import { useAlertConfirm } from '@/components/AlertConfirm';
import IDCard from '@/components/IDCard';

export default function Profil() {
  const { userData } = useAuthStore();
  const { showAlert } = useAlertConfirm();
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

  const uploadToCloudinary = async (file: File): Promise<string> => {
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

        const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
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
