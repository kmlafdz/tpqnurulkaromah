import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Plus, Search, Edit, Trash, CheckCircle, XCircle, IdCard, X, Upload, ScanFace, MessageSquareText } from 'lucide-react';
import IDCard from '@/components/IDCard';
import ImageCropper from '@/components/ImageCropper';
import FaceEnrollmentModal from '@/components/FaceEnrollmentModal';
import StudentNotesModal from '@/components/StudentNotesModal';
import { useAuthStore } from '@/store/authStore';
import { useAlertConfirm } from '@/components/AlertConfirm';
import { db } from '@/lib/firebase';
import { collection, query, where, onSnapshot, doc, setDoc, deleteDoc, updateDoc, runTransaction, addDoc } from 'firebase/firestore';

interface Student {
  id: string; // Document ID (NIS)
  name: string;
  className: string;
  parentName: string;
  birthDate: string;
  isActive: boolean;
  photoUrl?: string;
  gender?: 'L' | 'P';
}

export default function SantriGuru() {
  const { userData } = useAuthStore();
  const { showAlert, showConfirm } = useAlertConfirm();
  const [teacherClass, setTeacherClass] = useState<string | null>(null);
  const [teacherDisplayName, setTeacherDisplayName] = useState<string>('');
  const [noteStudent, setNoteStudent] = useState<Student | null>(null);

  // Realtime listener for enrolled face profiles
  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'face_profiles'), (snap) => {
      const ids = new Set<string>();
      snap.forEach(d => {
        if (d.data().status === 'ACTIVE') {
          ids.add(d.id);
        }
      });
      setEnrolledFaceIds(ids);
    });
    return () => unsub();
  }, []);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [students, setStudents] = useState<Student[]>([]);
  const [search, setSearch] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [loadingSave, setLoadingSave] = useState(false);

  // Responsive screen check
  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 768);
    };
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  // Form states
  const [newStudent, setNewStudent] = useState({ name: '', parentName: '', birthDate: '', gender: '' });
  const [selectedPhotoFile, setSelectedPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [tempImageSrc, setTempImageSrc] = useState<string | null>(null);
  const [showCropper, setShowCropper] = useState(false);
  const [selectedForCard, setSelectedForCard] = useState<Student | null>(null);
  const [enrollingFaceStudent, setEnrollingFaceStudent] = useState<Student | null>(null);
  const [enrolledFaceIds, setEnrolledFaceIds] = useState<Set<string>>(new Set());

  // 1. Fetch teacher class & name
  useEffect(() => {
    if (!userData?.username) return;

    const unsubscribe = onSnapshot(doc(db, 'teachers', userData.username), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setTeacherClass(data.className || null);
        setTeacherDisplayName(data.name || '');
      }
      setLoadingProfile(false);
    }, (error) => {
      console.error("Error fetching teacher profile:", error);
      setLoadingProfile(false);
    });

    return () => unsubscribe();
  }, [userData]);

  // 2. Fetch students for teacher's class
  useEffect(() => {
    if (!teacherClass) {
      setStudents([]);
      return;
    }

    const q = query(collection(db, 'students'), where('className', '==', teacherClass.toUpperCase()));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data: Student[] = [];
      snapshot.forEach(doc => {
        data.push({ id: doc.id, ...doc.data() } as Student);
      });
      setStudents(data);
    }, (error) => {
      console.error("Error fetching students:", error);
    });

    return () => unsubscribe();
  }, [teacherClass]);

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

    // 1. Try signed upload first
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

    // 2. Unsigned upload fallback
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

  const getClassNisCodes = (className: string) => {
    let ww = '';
    let kk = '';
    switch (className) {
      case 'KELAS A':
        ww = '16';
        kk = '01';
        break;
      case 'KELAS B':
        ww = '16';
        kk = '02';
        break;
      case 'KELAS C':
        ww = '16';
        kk = '03';
        break;
      case 'KELAS D':
        ww = '18';
        kk = '04';
        break;
      case 'KELAS E':
        ww = '18';
        kk = '05';
        break;
      default:
        ww = '16';
        kk = '01';
    }
    const yy = String(new Date().getFullYear()).slice(-2);
    return { ww, kk, yy };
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
    setSelectedPhotoFile(croppedFile);
    setPhotoPreviewUrl(URL.createObjectURL(croppedFile));
    setShowCropper(false);
  };

  const handleCropCancel = () => {
    setShowCropper(false);
    setTempImageSrc(null);
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStudent.name || !teacherClass) return;
    setLoadingSave(true);

    try {
      // 1. Upload photo to Cloudinary if selected
      let uploadedPhotoUrl = '';
      if (selectedPhotoFile) {
        try {
          uploadedPhotoUrl = await uploadToCloudinary(selectedPhotoFile);
        } catch (cloudinaryErr) {
          console.error('Cloudinary upload failed:', cloudinaryErr);
          await showAlert('Peringatan', 'Gagal mengunggah foto profil ke Cloudinary, santri akan disimpan tanpa foto.', 'warning');
        }
      }

      // 2. Run transaction to get auto-increment NIS
      const { ww, kk, yy } = getClassNisCodes(teacherClass.toUpperCase());
      const prefix = `${ww}${kk}${yy}`;
      const counterRef = doc(db, 'counters', `nis_counter_${prefix}`);
      let newNisNum = 1;
      
      await runTransaction(db, async (transaction) => {
        const counterDoc = await transaction.get(counterRef);
        if (!counterDoc.exists()) {
          transaction.set(counterRef, { current: 1 });
          newNisNum = 1;
        } else {
          newNisNum = counterDoc.data().current + 1;
          transaction.update(counterRef, { current: newNisNum });
        }
      });

      const nis = `${prefix}${newNisNum.toString().padStart(4, '0')}`;
      
      // Set parent default password
      const parentPassword = 'tpqnk2026';
      
      // 3. Save to students collection
      const studentPayload: any = {
        name: newStudent.name.toUpperCase(),
        className: teacherClass.toUpperCase(),
        parentName: newStudent.parentName.toUpperCase(),
        birthDate: newStudent.birthDate,
        isActive: true,
        gender: newStudent.gender
      };
      if (uploadedPhotoUrl) {
        studentPayload.photoUrl = uploadedPhotoUrl;
      }
      await setDoc(doc(db, 'students', nis), studentPayload);

      // 4. Save parent credentials to users collection
      await setDoc(doc(db, 'users', nis), {
        username: nis,
        password: parentPassword,
        role: 'parent',
        isActive: true
      });

      // Write audit log
      const actor = userData ? `${userData.username} (Guru)` : 'Guru';
      await addDoc(collection(db, 'audit_logs'), {
        action: 'ADD_STUDENT',
        user: actor,
        details: `Mendaftarkan santri baru ${newStudent.name.toUpperCase()} (NIS: ${nis}) di ${getFriendlyClassName(teacherClass)}`,
        timestamp: new Date().toISOString()
      });

      setNewStudent({ name: '', parentName: '', birthDate: '', gender: '' });
      setSelectedPhotoFile(null);
      setPhotoPreviewUrl(null);
      setIsAdding(false);
      await showAlert('Sukses', `Berhasil menambah santri.\nNIS (Username Ortu): ${nis}\nPassword Ortu: ${parentPassword}`, 'success');
    } catch (error) {
      console.error('Gagal menambahkan santri:', error);
      await showAlert('Kesalahan', 'Terjadi kesalahan saat menyimpan data santri.', 'error');
    } finally {
      setLoadingSave(false);
    }
  };

  // Edit modal state
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [editForm, setEditForm] = useState({ name: '', parentName: '', birthDate: '', gender: '' });
  const [editLoading, setEditLoading] = useState(false);

  const openEdit = (student: Student) => {
    setEditingStudent(student);
    setEditForm({
      name: student.name,
      parentName: student.parentName,
      birthDate: student.birthDate || '',
      gender: student.gender || ''
    });
    // Reset photo state for edit
    setSelectedPhotoFile(null);
    setPhotoPreviewUrl(student.photoUrl || null);
  };

  const handleEditSave = async () => {
    if (!editingStudent || !editForm.name || !editForm.parentName) return;
    setEditLoading(true);
    try {
      let photoUrl = editingStudent.photoUrl || '';
      if (selectedPhotoFile) {
        try {
          photoUrl = await uploadToCloudinary(selectedPhotoFile);
        } catch (err) {
          console.error('Photo upload failed:', err);
          await showAlert('Peringatan', 'Gagal mengunggah foto profil, data lain tetap tersimpan.', 'warning');
        }
      }
      const updatePayload: any = {
        name: editForm.name.toUpperCase(),
        parentName: editForm.parentName.toUpperCase(),
        birthDate: editForm.birthDate,
        gender: editForm.gender
      };
      if (photoUrl) updatePayload.photoUrl = photoUrl;
      await updateDoc(doc(db, 'students', editingStudent.id), updatePayload);

      const actor = userData ? `${userData.username} (Guru)` : 'Guru';
      await addDoc(collection(db, 'audit_logs'), {
        action: 'EDIT_STUDENT',
        user: actor,
        details: `Mengubah data santri ${editingStudent.name} (NIS: ${editingStudent.id}) menjadi ${editForm.name.toUpperCase()}`,
        timestamp: new Date().toISOString()
      });

      setEditingStudent(null);
      await showAlert('Sukses', 'Data santri berhasil diperbarui.', 'success');
    } catch (err) {
      await showAlert('Kesalahan', 'Gagal menyimpan perubahan data santri.', 'error');
      console.error(err);
    } finally {
      setEditLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    const student = students.find(s => s.id === id);
    const name = student ? student.name : id;
    if (await showConfirm('Hapus Santri', `Yakin ingin menghapus santri "${name}"? (Data login orang tua juga akan dihapus)`, { isDestructive: true, confirmText: 'Ya, Hapus' })) {
      try {
        await deleteDoc(doc(db, 'students', id));
        await deleteDoc(doc(db, 'users', id));

        const actor = userData ? `${userData.username} (Guru)` : 'Guru';
        await addDoc(collection(db, 'audit_logs'), {
          action: 'DELETE_STUDENT',
          user: actor,
          details: `Menghapus santri ${name} (NIS: ${id})`,
          timestamp: new Date().toISOString()
        });

        await showAlert('Sukses', 'Data santri berhasil dihapus.', 'success');
      } catch (err) {
        console.error('Failed to delete student:', err);
        await showAlert('Kesalahan', 'Gagal menghapus data santri.', 'error');
      }
    }
  };

  const handleToggleActive = async (id: string, currentStatus: boolean) => {
    try {
      await updateDoc(doc(db, 'students', id), { isActive: !currentStatus });
      await updateDoc(doc(db, 'users', id), { isActive: !currentStatus });

      const student = students.find(s => s.id === id);
      const name = student ? student.name : id;
      const statusStr = !currentStatus ? 'Mengaktifkan' : 'Menonaktifkan';

      const actor = userData ? `${userData.username} (Guru)` : 'Guru';
      await addDoc(collection(db, 'audit_logs'), {
        action: !currentStatus ? 'ACTIVATE_STUDENT' : 'DEACTIVATE_STUDENT',
        user: actor,
        details: `${statusStr} santri ${name} (NIS: ${id})`,
        timestamp: new Date().toISOString()
      });
    } catch (err) {
      console.error('Failed to toggle status:', err);
    }
  };

  if (loadingProfile) {
    return <div className="p-8 text-center text-muted-foreground">Memuat data pengajar...</div>;
  }

  if (!teacherClass) {
    return (
      <div className="max-w-md mx-auto mt-12 text-center p-6 bg-red-50 border border-red-200 rounded-2xl">
        <h3 className="font-bold text-red-800 text-lg">Akses Terbatas</h3>
        <p className="text-sm text-red-600 mt-2 leading-relaxed">
          Akun pengajar Anda belum diamanahkan mengampu kelas mana pun. Silakan hubungi Administrator untuk menetapkan kelas Anda terlebih dahulu.
        </p>
        <FaceEnrollmentModal
          student={enrollingFaceStudent}
          isOpen={!!enrollingFaceStudent}
          onClose={() => setEnrollingFaceStudent(null)}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6 relative">
      {/* Modal ID Card */}
      {selectedForCard && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-6 relative max-w-sm w-full">
            <button 
              onClick={() => setSelectedForCard(null)}
              className="absolute top-4 right-4 p-2 bg-muted hover:bg-muted/80 rounded-full transition-colors"
            >
              <X className="w-5 h-5 text-muted-foreground" />
            </button>
            <h3 className="text-xl font-bold mb-4 text-center">Preview ID Card</h3>
            <div className="flex justify-center">
              <IDCard 
                id={selectedForCard.id} 
                name={selectedForCard.name} 
                role="SANTRI" 
                subText={`Kelas: ${getFriendlyClassName(selectedForCard.className)}`} 
                photoUrl={selectedForCard.photoUrl}
              />
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-extrabold tracking-tight text-[#2E0B85]">Manajemen Santri</h2>
          <div className="flex items-center gap-2 mt-1">
            <span className="text-muted-foreground text-sm">Kelola santri kelas diampu:</span>
            <span className="inline-flex items-center rounded-full bg-emerald-100 text-emerald-800 px-3 py-0.5 text-xs font-bold uppercase shadow-sm">
              {getFriendlyClassName(teacherClass)}
            </span>
          </div>
        </div>
        <Button 
          onClick={() => setIsAdding(!isAdding)} 
          className="shadow-md bg-[#5A29D6] hover:bg-[#4C1D95] text-white rounded-xl py-2 px-4 font-bold"
        >
          {isAdding ? 'Batal' : <><Plus className="w-4 h-4 mr-2" /> Tambah Santri</>}
        </Button>
      </div>

      {/* Add Student Card as Pop-up Modal */}
      {isAdding && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <Card className="border-purple-200/50 shadow-2xl bg-white rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto relative animate-in fade-in zoom-in-95 duration-200">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2 border-b border-gray-100">
              <div>
                <CardTitle className="text-xl font-bold text-[#2E0B85]">Tambah Santri {getFriendlyClassName(teacherClass)}</CardTitle>
              </div>
              <button 
                onClick={() => setIsAdding(false)}
                className="p-2 hover:bg-slate-100 rounded-full transition-colors cursor-pointer"
              >
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </CardHeader>
            <CardContent className="pt-6">
              <form onSubmit={handleAdd} className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  
                  {/* Photo upload input */}
                  <div className="flex flex-col items-center justify-center p-4 border-2 border-dashed border-gray-200 rounded-2xl bg-gray-50/50">
                    <div className="relative group w-24 h-24 rounded-full overflow-hidden border-4 border-emerald-500/20 shadow-md mb-3 flex items-center justify-center bg-slate-200">
                      {photoPreviewUrl ? (
                        <img src={photoPreviewUrl} alt="Preview" className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-3xl font-bold text-slate-400">S</span>
                      )}
                    </div>
                    
                    <label 
                      htmlFor="student-photo" 
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg cursor-pointer transition-colors shadow-sm"
                    >
                      <Upload className="w-3.5 h-3.5" /> Pilih Foto Profil
                    </label>
                    <input 
                      id="student-photo"
                      type="file"
                      accept="image/png, image/jpeg"
                      className="hidden"
                      onChange={handleFileChange}
                      disabled={loadingSave}
                    />
                    <p className="text-[10px] text-muted-foreground mt-1.5 text-center">Rasio 1:1, JPG/PNG maks 2MB</p>
                  </div>

                  {/* Form fields */}
                  <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="name">Nama Lengkap Santri</Label>
                      <Input 
                        id="name" 
                        placeholder="Contoh: AHMAD MAULANA" 
                        value={newStudent.name}
                        onChange={(e) => setNewStudent({...newStudent, name: e.target.value.toUpperCase()})}
                        required
                        disabled={loadingSave}
                        className="rounded-xl border-gray-200"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="parentName">Nama Orang Tua / Wali</Label>
                      <Input 
                        id="parentName" 
                        placeholder="Contoh: BAPAK AHMAD" 
                        value={newStudent.parentName}
                        onChange={(e) => setNewStudent({...newStudent, parentName: e.target.value.toUpperCase()})}
                        required
                        disabled={loadingSave}
                        className="rounded-xl border-gray-200"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="birthDate">Tanggal Lahir Santri</Label>
                      <Input 
                        id="birthDate" 
                        type="date"
                        value={newStudent.birthDate}
                        onChange={(e) => setNewStudent({...newStudent, birthDate: e.target.value})}
                        required
                        disabled={loadingSave}
                        className="rounded-xl border-gray-200"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="gender">Jenis Kelamin</Label>
                      <select
                        id="gender"
                        className="flex h-10 w-full rounded-xl border border-input bg-white px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        value={newStudent.gender}
                        onChange={(e) => setNewStudent({...newStudent, gender: e.target.value})}
                        required
                        disabled={loadingSave}
                      >
                        <option value="">Pilih Jenis Kelamin</option>
                        <option value="L">Laki-laki</option>
                        <option value="P">Perempuan</option>
                      </select>
                    </div>
                    <div className="space-y-2 flex flex-col justify-end">
                      <Label>Kelas Terdaftar</Label>
                      <Input 
                        value={getFriendlyClassName(teacherClass)}
                        disabled
                        className="bg-slate-100/80 text-slate-500 rounded-xl font-medium border-gray-200"
                      />
                    </div>
                  </div>

                </div>

                <div className="pt-2 flex justify-end gap-3">
                  <Button 
                    type="button"
                    variant="outline"
                    onClick={() => setIsAdding(false)}
                    disabled={loadingSave}
                    className="rounded-xl py-2 px-6 font-bold cursor-pointer"
                  >
                    Batal
                  </Button>
                  <Button 
                    type="submit" 
                    disabled={loadingSave}
                    className="bg-[#5A29D6] hover:bg-[#4C1D95] text-white rounded-xl py-2 px-6 font-bold shadow-md disabled:opacity-50 cursor-pointer"
                  >
                    {loadingSave ? 'Menyimpan...' : 'Simpan Data Santri'}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Student List Card */}
      <Card className="shadow-soft bg-white rounded-2xl border-0">
        <div className="p-4 border-b flex items-center justify-between">
          <div className="relative w-full max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input 
              placeholder="Cari nama santri atau NIS..." 
              className="pl-9 rounded-xl border-gray-200"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
        {/* Desktop View Table */}
        {!isMobile && (
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-muted-foreground uppercase bg-muted/30">
                <tr>
                  <th className="px-6 py-4 font-bold text-[#2E0B85]">Foto</th>
                  <th className="px-6 py-4 font-bold text-[#2E0B85]">NIS</th>
                  <th className="px-6 py-4 font-bold text-[#2E0B85]">Nama Santri</th>
                  <th className="px-6 py-4 font-bold text-[#2E0B85]">Jenis Kelamin</th>
                  <th className="px-6 py-4 font-bold text-[#2E0B85]">Wali</th>
                  <th className="px-6 py-4 font-bold text-[#2E0B85]">Status</th>
                  <th className="px-6 py-4 font-bold text-[#2E0B85] text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {students.filter(t => t.name.includes(search.toUpperCase()) || t.id.includes(search)).length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-8 text-center text-muted-foreground bg-white rounded-b-2xl">
                      Tidak ditemukan data santri untuk kelas ini.
                    </td>
                  </tr>
                ) : (
                  students.filter(t => t.name.includes(search.toUpperCase()) || t.id.includes(search)).map((student) => (
                    <tr key={student.id} className="hover:bg-muted/30 transition-colors bg-white">
                      <td className="px-6 py-3">
                        <div className="w-10 h-10 rounded-full border border-gray-100 overflow-hidden shadow-inner flex items-center justify-center bg-slate-200">
                          {student.photoUrl ? (
                            <img src={student.photoUrl} alt={student.name} className="w-full h-full object-cover" />
                          ) : (
                            <span className="text-sm font-bold text-slate-400">{student.name.charAt(0)}</span>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4 font-bold text-[#5A29D6]">{student.id}</td>
                      <td className="px-6 py-4 font-bold text-gray-800">
                        <div className="flex items-center gap-2">
                          <span>{student.name}</span>
                          {enrolledFaceIds.has(student.id) ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-50 text-[10px] font-bold text-emerald-700 border border-emerald-200" title="Wajah Sudah Terdaftar">
                              <ScanFace className="w-3 h-3 text-emerald-600" /> Biometrik
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-50 text-[10px] font-bold text-slate-400 border border-slate-200" title="Belum Registrasi Wajah">
                              <ScanFace className="w-3 h-3 text-slate-400" /> Belum Wajah
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4 font-semibold text-gray-700">
                        {student.gender === 'L' ? 'Laki-laki' : student.gender === 'P' ? 'Perempuan' : '-'}
                      </td>
                      <td className="px-6 py-4 text-gray-600">{student.parentName}</td>
                      <td className="px-6 py-4">
                        {student.isActive ? (
                          <button 
                            onClick={() => handleToggleActive(student.id, student.isActive)} 
                            className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100 transition-all"
                          >
                            <CheckCircle className="w-3.5 h-3.5" /> Aktif
                          </button>
                        ) : (
                          <button 
                            onClick={() => handleToggleActive(student.id, student.isActive)} 
                            className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-bold text-red-700 hover:bg-red-100 transition-all"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Nonaktif
                          </button>
                        )}
                      </td>
                      <td className="px-6 py-4 text-right space-x-1.5">
                        <Button
                          variant="ghost"
                          size="icon"
                          title="Catatan untuk Orang Tua"
                          onClick={() => setNoteStudent(student)}
                          className="text-amber-600 hover:bg-amber-50"
                        >
                          <MessageSquareText className="w-4 h-4" />
                        </Button>
                        <Button 
                          variant="ghost" 
                          size="icon" 
                          title="Registrasi Wajah Biometrik" 
                          onClick={() => setEnrollingFaceStudent(student)}
                          className={enrolledFaceIds.has(student.id) ? "text-emerald-600 hover:bg-emerald-50" : "text-purple-600 hover:bg-purple-50"}
                        >
                          <ScanFace className="w-4 h-4" />
                        </Button>
                        <Button variant="ghost" size="icon" title="Cetak ID Card" onClick={() => setSelectedForCard(student)}>
                          <IdCard className="w-4 h-4 text-purple-500" />
                        </Button>
                        <Button variant="ghost" size="icon" title="Edit" onClick={() => openEdit(student)}>
                          <Edit className="w-4 h-4 text-blue-500" />
                        </Button>
                        <Button variant="ghost" size="icon" title="Hapus" onClick={() => handleDelete(student.id)}>
                          <Trash className="w-4 h-4 text-red-500" />
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Mobile View Card List */}
        {isMobile && (
          <div className="block md:hidden space-y-4 p-4 bg-slate-50/50 rounded-b-2xl">
            {students.filter(t => t.name.includes(search.toUpperCase()) || t.id.includes(search)).length === 0 ? (
              <div className="py-8 text-center text-muted-foreground bg-white rounded-2xl border border-slate-100 font-medium">
                Tidak ditemukan data santri untuk kelas ini.
              </div>
            ) : (
              students.filter(t => t.name.includes(search.toUpperCase()) || t.id.includes(search)).map((student) => (
                <div key={student.id} className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm flex flex-col gap-3">
                  <div className="flex items-center gap-3 justify-between">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 h-12 rounded-full border border-gray-100 overflow-hidden shadow-inner flex items-center justify-center bg-slate-200 shrink-0">
                        {student.photoUrl ? (
                          <img src={student.photoUrl} alt={student.name} className="w-full h-full object-cover" />
                        ) : (
                          <span className="text-base font-bold text-slate-400">{student.name.charAt(0)}</span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <h4 className="font-bold text-sm text-gray-800 truncate">{student.name}</h4>
                        <p className="text-[11px] font-mono font-bold text-[#5A29D6] mt-0.5">NIS: {student.id}</p>
                      </div>
                    </div>
                    
                    <div>
                      {student.isActive ? (
                        <button 
                          onClick={() => handleToggleActive(student.id, student.isActive)} 
                          className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700 hover:bg-emerald-100 transition-all cursor-pointer border border-emerald-100"
                        >
                          <CheckCircle className="w-3.5 h-3.5" /> Aktif
                        </button>
                      ) : (
                        <button 
                          onClick={() => handleToggleActive(student.id, student.isActive)} 
                          className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 text-[10px] font-bold text-red-700 hover:bg-red-100 transition-all cursor-pointer border border-red-100"
                        >
                          <XCircle className="w-3.5 h-3.5" /> Nonaktif
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1.5 pt-2 border-t border-slate-50 text-xs">
                    <div className="flex justify-between">
                      <span className="text-gray-400 font-medium">Jenis Kelamin:</span>
                      <span className="text-gray-700 font-bold">
                        {student.gender === 'L' ? 'Laki-laki' : student.gender === 'P' ? 'Perempuan' : '-'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-400 font-medium">Nama Wali:</span>
                      <span className="text-gray-700 font-bold">{student.parentName}</span>
                    </div>
                  </div>

                  <div className="flex gap-2 mt-2 pt-2 border-t border-slate-50 flex-wrap">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setNoteStudent(student)}
                      className="flex-1 text-amber-700 border-amber-200 hover:bg-amber-50 rounded-xl font-bold h-9 text-xs cursor-pointer"
                    >
                      <MessageSquareText className="w-4 h-4 mr-1" /> Catatan
                    </Button>
                    <Button 
                      variant="outline" 
                      size="sm" 
                      onClick={() => setEnrollingFaceStudent(student)}
                      className="flex-1 text-emerald-700 border-emerald-200 hover:bg-emerald-50 rounded-xl font-bold h-9 text-xs cursor-pointer"
                    >
                      <ScanFace className="w-4 h-4 mr-1" /> Wajah
                    </Button>
                    <Button 
                      variant="outline" 
                      size="sm" 
                      onClick={() => setSelectedForCard(student)}
                      className="flex-1 text-purple-600 border-purple-100 hover:bg-purple-50 rounded-xl font-bold h-9 text-xs cursor-pointer"
                    >
                      <IdCard className="w-4 h-4 mr-1" /> ID Card
                    </Button>
                    <Button 
                      variant="outline" 
                      size="sm" 
                      onClick={() => openEdit(student)}
                      className="flex-1 text-blue-600 border-blue-100 hover:bg-blue-50 rounded-xl font-bold h-9 text-xs cursor-pointer"
                    >
                      <Edit className="w-4 h-4 mr-1" /> Edit
                    </Button>
                    <Button 
                      variant="ghost" 
                      size="icon" 
                      onClick={() => handleDelete(student.id)}
                      className="text-red-500 hover:bg-red-50 rounded-xl h-9 w-9 shrink-0 cursor-pointer"
                      title="Hapus"
                    >
                      <Trash className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </Card>

      {/* ─── Modal Edit Santri ─── */}
      {editingStudent && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 relative max-w-md w-full shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            <button onClick={() => setEditingStudent(null)} className="absolute top-4 right-4 p-2 bg-muted hover:bg-muted/80 rounded-full transition-colors cursor-pointer">
              <X className="w-5 h-5 text-muted-foreground" />
            </button>
            <h3 className="text-xl font-extrabold text-[#2E0B85] mb-1">Edit Data Santri</h3>
            <p className="text-sm text-muted-foreground mb-5">NIS: <span className="font-mono font-bold text-[#5A29D6]">{editingStudent.id}</span></p>
            <div className="space-y-4">
              {/* Photo upload in edit */}
              <div className="flex items-center gap-4 p-3 bg-slate-50 rounded-2xl border border-slate-100">
                <div className="w-16 h-16 rounded-full overflow-hidden border-4 border-emerald-200 shadow flex items-center justify-center bg-slate-200 shrink-0">
                  {photoPreviewUrl ? (
                    <img src={photoPreviewUrl} alt="Foto" className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-xl font-bold text-slate-400">{editingStudent.name.charAt(0)}</span>
                  )}
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-700 mb-1">Foto Profil Santri</p>
                  <label htmlFor="edit-guru-student-photo" className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg cursor-pointer transition-colors shadow-sm">
                    <Upload className="w-3.5 h-3.5" /> {photoPreviewUrl ? 'Ganti Foto' : 'Upload Foto'}
                  </label>
                  <input id="edit-guru-student-photo" type="file" accept="image/png, image/jpeg" className="hidden" onChange={handleFileChange} />
                </div>
              </div>
              <div className="space-y-2">
                <Label>Nama Lengkap</Label>
                <Input
                  value={editForm.name}
                  onChange={e => setEditForm({ ...editForm, name: e.target.value.toUpperCase() })}
                  placeholder="Nama lengkap santri"
                  className="rounded-xl border-gray-200"
                />
              </div>
              <div className="space-y-2">
                <Label>Nama Orang Tua/Wali</Label>
                <Input
                  value={editForm.parentName}
                  onChange={e => setEditForm({ ...editForm, parentName: e.target.value.toUpperCase() })}
                  placeholder="Nama wali santri"
                  className="rounded-xl border-gray-200"
                />
              </div>
              <div className="space-y-2">
                <Label>Tanggal Lahir</Label>
                <Input
                  type="date"
                  value={editForm.birthDate}
                  onChange={e => setEditForm({ ...editForm, birthDate: e.target.value })}
                  className="rounded-xl border-gray-200"
                />
              </div>
              <div className="space-y-2">
                <Label>Jenis Kelamin</Label>
                <select
                  className="flex h-10 w-full rounded-xl border border-input bg-white px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  value={editForm.gender}
                  onChange={e => setEditForm({ ...editForm, gender: e.target.value })}
                >
                  <option value="">Pilih Jenis Kelamin</option>
                  <option value="L">Laki-laki</option>
                  <option value="P">Perempuan</option>
                </select>
              </div>
              <div className="space-y-2">
                <Label>Kelas</Label>
                <Input
                  value={getFriendlyClassName(teacherClass || '')}
                  disabled
                  className="rounded-xl border-gray-200 bg-slate-100 text-slate-500"
                />
              </div>
              <div className="flex gap-3 pt-2">
                <Button variant="outline" className="flex-1 rounded-xl cursor-pointer" onClick={() => setEditingStudent(null)}>Batal</Button>
                <Button className="flex-1 gap-2 bg-[#5A29D6] hover:bg-[#4C1D95] text-white rounded-xl cursor-pointer" onClick={handleEditSave} disabled={editLoading}>
                  {editLoading ? 'Menyimpan...' : 'Simpan'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Image Cropper Modal */}
      {showCropper && tempImageSrc && (
        <ImageCropper 
          imageSrc={tempImageSrc}
          onCrop={handleCropComplete}
          onCancel={handleCropCancel}
        />
      )}

      {/* Face Biometric Enrollment Modal */}
      <FaceEnrollmentModal
        student={enrollingFaceStudent}
        isOpen={!!enrollingFaceStudent}
        onClose={() => setEnrollingFaceStudent(null)}
      />

      <StudentNotesModal
        student={noteStudent}
        teacherDisplayName={teacherDisplayName}
        onClose={() => setNoteStudent(null)}
      />
    </div>
  );
}
