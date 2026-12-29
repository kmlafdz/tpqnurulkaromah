import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Plus, Search, Edit, Trash, KeyRound, CheckCircle, XCircle, IdCard, X, Save, GraduationCap, Upload, ScanFace } from '@/components/VadivamIcons';
import IDCard from '@/components/IDCard';
import ImageCropper from '@/components/ImageCropper';
import FaceEnrollmentModal from '@/components/FaceEnrollmentModal';
import { db } from '@/lib/firebase';
import { collection, onSnapshot, doc, getDoc, setDoc, deleteDoc, updateDoc, runTransaction, addDoc } from 'firebase/firestore';
import { useAlertConfirm } from '@/components/AlertConfirm';
import { useAuthStore } from '@/store/authStore';
import { uploadFileToCloudinary } from '@/lib/cloudinaryUpload';
import { ensureStudentAccount, generateStudentUsername } from '@/lib/authHelper';

interface Student {
  id: string; // Document ID (NIS)
  name: string;
  className: string;
  parentName: string;
  birthPlace?: string;
  birthDate?: string;
  isActive: boolean;
  photoUrl?: string;
  gender?: 'L' | 'P';
  studentUsername?: string;
}

export default function SantriManagement() {
  const { userData } = useAuthStore();
  const { showAlert, showConfirm } = useAlertConfirm();
  const [students, setStudents] = useState<Student[]>([]);
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('Semua Kelas');
  const [statusFilter, setStatusFilter] = useState('Semua Status');
  const [isAdding, setIsAdding] = useState(false);
  const [newStudent, setNewStudent] = useState({ name: '', className: '', parentName: '', birthPlace: '', birthDate: '', gender: '' });
  const [selectedForCard, setSelectedForCard] = useState<Student | null>(null);
  const [enrollingFaceStudent, setEnrollingFaceStudent] = useState<Student | null>(null);
  const [enrolledFaceIds, setEnrolledFaceIds] = useState<Set<string>>(new Set());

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

  // Photo upload states (shared for add & edit)
  const [selectedPhotoFile, setSelectedPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [tempImageSrc, setTempImageSrc] = useState<string | null>(null);
  const [showCropper, setShowCropper] = useState(false);

  const uploadToCloudinary = (file: File): Promise<string> => uploadFileToCloudinary(file, 'image');

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => { setTempImageSrc(reader.result as string); setShowCropper(true); };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleCropComplete = (croppedFile: File) => {
    setSelectedPhotoFile(croppedFile);
    setPhotoPreviewUrl(URL.createObjectURL(croppedFile));
    setShowCropper(false);
  };

  const handleCropCancel = () => { setShowCropper(false); setTempImageSrc(null); };

  // Edit modal state
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [editForm, setEditForm] = useState({ name: '', className: '', parentName: '', birthPlace: '', birthDate: '', gender: '' });
  const [editLoading, setEditLoading] = useState(false);

  // Reset password modal state
  const [resetTarget, setResetTarget] = useState<Student | null>(null);
  const [newPassword, setNewPassword] = useState('1234');
  const [resetLoading, setResetLoading] = useState(false);

  // Fetch from Firestore
  useEffect(() => {
    const unsubscribe = onSnapshot(collection(db, 'students'), (snapshot) => {
      const data: Student[] = [];
      snapshot.forEach(doc => {
        data.push({ id: doc.id, ...doc.data() } as Student);
      });
      data.sort((a, b) => a.id.localeCompare(b.id));
      setStudents(data);
    });
    return () => unsubscribe();
  }, []);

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

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStudent.name || !newStudent.className) return;

    try {
      const { ww, kk, yy } = getClassNisCodes(newStudent.className.toUpperCase());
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
      
      // 1. Save to students collection
      // Upload photo if selected
      let uploadedPhotoUrl = '';
      if (selectedPhotoFile) {
        try { uploadedPhotoUrl = await uploadToCloudinary(selectedPhotoFile); } catch (err) {
          console.error('Photo upload failed:', err);
          await showAlert('Peringatan', 'Gagal mengunggah foto profil, santri disimpan tanpa foto.', 'warning');
        }
      }

      const studentUsername = generateStudentUsername(newStudent.name, nis);
      const studentPayload: any = {
        name: newStudent.name.toUpperCase(),
        className: newStudent.className.toUpperCase(),
        parentName: newStudent.parentName.toUpperCase(),
        birthPlace: newStudent.birthPlace.trim().toUpperCase(),
        birthDate: newStudent.birthDate,
        isActive: true,
        gender: newStudent.gender,
        studentUsername,
      };
      if (uploadedPhotoUrl) studentPayload.photoUrl = uploadedPhotoUrl;
      await setDoc(doc(db, 'students', nis), studentPayload);

      // 2. Save parent credentials to users collection
      await setDoc(doc(db, 'users', nis), {
        username: nis,
        password: parentPassword,
        role: 'parent',
        isActive: true
      });

      // 2b. Save dedicated student account (default password 1234, must change on first login)
      await setDoc(doc(db, 'users', studentUsername), {
        username: studentUsername,
        password: '1234',
        role: 'student',
        studentId: nis,
        isActive: true,
        isFirstLogin: true,
        createdAt: new Date().toISOString(),
      });

      // Write audit log
      const actor = userData ? `${userData.username} (Admin)` : 'kemaldev (Admin)';
      await addDoc(collection(db, 'audit_logs'), {
        action: 'ADD_STUDENT',
        user: actor,
        details: `Mendaftarkan santri baru ${newStudent.name.toUpperCase()} (NIS: ${nis}, Akun Santri: ${studentUsername}) di ${getFriendlyClassName(newStudent.className)}`,
        timestamp: new Date().toISOString()
      });

      setNewStudent({ name: '', className: '', parentName: '', birthPlace: '', birthDate: '', gender: '' });
      setSelectedPhotoFile(null);
      setPhotoPreviewUrl(null);
      setIsAdding(false);
      await showAlert(
        'Sukses',
        `Berhasil menambah santri.\n\nAkun Wali:\nNIS: ${nis} | Password: ${parentPassword}\n\nAkun Santri:\nUsername: ${studentUsername} | Password: 1234 (wajib ganti saat login)`,
        'success'
      );
    } catch (error) {
      console.error('Gagal menambahkan santri:', error);
      await showAlert('Kesalahan', 'Terjadi kesalahan saat menyimpan data santri.', 'error');
    }
  };

  const handleDelete = async (id: string) => {
    const student = students.find(s => s.id === id);
    const name = student ? student.name : id;
    if (await showConfirm('Hapus Santri', `Yakin ingin menghapus santri "${name}"? (Data login orang tua juga akan dihapus)`, { isDestructive: true, confirmText: 'Ya, Hapus' })) {
      try {
        await deleteDoc(doc(db, 'students', id));
        await deleteDoc(doc(db, 'users', id));

        const actor = userData ? `${userData.username} (Admin)` : 'kemaldev (Admin)';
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
      const nextStatus = !currentStatus;
      const student = students.find(s => s.id === id);
      await updateDoc(doc(db, 'students', id), { isActive: nextStatus });
      await updateDoc(doc(db, 'users', id), { isActive: nextStatus }).catch(() => {});

      // Also toggle the dedicated student login account (if provisioned)
      if ((student as any)?.studentUsername) {
        await updateDoc(doc(db, 'users', (student as any).studentUsername), {
          isActive: nextStatus,
        }).catch(() => {});
      }

      // Sync face profile status so deactivated students are never recognized by Face AI
      const fpRef = doc(db, 'face_profiles', id);
      const fpSnap = await getDoc(fpRef).catch(() => null);
      if (fpSnap && fpSnap.exists()) {
        await updateDoc(fpRef, { status: nextStatus ? 'ACTIVE' : 'INACTIVE' }).catch(() => {});
      }

      const name = student ? student.name : id;
      const statusStr = nextStatus ? 'Mengaktifkan' : 'Menonaktifkan';

      const actor = userData ? `${userData.username} (Admin)` : 'kemaldev (Admin)';
      await addDoc(collection(db, 'audit_logs'), {
        action: nextStatus ? 'ACTIVATE_STUDENT' : 'DEACTIVATE_STUDENT',
        user: actor,
        details: `${statusStr} santri ${name} (NIS: ${id})`,
        timestamp: new Date().toISOString()
      });
    } catch (err) {
      console.error('Failed to toggle status:', err);
    }
  };

  const openEdit = (student: Student) => {
    setEditingStudent(student);
    setEditForm({
      name: student.name,
      className: student.className,
      parentName: student.parentName,
      birthPlace: student.birthPlace || '',
      birthDate: student.birthDate || '',
      gender: student.gender || ''
    });
    // Reset photo state for edit
    setSelectedPhotoFile(null);
    setPhotoPreviewUrl(student.photoUrl || null);
  };

  const handleEditSave = async () => {
    if (!editingStudent || !editForm.name || !editForm.className || !editForm.parentName) return;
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
        className: editForm.className.toUpperCase(),
        parentName: editForm.parentName.toUpperCase(),
        birthPlace: editForm.birthPlace.trim().toUpperCase(),
        birthDate: editForm.birthDate,
        gender: editForm.gender
      };
      if (photoUrl) updatePayload.photoUrl = photoUrl;
      await updateDoc(doc(db, 'students', editingStudent.id), updatePayload);

      const actor = userData ? `${userData.username} (Admin)` : 'kemaldev (Admin)';
      await addDoc(collection(db, 'audit_logs'), {
        action: 'EDIT_STUDENT',
        user: actor,
        details: `Mengubah data santri ${editingStudent.name} (NIS: ${editingStudent.id}) menjadi ${editForm.name.toUpperCase()} di ${getFriendlyClassName(editForm.className)}`,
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

  const handleResetPassword = async () => {
    if (!resetTarget || !newPassword) return;
    setResetLoading(true);
    try {
      await updateDoc(doc(db, 'users', resetTarget.id), { password: newPassword });

      const actor = userData ? `${userData.username} (Admin)` : 'kemaldev (Admin)';
      await addDoc(collection(db, 'audit_logs'), {
        action: 'RESET_PASSWORD_STUDENT',
        user: actor,
        details: `Mereset password orang tua santri ${resetTarget.name} (NIS: ${resetTarget.id})`,
        timestamp: new Date().toISOString()
      });

      await showAlert('Sukses', `Password wali dari santri "${resetTarget.name}" berhasil direset ke "${newPassword}".`, 'success');
      setResetTarget(null);
      setNewPassword('1234');
    } catch (err) {
      await showAlert('Kesalahan', 'Gagal mereset password orang tua.', 'error');
      console.error(err);
    } finally {
      setResetLoading(false);
    }
  };

  return (
    <div className="space-y-6 relative">
      {/* Modal ID Card */}
      {selectedForCard && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 relative max-w-sm w-full shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            <button 
              onClick={() => setSelectedForCard(null)}
              className="absolute top-4 right-4 p-2 bg-muted hover:bg-muted/80 rounded-full transition-colors cursor-pointer"
            >
              <X className="w-5 h-5 text-muted-foreground" />
            </button>
            <h3 className="text-xl font-bold mb-4 text-center text-[#2E0B85]">Preview ID Card</h3>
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
                <div className="w-16 h-16 rounded-full overflow-hidden border-4 border-purple-200 shadow flex items-center justify-center bg-slate-200 shrink-0">
                  {photoPreviewUrl ? (
                    <img src={photoPreviewUrl} alt="Foto" className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-xl font-bold text-slate-400">{editingStudent.name.charAt(0)}</span>
                  )}
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-700 mb-1">Foto Profil Santri</p>
                  <label htmlFor="edit-student-photo" className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#5A29D6] hover:bg-[#4C1D95] text-white text-xs font-bold rounded-lg cursor-pointer transition-colors shadow-sm">
                    <Upload className="w-3.5 h-3.5" /> {photoPreviewUrl ? 'Ganti Foto' : 'Upload Foto'}
                  </label>
                  <input id="edit-student-photo" type="file" accept="image/png, image/jpeg" className="hidden" onChange={handleFileChange} />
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
                <Label>Tempat Lahir</Label>
                <Input
                  value={editForm.birthPlace}
                  onChange={e => setEditForm({ ...editForm, birthPlace: e.target.value.toUpperCase() })}
                  placeholder="Contoh: BEKASI"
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
                <select
                  className="flex h-10 w-full rounded-xl border border-input bg-white px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  value={editForm.className}
                  onChange={e => setEditForm({ ...editForm, className: e.target.value })}
                >
                  <option value="">Pilih Kelas</option>
                  <option value="KELAS A">Kelas A (Sore)</option>
                  <option value="KELAS B">Kelas B (Sore)</option>
                  <option value="KELAS C">Kelas C (Sore)</option>
                  <option value="KELAS D">Kelas D (Malam)</option>
                  <option value="KELAS E">Kelas E (Malam)</option>
                </select>
              </div>
              <div className="flex gap-3 pt-2">
                <Button variant="outline" className="flex-1 rounded-xl cursor-pointer" onClick={() => setEditingStudent(null)}>Batal</Button>
                <Button className="flex-1 gap-2 bg-[#5A29D6] hover:bg-[#4C1D95] text-white rounded-xl cursor-pointer" onClick={handleEditSave} disabled={editLoading}>
                  <Save className="w-4 h-4" /> {editLoading ? 'Menyimpan...' : 'Simpan'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── Modal Reset Password Ortu ─── */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 relative max-w-sm w-full shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            <button onClick={() => { setResetTarget(null); setNewPassword('1234'); }} className="absolute top-4 right-4 p-2 bg-muted hover:bg-muted/80 rounded-full transition-colors cursor-pointer">
              <X className="w-5 h-5 text-muted-foreground" />
            </button>
            <div className="mb-5">
              <h3 className="text-xl font-extrabold text-[#2E0B85]">Reset Password Ortu</h3>
              <p className="text-sm text-muted-foreground mt-1">Santri: <span className="font-semibold">{resetTarget.name}</span></p>
              <p className="text-sm text-muted-foreground">NIS: <span className="font-mono font-bold text-[#5A29D6]">{resetTarget.id}</span></p>
            </div>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Password Baru Orang Tua</Label>
                <Input
                  type="text"
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  placeholder="Password baru"
                  className="rounded-xl border-gray-200"
                />
              </div>
              <div className="flex gap-3">
                <Button variant="outline" className="flex-1 rounded-xl cursor-pointer" onClick={() => { setResetTarget(null); setNewPassword('1234'); }}>Batal</Button>
                <Button className="flex-1 gap-2 bg-orange-600 hover:bg-orange-700 rounded-xl cursor-pointer" onClick={handleResetPassword} disabled={resetLoading}>
                  <KeyRound className="w-4 h-4" /> {resetLoading ? 'Mereset...' : 'Reset Password'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-extrabold tracking-tight text-[#2E0B85] flex items-center gap-2">
            <GraduationCap className="w-8 h-8 text-[#5A29D6]" />
            Manajemen Santri
          </h2>
          <p className="text-muted-foreground mt-1 font-medium">Kelola data santri, identitas orang tua, dan pembuatan ID Card.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={async () => {
              const missing = students.filter((s) => !s.studentUsername);
              if (missing.length === 0) {
                await showAlert('Sudah Lengkap', 'Semua santri sudah memiliki username akun santri.', 'info');
                return;
              }
              const ok = await showConfirm(
                'Generate Akun Santri?',
                `Buat username akun santri otomatis untuk ${missing.length} santri yang belum punya akun? Password default adalah 1234 (wajib ganti saat login pertama).`,
                { confirmText: 'Generate Sekarang' }
              );
              if (!ok) return;
              try {
                let created = 0;
                for (const s of missing) {
                  await ensureStudentAccount(s.id, s.name);
                  created++;
                }
                await showAlert(
                  'Berhasil',
                  `Berhasil membuat ${created} akun santri baru dengan password default 1234.`,
                  'success'
                );
              } catch (err) {
                console.error(err);
                await showAlert('Gagal', 'Sebagian akun santri gagal dibuat. Coba lagi.', 'error');
              }
            }}
            className="border-purple-200 text-[#5A29D6] hover:bg-purple-50 rounded-xl py-2 px-3.5 font-bold cursor-pointer"
          >
            <KeyRound className="w-4 h-4 mr-1.5" /> Generate Akun Santri
          </Button>
          <Button 
            onClick={() => setIsAdding(!isAdding)} 
            className="shadow-md bg-[#5A29D6] hover:bg-[#4C1D95] text-white rounded-xl py-2 px-4 font-bold cursor-pointer transition-all active:scale-[0.98]"
          >
            {isAdding ? 'Batal' : <><Plus className="w-4 h-4 mr-2" /> Tambah Santri</>}
          </Button>
        </div>
      </div>

      {/* Add Student Card as Pop-up Modal */}
      {isAdding && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <Card className="border-purple-200/50 shadow-2xl bg-white rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto relative animate-in fade-in zoom-in-95 duration-200">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2 border-b border-gray-100">
              <div>
                <CardTitle className="text-xl font-bold text-[#2E0B85]">Tambah Santri Baru</CardTitle>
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
                  {/* Photo upload */}
                  <div className="flex flex-col items-center justify-center p-4 border-2 border-dashed border-gray-200 rounded-2xl bg-gray-50/50">
                    <div className="relative w-24 h-24 rounded-full overflow-hidden border-4 border-purple-200 shadow-md mb-3 flex items-center justify-center bg-slate-200">
                      {photoPreviewUrl ? (
                        <img src={photoPreviewUrl} alt="Preview" className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-3xl font-bold text-slate-400">S</span>
                      )}
                    </div>
                    <label htmlFor="admin-student-photo" className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#5A29D6] hover:bg-[#4C1D95] text-white text-xs font-bold rounded-lg cursor-pointer transition-colors shadow-sm">
                      <Upload className="w-3.5 h-3.5" /> Pilih Foto
                    </label>
                    <input id="admin-student-photo" type="file" accept="image/png, image/jpeg" className="hidden" onChange={handleFileChange} />
                    <p className="text-[10px] text-muted-foreground mt-1.5 text-center">Rasio 1:1, JPG/PNG</p>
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
                        className="rounded-xl border-gray-200"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="className">Nama Kelas</Label>
                      <select
                        id="className"
                        className="flex h-10 w-full rounded-xl border border-input bg-white px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        value={newStudent.className}
                        onChange={(e) => setNewStudent({...newStudent, className: e.target.value})}
                        required
                      >
                        <option value="">Pilih Kelas</option>
                        <option value="KELAS A">Kelas A (Sore)</option>
                        <option value="KELAS B">Kelas B (Sore)</option>
                        <option value="KELAS C">Kelas C (Sore)</option>
                        <option value="KELAS D">Kelas D (Malam)</option>
                        <option value="KELAS E">Kelas E (Malam)</option>
                      </select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="parentName">Nama Orang Tua/Wali</Label>
                      <Input
                        id="parentName"
                        placeholder="Contoh: BAPAK AHMAD"
                        value={newStudent.parentName}
                        onChange={(e) => setNewStudent({...newStudent, parentName: e.target.value.toUpperCase()})}
                        required
                        className="rounded-xl border-gray-200"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="birthPlace">Tempat Lahir</Label>
                      <Input
                        id="birthPlace"
                        placeholder="Contoh: BEKASI"
                        value={newStudent.birthPlace}
                        onChange={(e) => setNewStudent({...newStudent, birthPlace: e.target.value.toUpperCase()})}
                        required
                        className="rounded-xl border-gray-200"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="birthDate">Tanggal Lahir</Label>
                      <Input
                        id="birthDate"
                        type="date"
                        value={newStudent.birthDate}
                        onChange={(e) => setNewStudent({...newStudent, birthDate: e.target.value})}
                        required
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
                      >
                        <option value="">Pilih Jenis Kelamin</option>
                        <option value="L">Laki-laki</option>
                        <option value="P">Perempuan</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div className="pt-4 flex justify-end gap-3 border-t border-gray-100">
                  <Button type="button" variant="outline" onClick={() => setIsAdding(false)} className="rounded-xl py-2 px-6 font-bold cursor-pointer">Batal</Button>
                  <Button type="submit" className="bg-[#5A29D6] hover:bg-[#4C1D95] text-white rounded-xl py-2 px-6 font-bold shadow-md cursor-pointer">Simpan Data Santri</Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      <Card className="shadow-soft bg-white rounded-2xl border-0 overflow-hidden">
        <div className="p-4 border-b border-gray-100 bg-white">
          <div className="flex flex-col md:flex-row gap-4 items-stretch md:items-center justify-between">
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input 
                placeholder="Cari nama atau NIS..." 
                className="pl-9 rounded-xl border-gray-200"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            
            <div className="flex flex-wrap gap-4 items-center">
              <div className="flex items-center gap-2">
                <Label className="text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap">Kelas:</Label>
                <select 
                  value={classFilter} 
                  onChange={(e) => setClassFilter(e.target.value)}
                  className="flex h-10 rounded-xl border border-gray-200 bg-background px-3 py-1.5 text-xs sm:text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5A29D6]/30 font-semibold text-slate-700"
                >
                  <option value="Semua Kelas">Semua Kelas</option>
                  <option value="KELAS A">Kelas A (Sore)</option>
                  <option value="KELAS B">Kelas B (Sore)</option>
                  <option value="KELAS C">Kelas C (Sore)</option>
                  <option value="KELAS D">Kelas D (Malam)</option>
                  <option value="KELAS E">Kelas E (Malam)</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <Label className="text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap">Status:</Label>
                <select 
                  value={statusFilter} 
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="flex h-10 rounded-xl border border-gray-200 bg-background px-3 py-1.5 text-xs sm:text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5A29D6]/30 font-semibold text-slate-700"
                >
                  <option value="Semua Status">Semua Status</option>
                  <option value="Aktif">Aktif</option>
                  <option value="Nonaktif">Nonaktif</option>
                </select>
              </div>
            </div>
          </div>
        {/* Desktop View Table */}
        {!isMobile && (
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-muted-foreground uppercase bg-muted/30">
                <tr>
                  <th className="px-6 py-4 font-bold text-[#2E0B85]">NIS</th>
                  <th className="px-6 py-4 font-bold text-[#2E0B85]">Nama Santri</th>
                  <th className="px-6 py-4 font-bold text-[#2E0B85]">Kelas</th>
                  <th className="px-6 py-4 font-bold text-[#2E0B85]">Jenis Kelamin</th>
                  <th className="px-6 py-4 font-bold text-[#2E0B85]">Wali</th>
                  <th className="px-6 py-4 font-bold text-[#2E0B85]">Status</th>
                  <th className="px-6 py-4 font-bold text-[#2E0B85] text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {students
                  .filter(t => t.name.includes(search.toUpperCase()) || t.id.includes(search))
                  .filter(t => classFilter === 'Semua Kelas' || t.className === classFilter)
                  .filter(t => {
                    if (statusFilter === 'Semua Status') return true;
                    if (statusFilter === 'Aktif') return t.isActive === true;
                    if (statusFilter === 'Nonaktif') return t.isActive === false;
                    return true;
                  })
                  .map((student) => (
                    <tr key={student.id} className="hover:bg-muted/30 transition-colors bg-white">
                      <td className="px-6 py-4 font-mono font-bold text-primary text-xs">
                        <div>{student.id}</div>
                        {student.studentUsername && (
                          <div className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-1.5 py-0.5 inline-block mt-1">
                            @{student.studentUsername}
                          </div>
                        )}
                      </td>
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
                      <td className="px-6 py-4">
                        <span className="inline-flex items-center rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
                          {getFriendlyClassName(student.className)}
                        </span>
                      </td>
                      <td className="px-6 py-4 font-semibold text-gray-700">
                        {student.gender === 'L' ? 'Laki-laki' : student.gender === 'P' ? 'Perempuan' : '-'}
                      </td>
                      <td className="px-6 py-4 font-semibold text-gray-700">{student.parentName}</td>
                      <td className="px-6 py-4">
                        {student.isActive ? (
                          <button 
                            onClick={() => handleToggleActive(student.id, student.isActive)} 
                            className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100 transition-colors cursor-pointer"
                          >
                            <CheckCircle className="w-3.5 h-3.5" /> Aktif
                          </button>
                        ) : (
                          <button 
                            onClick={() => handleToggleActive(student.id, student.isActive)} 
                            className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-bold text-red-700 hover:bg-red-100 transition-colors cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Nonaktif
                          </button>
                        )}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button 
                            variant="ghost" 
                            size="icon" 
                            title="Registrasi Wajah Biometrik" 
                            onClick={() => setEnrollingFaceStudent(student)}
                            className={enrolledFaceIds.has(student.id) ? "hover:bg-emerald-50 text-emerald-600 rounded-lg" : "hover:bg-purple-50 text-purple-600 rounded-lg"}
                          >
                            <ScanFace className="w-4 h-4" />
                          </Button>
                          <Button 
                            variant="ghost" 
                            size="icon" 
                            title="Cetak ID Card" 
                            onClick={() => setSelectedForCard(student)}
                            className="hover:bg-purple-50 rounded-lg"
                          >
                            <IdCard className="w-4 h-4 text-purple-500" />
                          </Button>
                          <Button 
                            variant="ghost" 
                            size="icon" 
                            title="Reset Password" 
                            onClick={() => setResetTarget(student)}
                            className="hover:bg-orange-50 rounded-lg"
                          >
                            <KeyRound className="w-4 h-4 text-orange-500" />
                          </Button>
                          <Button 
                            variant="ghost" 
                            size="icon" 
                            title="Edit" 
                            onClick={() => openEdit(student)}
                            className="hover:bg-blue-50 rounded-lg"
                          >
                            <Edit className="w-4 h-4 text-blue-500" />
                          </Button>
                          <Button 
                            variant="ghost" 
                            size="icon" 
                            title="Hapus" 
                            onClick={() => handleDelete(student.id)}
                            className="hover:bg-red-50 rounded-lg"
                          >
                            <Trash className="w-4 h-4 text-red-500" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                {students
                  .filter(t => t.name.includes(search.toUpperCase()) || t.id.includes(search))
                  .filter(t => classFilter === 'Semua Kelas' || t.className === classFilter)
                  .filter(t => {
                    if (statusFilter === 'Semua Status') return true;
                    if (statusFilter === 'Aktif') return t.isActive === true;
                    if (statusFilter === 'Nonaktif') return t.isActive === false;
                    return true;
                  }).length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-6 py-12 text-center text-muted-foreground font-medium bg-white rounded-b-2xl">
                      {search || classFilter !== 'Semua Kelas' || statusFilter !== 'Semua Status'
                        ? 'Tidak ada data santri yang cocok dengan filter.'
                        : 'Belum ada data santri.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Mobile View Card List */}
        {isMobile && (
          <div className="block md:hidden space-y-4 p-4 bg-slate-50/50 rounded-b-2xl">
            {students
              .filter(t => t.name.includes(search.toUpperCase()) || t.id.includes(search))
              .filter(t => classFilter === 'Semua Kelas' || t.className === classFilter)
              .filter(t => {
                if (statusFilter === 'Semua Status') return true;
                if (statusFilter === 'Aktif') return t.isActive === true;
                if (statusFilter === 'Nonaktif') return t.isActive === false;
                return true;
              }).length === 0 ? (
              <div className="py-8 text-center text-muted-foreground bg-white rounded-2xl border border-slate-100 font-medium">
                {search || classFilter !== 'Semua Kelas' || statusFilter !== 'Semua Status'
                  ? 'Tidak ada data santri yang cocok dengan filter.'
                  : 'Belum ada data santri.'}
              </div>
            ) : (
              students
                .filter(t => t.name.includes(search.toUpperCase()) || t.id.includes(search))
                .filter(t => classFilter === 'Semua Kelas' || t.className === classFilter)
                .filter(t => {
                  if (statusFilter === 'Semua Status') return true;
                  if (statusFilter === 'Aktif') return t.isActive === true;
                  if (statusFilter === 'Nonaktif') return t.isActive === false;
                  return true;
                })
                .map((student) => (
                  <div key={student.id} className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm flex flex-col gap-3">
                    <div className="flex items-center gap-3 justify-between">
                      <div className="min-w-0">
                        <h4 className="font-bold text-sm text-gray-800 truncate">{student.name}</h4>
                        <p className="text-[11px] font-mono font-bold text-[#5A29D6] mt-0.5">
                          NIS: {student.id}
                          {student.studentUsername && (
                            <span className="ml-2 text-emerald-700">• Santri: {student.studentUsername}</span>
                          )}
                        </p>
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
                        <span className="text-gray-400 font-medium">Kelas:</span>
                        <span className="inline-flex items-center rounded-full bg-blue-50 px-2.5 py-0.5 text-[10px] font-bold text-blue-700">
                          {getFriendlyClassName(student.className)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-400 font-medium">Jenis Kelamin:</span>
                        <span className="text-gray-700 font-bold">
                          {student.gender === 'L' ? 'Laki-laki' : student.gender === 'P' ? 'Perempuan' : '-'}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-400 font-medium">Wali:</span>
                        <span className="text-gray-700 font-bold">{student.parentName}</span>
                      </div>
                    </div>

                    <div className="flex gap-2 mt-2 pt-2 border-t border-slate-50 flex-wrap">
                      <Button 
                        variant="outline" 
                        size="sm" 
                        onClick={() => setEnrollingFaceStudent(student)}
                        className="flex-1 text-emerald-700 border-emerald-200 hover:bg-emerald-50 rounded-xl font-bold h-9 text-[11px] cursor-pointer"
                      >
                        <ScanFace className="w-3.5 h-3.5 mr-1" /> Wajah
                      </Button>
                      <Button 
                        variant="outline" 
                        size="sm" 
                        onClick={() => setSelectedForCard(student)}
                        className="flex-1 text-purple-600 border-purple-100 hover:bg-purple-50 rounded-xl font-bold h-9 text-[11px] cursor-pointer"
                      >
                        <IdCard className="w-3.5 h-3.5 mr-1" /> ID Card
                      </Button>
                      <Button 
                        variant="outline" 
                        size="sm" 
                        onClick={() => setResetTarget(student)}
                        className="flex-1 text-orange-600 border-orange-100 hover:bg-orange-50 rounded-xl font-bold h-9 text-[11px] cursor-pointer"
                      >
                        <KeyRound className="w-3.5 h-3.5 mr-1" /> Reset
                      </Button>
                      <Button 
                        variant="outline" 
                        size="sm" 
                        onClick={() => openEdit(student)}
                        className="flex-1 text-blue-600 border-blue-100 hover:bg-blue-50 rounded-xl font-bold h-9 text-[11px] cursor-pointer"
                      >
                        <Edit className="w-3.5 h-3.5 mr-1" /> Edit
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
        </div>
      </Card>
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
    </div>
  );
}
