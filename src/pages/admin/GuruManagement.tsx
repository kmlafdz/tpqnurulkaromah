import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Plus, Search, Edit, Trash, KeyRound, CheckCircle, XCircle, IdCard, X, Save, Camera, Loader2 } from '@/components/VadivamIcons';
import IDCard from '@/components/IDCard';
import ImageCropper from '@/components/ImageCropper';
import ModalPortal from '@/components/ModalPortal';
import { uploadFileToCloudinary } from '@/lib/cloudinaryUpload';
import { db } from '@/lib/firebase';
import { collection, onSnapshot, doc, setDoc, deleteDoc, updateDoc, runTransaction, addDoc, getDoc } from 'firebase/firestore';
import { useAlertConfirm } from '@/components/AlertConfirm';
import { useAuthStore } from '@/store/authStore';

interface Teacher {
  id: string;
  name: string;
  className: string;
  classCode: string;
  isActive: boolean;
  photoUrl?: string;
  gender?: 'L' | 'P';
}

export default function GuruManagement() {
  const { userData } = useAuthStore();
  const { showAlert, showConfirm } = useAlertConfirm();
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [search, setSearch] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [newTeacher, setNewTeacher] = useState({ name: '', className: '', gender: '', photoUrl: '' });
  const [uploadingNewPhoto, setUploadingNewPhoto] = useState(false);
  const [selectedForCard, setSelectedForCard] = useState<Teacher | null>(null);

  // Edit modal state
  const [editingTeacher, setEditingTeacher] = useState<Teacher | null>(null);
  const [editForm, setEditForm] = useState({ name: '', className: '', gender: '', photoUrl: '' });
  const [uploadingEditPhoto, setUploadingEditPhoto] = useState(false);
  const [editLoading, setEditLoading] = useState(false);
  const [cropState, setCropState] = useState<{ src: string; mode: 'edit' | 'add' } | null>(null);

  // Reset password modal state
  const [resetTarget, setResetTarget] = useState<Teacher | null>(null);
  const [newPassword, setNewPassword] = useState('1234');
  const [resetLoading, setResetLoading] = useState(false);

  useEffect(() => {
    const unsubscribe = onSnapshot(collection(db, 'teachers'), (snapshot) => {
      const data: Teacher[] = [];
      snapshot.forEach(d => {
        data.push({ id: d.id, ...d.data() } as Teacher);
      });
      data.sort((a, b) => a.id.localeCompare(b.id));
      setTeachers(data);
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

  const getClassNipPrefix = (className: string) => {
    let kk = '';
    switch (className) {
      case 'KELAS A': kk = '01'; break;
      case 'KELAS B': kk = '02'; break;
      case 'KELAS C': kk = '03'; break;
      case 'KELAS D': kk = '04'; break;
      case 'KELAS E': kk = '05'; break;
      default: kk = '01';
    }
    const yy = String(new Date().getFullYear()).slice(-2);
    return `${yy}${kk}`;
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTeacher.name || !newTeacher.className) return;

    try {
      const classLetter = newTeacher.className.replace('KELAS ', '').trim().toUpperCase();
      const prefix = getClassNipPrefix(newTeacher.className.toUpperCase());
      const counterRef = doc(db, 'counters', `nip_counter_${prefix}`);
      let newNipNum = 1;

      await runTransaction(db, async (transaction) => {
        const counterDoc = await transaction.get(counterRef);
        if (!counterDoc.exists()) {
          transaction.set(counterRef, { current: 1 });
          newNipNum = 1;
        } else {
          newNipNum = (counterDoc.data().current || 0) + 1;
          transaction.update(counterRef, { current: newNipNum });
        }
      });

      const nip = `${prefix}${newNipNum.toString().padStart(3, '0')}`;

      // 1. Save teacher info
      await setDoc(doc(db, 'teachers', nip), {
        name: newTeacher.name.toUpperCase(),
        className: newTeacher.className.toUpperCase(),
        classCode: classLetter,
        isActive: true,
        isFirstLogin: true,
        photoUrl: newTeacher.photoUrl || '',
        gender: newTeacher.gender
      });

      // 2. Save credentials
      await setDoc(doc(db, 'users', nip), {
        username: nip,
        password: '1234',
        role: 'teacher',
        isActive: true,
        isFirstLogin: true
      });

      // 3. Sync to classes collection
      await updateDoc(doc(db, 'classes', newTeacher.className.toUpperCase()), {
        teacher: newTeacher.name.toUpperCase()
      });

      // Write audit log
      const actor = userData ? `${userData.username} (Admin)` : 'kemaldev (Admin)';
      await addDoc(collection(db, 'audit_logs'), {
        action: 'ADD_TEACHER',
        user: actor,
        details: `Mendaftarkan guru baru ${newTeacher.name.toUpperCase()} (NIP: ${nip}) di ${getFriendlyClassName(newTeacher.className)}`,
        timestamp: new Date().toISOString()
      });

      setNewTeacher({ name: '', className: '', gender: '', photoUrl: '' });
      setIsAdding(false);
      await showAlert('Sukses', `Berhasil menambah guru.\nNIP (Username): ${nip}\nPassword Default: 1234`, 'success');
    } catch (error) {
      console.error('Gagal menambahkan guru:', error);
      await showAlert('Kesalahan', 'Terjadi kesalahan saat menyimpan data.', 'error');
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (!(await showConfirm('Hapus Guru', `Hapus guru "${name}" (NIP: ${id})?\n\nData login dan akun guru ini juga akan dihapus permanen.`, { isDestructive: true, confirmText: 'Ya, Hapus' }))) return;
    try {
      // Get class assignment before deleting
      const teacherDoc = await getDoc(doc(db, 'teachers', id));
      
      await deleteDoc(doc(db, 'teachers', id));
      await deleteDoc(doc(db, 'users', id));

      // Sync to classes collection: set teacher to 'BELUM ADA GURU' if it matches
      if (teacherDoc.exists()) {
        const tData = teacherDoc.data();
        const clsId = tData.className;
        const clsSnap = await getDoc(doc(db, 'classes', clsId));
        if (clsSnap.exists() && clsSnap.data().teacher === name.toUpperCase()) {
          await updateDoc(doc(db, 'classes', clsId), { teacher: 'BELUM ADA GURU' });
        }
      }

      const actor = userData ? `${userData.username} (Admin)` : 'kemaldev (Admin)';
      await addDoc(collection(db, 'audit_logs'), {
        action: 'DELETE_TEACHER',
        user: actor,
        details: `Menghapus guru ${name} (NIP: ${id})`,
        timestamp: new Date().toISOString()
      });

      await showAlert('Sukses', 'Data guru berhasil dihapus.', 'success');
    } catch (err) {
      await showAlert('Kesalahan', 'Gagal menghapus guru. Coba lagi.', 'error');
      console.error(err);
    }
  };

  const handleToggleActive = async (id: string, currentStatus: boolean) => {
    try {
      await updateDoc(doc(db, 'teachers', id), { isActive: !currentStatus });
      await updateDoc(doc(db, 'users', id), { isActive: !currentStatus });

      const teacher = teachers.find(t => t.id === id);
      const name = teacher ? teacher.name : id;
      const statusStr = !currentStatus ? 'Mengaktifkan' : 'Menonaktifkan';

      const actor = userData ? `${userData.username} (Admin)` : 'kemaldev (Admin)';
      await addDoc(collection(db, 'audit_logs'), {
        action: !currentStatus ? 'ACTIVATE_TEACHER' : 'DEACTIVATE_TEACHER',
        user: actor,
        details: `${statusStr} guru ${name} (NIP: ${id})`,
        timestamp: new Date().toISOString()
      });
    } catch (err) {
      console.error('Gagal memperbarui status aktif guru:', err);
    }
  };

  const handleSelectTeacherPhoto = async (
    file: File | undefined,
    mode: 'edit' | 'add'
  ) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      await showAlert('Format Tidak Valid', 'Harap pilih file gambar (JPG/PNG/WebP).', 'warning');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      await showAlert('Ukuran Terlalu Besar', 'Ukuran foto maksimal 10 MB.', 'warning');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCropState({ src: reader.result, mode });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCroppedTeacherPhoto = async (croppedFile: File) => {
    const mode = cropState?.mode || 'edit';
    setCropState(null);
    if (mode === 'edit') setUploadingEditPhoto(true);
    else setUploadingNewPhoto(true);
    try {
      const url = await uploadFileToCloudinary(croppedFile, 'image');
      if (mode === 'edit') {
        setEditForm((prev) => ({ ...prev, photoUrl: url }));
      } else {
        setNewTeacher((prev) => ({ ...prev, photoUrl: url }));
      }
    } catch (err: any) {
      await showAlert('Gagal Unggah Foto', err?.message || 'Tidak dapat mengunggah foto guru.', 'error');
    } finally {
      if (mode === 'edit') setUploadingEditPhoto(false);
      else setUploadingNewPhoto(false);
    }
  };

  const openEdit = (teacher: Teacher) => {
    setEditingTeacher(teacher);
    setEditForm({
      name: teacher.name,
      className: teacher.className,
      gender: teacher.gender || '',
      photoUrl: teacher.photoUrl || '',
    });
  };

  const handleEditSave = async () => {
    if (!editingTeacher || !editForm.name || !editForm.className) return;
    setEditLoading(true);
    try {
      const classLetter = editForm.className.replace('KELAS ', '').trim().toUpperCase();
      const oldClassName = editingTeacher.className.toUpperCase();
      const newClassName = editForm.className.toUpperCase();
      const newName = editForm.name.toUpperCase();

      await updateDoc(doc(db, 'teachers', editingTeacher.id), {
        name: newName,
        className: newClassName,
        classCode: classLetter,
        gender: editForm.gender,
        photoUrl: editForm.photoUrl || '',
      });

      // Sync to classes collection
      if (oldClassName !== newClassName) {
        // Reset old class teacher if it was this teacher
        const oldClsSnap = await getDoc(doc(db, 'classes', oldClassName));
        if (oldClsSnap.exists() && oldClsSnap.data().teacher === editingTeacher.name.toUpperCase()) {
          await updateDoc(doc(db, 'classes', oldClassName), { teacher: 'BELUM ADA GURU' });
        }
        // Set new class teacher
        await updateDoc(doc(db, 'classes', newClassName), { teacher: newName });
      } else if (editingTeacher.name.toUpperCase() !== newName) {
        // Update teacher name in same class
        await updateDoc(doc(db, 'classes', newClassName), { teacher: newName });
      }

      const actor = userData ? `${userData.username} (Admin)` : 'kemaldev (Admin)';
      await addDoc(collection(db, 'audit_logs'), {
        action: 'EDIT_TEACHER',
        user: actor,
        details: `Mengubah data guru ${editingTeacher.name} (NIP: ${editingTeacher.id}) menjadi ${newName} di ${getFriendlyClassName(editForm.className)}`,
        timestamp: new Date().toISOString()
      });

      setEditingTeacher(null);
      await showAlert('Sukses', 'Data guru berhasil diperbarui.', 'success');
    } catch (err) {
      await showAlert('Kesalahan', 'Gagal menyimpan perubahan.', 'error');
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
        action: 'RESET_PASSWORD',
        user: actor,
        details: `Mereset password guru ${resetTarget.name} (NIP: ${resetTarget.id})`,
        timestamp: new Date().toISOString()
      });

      await showAlert('Sukses', `Password guru "${resetTarget.name}" berhasil direset ke "${newPassword}".`, 'success');
      setResetTarget(null);
      setNewPassword('1234');
    } catch (err) {
      await showAlert('Kesalahan', 'Gagal mereset password.', 'error');
      console.error(err);
    } finally {
      setResetLoading(false);
    }
  };

  return (
    <div className="space-y-6 relative">

      {/* ─── Modal ID Card ─── */}
      {cropState && (
        <ImageCropper
          imageSrc={cropState.src}
          onCrop={handleCroppedTeacherPhoto}
          onCancel={() => setCropState(null)}
        />
      )}

      {selectedForCard && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 relative max-w-sm w-full shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            <button onClick={() => setSelectedForCard(null)} className="absolute top-4 right-4 p-2 bg-muted hover:bg-muted/80 rounded-full transition-colors cursor-pointer">
              <X className="w-5 h-5 text-muted-foreground" />
            </button>
            <h3 className="text-xl font-bold mb-4 text-center text-[#2E0B85]">Preview ID Card</h3>
            <div className="flex justify-center">
              <IDCard
                id={selectedForCard.id}
                name={selectedForCard.name}
                role="GURU"
                subText={`Kelas: ${getFriendlyClassName(selectedForCard.className)}`}
                photoUrl={selectedForCard.photoUrl}
              />
            </div>
          </div>
        </div>
      )}

      {/* ─── Modal Edit Guru ─── */}
      {editingTeacher && (
        <ModalPortal>
        <div className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 relative max-w-md w-full max-h-[90vh] overflow-y-auto shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            <button onClick={() => setEditingTeacher(null)} className="absolute top-4 right-4 p-2 bg-muted hover:bg-muted/80 rounded-full transition-colors cursor-pointer">
              <X className="w-5 h-5 text-muted-foreground" />
            </button>
            <h3 className="text-xl font-extrabold text-[#2E0B85] mb-1">Edit Data Guru</h3>
            <p className="text-sm text-muted-foreground mb-5">NIP: <span className="font-mono font-bold text-[#5A29D6]">{editingTeacher.id}</span></p>
            <div className="space-y-4">
              {/* Avatar / Foto Guru */}
              <div className="flex items-center gap-4 p-3 rounded-2xl bg-purple-50/70 border border-purple-100">
                <div className="w-16 h-16 rounded-full overflow-hidden border-2 border-[#5A29D6]/30 bg-white flex items-center justify-center shrink-0">
                  {editForm.photoUrl ? (
                    <img src={editForm.photoUrl} alt={editForm.name} className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-lg font-extrabold text-[#5A29D6]">
                      {(editForm.name || 'G').charAt(0).toUpperCase()}
                    </span>
                  )}
                </div>
                <div className="flex-1 space-y-1.5">
                  <p className="text-xs font-bold text-slate-700">Foto Profil / Avatar Guru</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#5A29D6] hover:bg-[#4C1D95] text-white text-xs font-bold cursor-pointer transition-colors">
                      {uploadingEditPhoto ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Camera className="w-3.5 h-3.5" />
                      )}
                      {uploadingEditPhoto ? 'Mengunggah...' : 'Ganti Foto'}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={uploadingEditPhoto}
                        onChange={(e) => {
                          void handleSelectTeacherPhoto(e.target.files?.[0], 'edit');
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {editForm.photoUrl && (
                      <button
                        type="button"
                        onClick={() => setEditForm((prev) => ({ ...prev, photoUrl: '' }))}
                        className="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-bold cursor-pointer"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <Label>Nama Lengkap</Label>
                <Input
                  value={editForm.name}
                  onChange={e => setEditForm({ ...editForm, name: e.target.value.toUpperCase() })}
                  placeholder="Nama lengkap guru"
                  className="rounded-xl border-gray-200"
                />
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
              <div className="flex gap-3 pt-2">
                <Button variant="outline" className="flex-1 rounded-xl cursor-pointer" onClick={() => setEditingTeacher(null)}>Batal</Button>
                <Button className="flex-1 gap-2 bg-[#5A29D6] hover:bg-[#4C1D95] text-white rounded-xl cursor-pointer" onClick={handleEditSave} disabled={editLoading || uploadingEditPhoto}>
                  <Save className="w-4 h-4" /> {editLoading ? 'Menyimpan...' : 'Simpan'}
                </Button>
              </div>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* ─── Modal Reset Password ─── */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 relative max-w-sm w-full shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            <button onClick={() => { setResetTarget(null); setNewPassword('1234'); }} className="absolute top-4 right-4 p-2 bg-muted hover:bg-muted/80 rounded-full transition-colors cursor-pointer">
              <X className="w-5 h-5 text-muted-foreground" />
            </button>
            <div className="mb-5">
              <h3 className="text-xl font-extrabold text-[#2E0B85]">Reset Password</h3>
              <p className="text-sm text-muted-foreground mt-1">Guru: <span className="font-semibold">{resetTarget.name}</span></p>
              <p className="text-sm text-muted-foreground">NIP: <span className="font-mono font-bold text-[#5A29D6]">{resetTarget.id}</span></p>
            </div>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Password Baru</Label>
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
          <h2 className="text-3xl font-extrabold tracking-tight text-[#2E0B85]">Manajemen Guru</h2>
          <p className="text-muted-foreground mt-1 font-medium">Kelola data pengajar dan akses login mereka.</p>
        </div>
        <Button 
          onClick={() => setIsAdding(!isAdding)} 
          className="shadow-md bg-[#5A29D6] hover:bg-[#4C1D95] text-white rounded-xl py-2 px-4 font-bold cursor-pointer"
        >
          {isAdding ? 'Batal' : <><Plus className="w-4 h-4 mr-2" /> Tambah Guru</>}
        </Button>
      </div>

      {/* Add Guru Card as Pop-up Modal */}
      {isAdding && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <Card className="border-purple-200/50 shadow-2xl bg-white rounded-3xl max-w-lg w-full max-h-[90vh] overflow-y-auto relative animate-in fade-in zoom-in-95 duration-200">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2 border-b border-gray-100">
              <div>
                <CardTitle className="text-xl font-bold text-[#2E0B85]">Tambah Guru Baru</CardTitle>
              </div>
              <button 
                onClick={() => setIsAdding(false)}
                className="p-2 hover:bg-slate-100 rounded-full transition-colors cursor-pointer"
              >
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </CardHeader>
            <CardContent className="pt-6">
              <form onSubmit={handleAdd} className="space-y-4">
                {/* Foto Profil Guru (Opsional) */}
                <div className="flex items-center gap-4 p-3 rounded-2xl bg-purple-50/70 border border-purple-100">
                  <div className="w-14 h-14 rounded-full overflow-hidden border-2 border-[#5A29D6]/30 bg-white flex items-center justify-center shrink-0">
                    {newTeacher.photoUrl ? (
                      <img src={newTeacher.photoUrl} alt="Foto Guru" className="w-full h-full object-cover" />
                    ) : (
                      <Camera className="w-5 h-5 text-purple-300" />
                    )}
                  </div>
                  <div className="flex-1 space-y-1">
                    <p className="text-xs font-bold text-slate-700">Foto Profil Guru (Opsional)</p>
                    <div className="flex items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#5A29D6] hover:bg-[#4C1D95] text-white text-xs font-bold cursor-pointer">
                        {uploadingNewPhoto ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
                        {uploadingNewPhoto ? 'Mengunggah...' : 'Pilih Foto'}
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          disabled={uploadingNewPhoto}
                          onChange={(e) => {
                            void handleSelectTeacherPhoto(e.target.files?.[0], 'add');
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {newTeacher.photoUrl && (
                        <button
                          type="button"
                          onClick={() => setNewTeacher((prev) => ({ ...prev, photoUrl: '' }))}
                          className="px-2.5 py-1.5 rounded-xl bg-rose-50 text-rose-600 text-xs font-bold cursor-pointer"
                        >
                          Hapus
                        </button>
                      )}
                    </div>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="name">Nama Lengkap</Label>
                  <Input
                    id="name"
                    placeholder="Contoh: BUDI SANTOSO"
                    value={newTeacher.name}
                    onChange={e => setNewTeacher({ ...newTeacher, name: e.target.value.toUpperCase() })}
                    required
                    className="rounded-xl border-gray-200"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="className">Kelas</Label>
                  <select
                    id="className"
                    className="flex h-10 w-full rounded-xl border border-input bg-white px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    value={newTeacher.className}
                    onChange={e => setNewTeacher({ ...newTeacher, className: e.target.value })}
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
                  <Label htmlFor="gender">Jenis Kelamin</Label>
                  <select
                    id="gender"
                    className="flex h-10 w-full rounded-xl border border-input bg-white px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    value={newTeacher.gender}
                    onChange={e => setNewTeacher({ ...newTeacher, gender: e.target.value })}
                    required
                  >
                    <option value="">Pilih Jenis Kelamin</option>
                    <option value="L">Laki-laki</option>
                    <option value="P">Perempuan</option>
                  </select>
                </div>
                <div className="pt-4 flex justify-end gap-3 border-t border-gray-100">
                  <Button 
                    type="button"
                    variant="outline"
                    onClick={() => setIsAdding(false)}
                    className="rounded-xl py-2 px-6 font-bold cursor-pointer"
                  >
                    Batal
                  </Button>
                  <Button 
                    type="submit"
                    className="bg-[#5A29D6] hover:bg-[#4C1D95] text-white rounded-xl py-2 px-6 font-bold shadow-md cursor-pointer"
                  >
                    Simpan
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      <Card className="shadow-soft bg-white">
        <div className="p-4 border-b">
          <div className="relative w-full max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Cari nama atau NIP..."
              className="pl-9"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs text-muted-foreground uppercase bg-muted/30">
              <tr>
                <th className="px-6 py-4 font-bold text-[#2E0B85]">NIP</th>
                <th className="px-6 py-4 font-bold text-[#2E0B85]">Nama Guru</th>
                <th className="px-6 py-4 font-bold text-[#2E0B85]">Kelas</th>
                <th className="px-6 py-4 font-bold text-[#2E0B85]">Jenis Kelamin</th>
                <th className="px-6 py-4 font-bold text-[#2E0B85]">Status</th>
                <th className="px-6 py-4 font-bold text-[#2E0B85] text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {teachers
                .filter(t => t.name.includes(search.toUpperCase()) || t.id.toLowerCase().includes(search.toLowerCase()))
                .map(teacher => (
                  <tr key={teacher.id} className="hover:bg-muted/30 transition-colors bg-white">
                    <td className="px-6 py-4 font-mono font-bold text-primary text-xs">{teacher.id}</td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        {teacher.photoUrl ? (
                          <img src={teacher.photoUrl} alt={teacher.name} className="w-9 h-9 rounded-full object-cover border-2 border-primary/20 shrink-0" />
                        ) : (
                          <div className="w-9 h-9 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-sm shrink-0">
                            {teacher.name.charAt(0)}
                          </div>
                        )}
                        <span className="font-semibold">{teacher.name}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className="inline-flex items-center rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
                        {getFriendlyClassName(teacher.className)}
                      </span>
                    </td>
                    <td className="px-6 py-4 font-semibold text-gray-700">
                      {teacher.gender === 'L' ? 'Laki-laki' : teacher.gender === 'P' ? 'Perempuan' : '-'}
                    </td>
                    <td className="px-6 py-4">
                      {teacher.isActive ? (
                        <button onClick={() => handleToggleActive(teacher.id, teacher.isActive)} className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 transition-colors">
                          <CheckCircle className="w-3.5 h-3.5" /> Aktif
                        </button>
                      ) : (
                        <button onClick={() => handleToggleActive(teacher.id, teacher.isActive)} className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700 hover:bg-red-100 transition-colors">
                          <XCircle className="w-3.5 h-3.5" /> Nonaktif
                        </button>
                      )}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Button variant="ghost" size="icon" title="ID Card" onClick={() => setSelectedForCard(teacher)} className="hover:bg-purple-50">
                          <IdCard className="w-4 h-4 text-purple-500" />
                        </Button>
                        <Button variant="ghost" size="icon" title="Reset Password" onClick={() => setResetTarget(teacher)} className="hover:bg-orange-50">
                          <KeyRound className="w-4 h-4 text-orange-500" />
                        </Button>
                        <Button variant="ghost" size="icon" title="Edit Data" onClick={() => openEdit(teacher)} className="hover:bg-blue-50">
                          <Edit className="w-4 h-4 text-blue-500" />
                        </Button>
                        <Button variant="ghost" size="icon" title="Hapus Guru" onClick={() => handleDelete(teacher.id, teacher.name)} className="hover:bg-red-50">
                          <Trash className="w-4 h-4 text-red-500" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              {teachers.filter(t => t.name.includes(search.toUpperCase()) || t.id.toLowerCase().includes(search.toLowerCase())).length === 0 && (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-muted-foreground">
                    {search ? 'Tidak ada guru yang cocok dengan pencarian.' : 'Belum ada data guru. Tambah guru baru.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
