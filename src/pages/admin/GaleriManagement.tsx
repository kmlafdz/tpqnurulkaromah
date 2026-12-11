import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Image as ImageIcon, Trash2, Edit3, Calendar, UploadCloud, X, Plus } from 'lucide-react';
import { db } from '@/lib/firebase';
import { doc, setDoc, updateDoc, onSnapshot, collection, deleteDoc } from 'firebase/firestore';
import { useAlertConfirm } from '@/components/AlertConfirm';

const getTodayDateString = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function GaleriManagement() {
  const { showAlert, showConfirm } = useAlertConfirm();
  const [loading, setLoading] = useState(true);
  const [galleryList, setGalleryList] = useState<any[]>([]);
  const [newGallery, setNewGallery] = useState({
    title: '',
    category: '',
    date: getTodayDateString()
  });
  const [uploadingGallery, setUploadingGallery] = useState(false);
  const [editingGalleryItem, setEditingGalleryItem] = useState<any | null>(null);
  const [savingEditGallery, setSavingEditGallery] = useState(false);

  // Dynamic Categories states
  const [categories, setCategories] = useState<string[]>([]);
  const [customCategories, setCustomCategories] = useState<any[]>([]);
  const [isCreatingCategory, setIsCreatingCategory] = useState(false);
  const [customCategoryName, setCustomCategoryName] = useState('');
  const [addingCategory, setAddingCategory] = useState(false);

  // Fetch gallery (real-time)
  useEffect(() => {
    const unsubGallery = onSnapshot(collection(db, 'gallery'), (snapshot) => {
      const list: any[] = [];
      snapshot.forEach(docSnap => {
        list.push({ id: docSnap.id, ...docSnap.data() });
      });
      setGalleryList(list.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()));
      setLoading(false);
    }, (err) => {
      console.error("Error fetching gallery:", err);
      setLoading(false);
    });

    return () => unsubGallery();
  }, []);

  // Fetch custom categories (real-time)
  useEffect(() => {
    const unsubCats = onSnapshot(collection(db, 'gallery_categories'), (snapshot) => {
      const dbCats: any[] = [];
      const dbNames: string[] = [];
      snapshot.forEach(docSnap => {
        const data = docSnap.data();
        dbCats.push({ id: docSnap.id, ...data });
        dbNames.push(data.name);
      });
      setCustomCategories(dbCats.sort((a, b) => a.name.localeCompare(b.name)));
      setCategories(dbNames);
    });

    return () => unsubCats();
  }, []);

  // Automatically select the first category if none is selected
  useEffect(() => {
    if (categories.length > 0 && !newGallery.category) {
      setNewGallery(prev => ({ ...prev, category: categories[0] }));
    }
  }, [categories, newGallery.category]);

  // Create Category Handler
  const handleCreateCategory = async () => {
    const name = customCategoryName.trim();
    if (!name) return;
    
    if (categories.some(cat => cat.toLowerCase() === name.toLowerCase())) {
      await showAlert('Peringatan', 'Kategori ini sudah ada.', 'warning');
      return;
    }

    setAddingCategory(true);
    try {
      const docId = name.toLowerCase().replace(/\s+/g, '_');
      await setDoc(doc(db, 'gallery_categories', docId), {
        name: name,
        createdAt: new Date().toISOString()
      });
      
      // Select this category automatically
      setNewGallery(prev => ({ ...prev, category: name }));
      setCustomCategoryName('');
      setIsCreatingCategory(false);
      await showAlert('Sukses', `Kategori "${name}" berhasil ditambahkan!`, 'success');
    } catch (err) {
      console.error(err);
      await showAlert('Kesalahan', 'Gagal membuat kategori baru.', 'error');
    } finally {
      setAddingCategory(false);
    }
  };

  // Delete Custom Category Handler
  const handleDeleteCustomCategory = async (catId: string, catName: string) => {
    const ok = await showConfirm(
      'Hapus Kategori',
      `Apakah Anda yakin ingin menghapus kategori "${catName}"? Foto-foto yang menggunakan kategori ini tidak akan terhapus, tetapi filternya di Landing Page mungkin terpengaruh.`,
      { confirmText: 'Ya, Hapus', isDestructive: true }
    );
    if (!ok) return;

    try {
      await deleteDoc(doc(db, 'gallery_categories', catId));
      
      // If the current newGallery category is the one deleted, reset to default
      if (newGallery.category === catName) {
        setNewGallery(prev => ({ ...prev, category: 'Kegiatan Belajar' }));
      }
      
      await showAlert('Sukses', `Kategori "${catName}" berhasil dihapus.`, 'success');
    } catch (err) {
      console.error(err);
      await showAlert('Kesalahan', 'Gagal menghapus kategori.', 'error');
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

  // File selection for new album using unified state with base64 previewUrls
  const [selectedPhotos, setSelectedPhotos] = useState<{ file: File; previewUrl: string }[]>([]);
  const [uploadProgressText, setUploadProgressText] = useState('');
  const [uploadingMoreEdit, setUploadingMoreEdit] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  // Helper to process and read selected files as base64 previews
  const processFiles = (files: File[]) => {
    const validFiles = files.filter(f => f.size <= 5 * 1024 * 1024);
    if (validFiles.length < files.length) {
      showAlert('Peringatan', 'Beberapa gambar dilewati karena melebihi 5MB.', 'warning');
    }

    validFiles.forEach(file => {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (reader.result) {
          setSelectedPhotos(prev => [
            ...prev,
            { file, previewUrl: reader.result as string }
          ]);
        }
      };
      reader.readAsDataURL(file);
    });
  };

  // Drag over handler
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (uploadingGallery) return;
    setIsDragging(true);
  };

  // Drag leave handler
  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  // Drop handler
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (uploadingGallery) return;

    const files = Array.from(e.dataTransfer.files || []);
    if (files.length === 0) return;

    const imageFiles = files.filter(f => f.type.startsWith('image/'));
    if (imageFiles.length === 0) {
      showAlert('Peringatan', 'Harap jatuhkan file gambar saja.', 'warning');
      return;
    }
    processFiles(imageFiles);
  };

  // Handle files selected for new album
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    processFiles(files);
  };

  // Remove a photo from preview selection
  const handleRemoveTempPreview = (index: number) => {
    setSelectedPhotos(prev => prev.filter((_, i) => i !== index));
  };

  // Upload Album to Cloudinary & Firestore
  const handleUploadAlbum = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGallery.title.trim()) {
      await showAlert('Peringatan', 'Harap isi judul album terlebih dahulu.', 'warning');
      return;
    }
    if (!newGallery.category) {
      await showAlert('Peringatan', 'Harap buat dan pilih kategori kegiatan terlebih dahulu.', 'warning');
      return;
    }
    if (selectedPhotos.length === 0) {
      await showAlert('Peringatan', 'Harap pilih minimal 1 foto untuk album.', 'warning');
      return;
    }

    setUploadingGallery(true);
    try {
      const uploadedUrls: string[] = [];
      for (let i = 0; i < selectedPhotos.length; i++) {
        setUploadProgressText(`Mengunggah foto ${i + 1} dari ${selectedPhotos.length}...`);
        const url = await uploadToCloudinary(selectedPhotos[i].file);
        uploadedUrls.push(url);
      }

      const fileId = `album_${Date.now()}`;
      await setDoc(doc(db, 'gallery', fileId), {
        title: newGallery.title.trim(),
        category: newGallery.category,
        date: newGallery.date,
        coverUrl: uploadedUrls[0], // first image as cover
        images: uploadedUrls,
        createdAt: new Date().toISOString()
      });

      setNewGallery({
        title: '',
        category: categories[0] || '',
        date: getTodayDateString()
      });
      setSelectedPhotos([]);
      setUploadProgressText('');
      await showAlert('Sukses', 'Album kegiatan berhasil dibuat!', 'success');
    } catch (err: any) {
      console.error(err);
      await showAlert('Kesalahan', `Gagal mengunggah foto album: ${err.message || err}`, 'error');
    } finally {
      setUploadingGallery(false);
    }
  };

  // Upload more images to existing album (Edit Modal)
  const handleUploadMoreToEdit = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0 || !editingGalleryItem) return;

    setUploadingMoreEdit(true);
    try {
      const updatedImages = [...(editingGalleryItem.images || [])];
      for (let i = 0; i < files.length; i++) {
        if (files[i].size > 5 * 1024 * 1024) continue;
        const url = await uploadToCloudinary(files[i]);
        updatedImages.push(url);
      }

      setEditingGalleryItem((prev: any) => ({
        ...prev,
        images: updatedImages,
        coverUrl: prev.coverUrl || updatedImages[0]
      }));
    } catch (err) {
      console.error(err);
      await showAlert('Kesalahan', 'Gagal mengunggah foto tambahan.', 'error');
    } finally {
      setUploadingMoreEdit(false);
      e.target.value = '';
    }
  };

  // Remove image from existing album (Edit Modal)
  const handleRemoveImageFromEdit = (imgUrl: string) => {
    if (!editingGalleryItem) return;
    const updatedImages = (editingGalleryItem.images || []).filter((url: string) => url !== imgUrl);

    // Adjust coverUrl if it was pointing to the deleted image
    let newCover = editingGalleryItem.coverUrl;
    if (newCover === imgUrl) {
      newCover = updatedImages[0] || '';
    }

    setEditingGalleryItem((prev: any) => ({
      ...prev,
      images: updatedImages,
      coverUrl: newCover
    }));
  };

  // Save Edit Album
  const handleSaveEditGallery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGalleryItem) return;
    
    const albumImages = editingGalleryItem.images || [];
    if (albumImages.length === 0) {
      await showAlert('Peringatan', 'Album harus memiliki minimal 1 foto.', 'warning');
      return;
    }

    setSavingEditGallery(true);
    try {
      await updateDoc(doc(db, 'gallery', editingGalleryItem.id), {
        title: editingGalleryItem.title.trim(),
        category: editingGalleryItem.category,
        date: editingGalleryItem.date,
        coverUrl: editingGalleryItem.coverUrl || albumImages[0],
        images: albumImages
      });
      setEditingGalleryItem(null);
      await showAlert('Sukses', 'Album kegiatan berhasil diperbarui.', 'success');
    } catch (err) {
      console.error(err);
      await showAlert('Kesalahan', 'Gagal memperbarui album kegiatan.', 'error');
    } finally {
      setSavingEditGallery(false);
    }
  };

  // Delete Album
  const handleDeleteGallery = async (itemId: string) => {
    const ok = await showConfirm(
      'Hapus Album',
      'Apakah Anda yakin ingin menghapus album ini beserta seluruh fotonya?',
      { confirmText: 'Ya, Hapus', isDestructive: true }
    );
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'gallery', itemId));
      await showAlert('Sukses', 'Album kegiatan berhasil dihapus.', 'success');
    } catch (err) {
      console.error(err);
      await showAlert('Kesalahan', 'Gagal menghapus album kegiatan.', 'error');
    }
  };

  if (loading) {
    return <div className="p-8 text-center text-muted-foreground">Memuat manajemen galeri...</div>;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-3xl font-extrabold tracking-tight text-[#2E0B85] flex items-center gap-2">
          <ImageIcon className="w-8 h-8 text-[#5A29D6]" />
          Kelola Galeri Kegiatan
        </h2>
        <p className="text-muted-foreground mt-1 font-medium">Unggah dan atur foto-foto kegiatan TPQ Nurul Karomah yang ditampilkan di Landing Page.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Left Column: Form Tambah Galeri */}
        <div className="lg:col-span-1">
          <Card className="shadow-soft bg-white rounded-3xl p-6 border-0 sticky top-6">
            <CardHeader className="px-0 pt-0 pb-4 border-b border-gray-100">
              <CardTitle className="text-lg font-bold text-[#2E0B85]">Tambah Album Baru</CardTitle>
              <CardDescription>Masukkan info album kegiatan dan pilih foto-fotonya.</CardDescription>
            </CardHeader>
            <CardContent className="px-0 pt-6 pb-0 space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="galleryTitle" className="text-xs font-bold text-slate-700">Judul Album</Label>
                <Input
                  id="galleryTitle"
                  value={newGallery.title}
                  onChange={(e) => setNewGallery({...newGallery, title: e.target.value})}
                  placeholder="Contoh: Belajar Tajwid Bersama"
                  className="rounded-xl h-10 bg-white"
                />
              </div>
              <div className="space-y-1.5">
                {!isCreatingCategory ? (
                  <>
                    <div className="flex justify-between items-center">
                      <Label htmlFor="galleryCategory" className="text-xs font-bold text-slate-700">Kategori</Label>
                      <button 
                        type="button" 
                        onClick={() => setIsCreatingCategory(true)}
                        className="text-[10px] font-black text-[#5A29D6] hover:underline cursor-pointer bg-purple-50 px-2 py-0.5 rounded-md"
                      >
                        + Buat Kategori Baru
                      </button>
                    </div>
                    <select
                      id="galleryCategory"
                      value={newGallery.category}
                      onChange={(e) => setNewGallery({...newGallery, category: e.target.value})}
                      className="w-full h-10 px-3 bg-white border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#5A29D6]"
                      disabled={categories.length === 0}
                    >
                      {categories.length === 0 ? (
                        <option value="">-- Buat Kategori Terlebih Dahulu --</option>
                      ) : (
                        categories.map((cat) => (
                          <option key={cat} value={cat}>{cat}</option>
                        ))
                      )}
                    </select>
                  </>
                ) : (
                  <>
                    <div className="flex justify-between items-center">
                      <Label htmlFor="newCategoryInput" className="text-xs font-bold text-slate-700">Kategori Baru</Label>
                      <button 
                        type="button" 
                        onClick={() => setIsCreatingCategory(false)}
                        className="text-[10px] font-black text-slate-500 hover:underline cursor-pointer bg-slate-100 px-2 py-0.5 rounded-md"
                      >
                        Pilih Kategori
                      </button>
                    </div>
                    <div className="flex gap-2">
                      <Input
                        id="newCategoryInput"
                        value={customCategoryName}
                        onChange={(e) => setCustomCategoryName(e.target.value)}
                        placeholder="Nama kategori"
                        className="rounded-xl h-10 bg-white flex-1"
                      />
                      <Button
                        type="button"
                        onClick={handleCreateCategory}
                        disabled={addingCategory}
                        className="bg-[#5A29D6] hover:bg-[#4C1D95] text-white text-xs font-bold rounded-xl h-10 px-3 shrink-0"
                      >
                        {addingCategory ? '...' : 'Tambah'}
                      </Button>
                    </div>
                  </>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="galleryDate" className="text-xs font-bold text-slate-700">Tanggal Kegiatan</Label>
                <Input
                  id="galleryDate"
                  type="date"
                  value={newGallery.date}
                  onChange={(e) => setNewGallery({...newGallery, date: e.target.value})}
                  className="rounded-xl h-10 bg-white text-sm"
                />
              </div>

              {/* Previews of selected photos */}
              {selectedPhotos.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <Label className="text-xs font-bold text-slate-700">Foto Terpilih ({selectedPhotos.length})</Label>
                  <div className="grid grid-cols-4 gap-1.5 max-h-36 overflow-y-auto border border-gray-150 rounded-xl p-2 bg-slate-50/50">
                    {selectedPhotos.map((photo, index) => (
                      <div key={index} className="aspect-square relative rounded-lg overflow-hidden border border-gray-200 bg-white group">
                        <img src={photo.previewUrl} alt="preview" className="w-full h-full object-cover" />
                        <button
                          type="button"
                          onClick={() => handleRemoveTempPreview(index)}
                          className="absolute inset-0 bg-black/40 flex items-center justify-center text-white opacity-0 group-hover:opacity-100 transition-opacity duration-150 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Progress Text */}
              {uploadProgressText && (
                <p className="text-xs font-bold text-[#5A29D6] text-center animate-pulse pt-1">{uploadProgressText}</p>
              )}

              {/* Selection and Upload buttons */}
              <div className="space-y-2 pt-2 border-t border-slate-100/50">
                <div
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition-all flex flex-col items-center justify-center gap-2 ${
                    isDragging 
                      ? 'border-[#5A29D6] bg-purple-50/50 scale-[1.01]' 
                      : 'border-slate-200 hover:border-[#5A29D6] bg-slate-50/30 hover:bg-slate-50/60'
                  }`}
                >
                  <UploadCloud className={`w-8 h-8 ${isDragging ? 'text-[#5A29D6] animate-bounce' : 'text-slate-400'} transition-all`} />
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-slate-700">
                      {isDragging ? 'Lepaskan foto di sini...' : 'Tarik & lepas foto di sini, atau klik untuk memilih'}
                    </p>
                    <p className="text-[10px] text-slate-400">Format: JPG, PNG, WEBP (Maks. 5MB per file)</p>
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept="image/*"
                    disabled={uploadingGallery}
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </div>
                
                <Button
                  type="button"
                  onClick={handleUploadAlbum}
                  disabled={uploadingGallery || selectedPhotos.length === 0 || !newGallery.category}
                  className="w-full h-11 bg-[#5A29D6] hover:bg-[#4C1D95] text-white text-sm font-bold rounded-xl shadow-md cursor-pointer transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {uploadingGallery ? 'Mengunggah...' : 'Buat Album Baru'}
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Card Kelola Kategori Kustom */}
          <Card className="shadow-soft bg-white rounded-3xl p-6 border-0 mt-6">
            <CardHeader className="px-0 pt-0 pb-4 border-b border-gray-100">
              <CardTitle className="text-sm font-bold text-[#2E0B85]">Kategori Kustom ({customCategories.length})</CardTitle>
              <CardDescription>Kelola kategori tambahan yang telah Anda buat.</CardDescription>
            </CardHeader>
            <CardContent className="px-0 pt-4 pb-0 space-y-2">
              {customCategories.length === 0 ? (
                <p className="text-xs text-slate-400 italic">Belum ada kategori kustom.</p>
              ) : (
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {customCategories.map(cat => (
                    <div key={cat.id} className="flex items-center justify-between bg-slate-50 px-3 py-2 rounded-xl border border-slate-100/50">
                      <span className="text-xs font-bold text-slate-700">{cat.name}</span>
                      <button
                        type="button"
                        onClick={() => handleDeleteCustomCategory(cat.id, cat.name)}
                        className="text-slate-400 hover:text-rose-600 transition-colors cursor-pointer p-1"
                        title="Hapus Kategori"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Daftar Galeri */}
        <div className="lg:col-span-2">
          <Card className="shadow-soft bg-white rounded-3xl p-6 border-0">
            <CardHeader className="px-0 pt-0 pb-4 border-b border-gray-100 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-lg font-bold text-[#2E0B85]">Koleksi Galeri ({galleryList.length})</CardTitle>
                <CardDescription>Daftar album kegiatan aktif yang tampil di Landing Page.</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="px-0 pt-6 pb-0">
              {galleryList.length === 0 ? (
                <div className="text-center py-12 text-slate-400 italic border border-dashed rounded-3xl bg-slate-50/50">
                  Belum ada album dalam koleksi. Menggunakan dokumentasi bawaan.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-h-[60vh] overflow-y-auto pr-1">
                  {galleryList.map((item) => (
                    <div key={item.id} className="group flex flex-col border border-slate-100 rounded-2xl overflow-hidden bg-slate-50/30 hover:bg-slate-50 hover:shadow-sm transition-all duration-200">
                      <div className="aspect-[4/3] w-full relative overflow-hidden bg-slate-100 border-b border-slate-100">
                        <img src={item.coverUrl || item.url} alt="Gallery item" className="w-full h-full object-cover" />
                        
                        {/* Photos count badge */}
                        <div className="absolute top-2 left-2 bg-black/60 backdrop-blur-sm text-white text-[9px] font-black px-2 py-0.5 rounded-md flex items-center gap-1">
                          <ImageIcon className="w-3 h-3 text-emerald-400" />
                          {(item.images?.length || 1)} Foto
                        </div>

                        <div className="absolute top-2 right-2 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                          <button
                            type="button"
                            onClick={() => setEditingGalleryItem(item)}
                            className="p-1.5 bg-white text-slate-700 hover:text-indigo-600 rounded-lg shadow-md cursor-pointer transition-colors"
                            title="Edit Info & Foto"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteGallery(item.id)}
                            className="p-1.5 bg-white text-slate-700 hover:text-rose-600 rounded-lg shadow-md cursor-pointer transition-colors"
                            title="Hapus Album"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                      <div className="p-4 space-y-1">
                        <span className="text-xs font-black text-slate-800 block truncate" title={item.title}>
                          {item.title}
                        </span>
                        <div className="flex gap-2 text-[10px] text-slate-400 font-bold items-center mt-0.5">
                          <span className="text-[#16A34A]">{item.category}</span>
                          <span>&bull;</span>
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            {item.date}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

      </div>

      {/* Modal Edit Detail Galeri */}
      {editingGalleryItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="bg-white rounded-3xl p-6 w-full max-w-md shadow-2xl space-y-4 animate-scaleUp">
            <h3 className="text-lg font-bold text-[#2E0B85] flex items-center gap-2">
              <Edit3 className="w-5 h-5 text-[#5A29D6]" />
              Edit Detail & Foto Album
            </h3>
            <form onSubmit={handleSaveEditGallery} className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="editTitle">Judul Kegiatan / Album</Label>
                <Input
                  id="editTitle"
                  value={editingGalleryItem.title}
                  onChange={(e) => setEditingGalleryItem({...editingGalleryItem, title: e.target.value})}
                  required
                  className="rounded-xl"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="editCategory">Kategori</Label>
                <select
                  id="editCategory"
                  value={editingGalleryItem.category}
                  onChange={(e) => setEditingGalleryItem({...editingGalleryItem, category: e.target.value})}
                  className="w-full h-10 px-3 bg-white border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#5A29D6]"
                  disabled={categories.length === 0}
                >
                  {categories.length === 0 ? (
                    <option value="">-- Buat Kategori Terlebih Dahulu --</option>
                  ) : (
                    categories.map((cat) => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))
                  )}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="editDate">Tanggal Kegiatan</Label>
                <Input
                  id="editDate"
                  type="date"
                  value={editingGalleryItem.date}
                  onChange={(e) => setEditingGalleryItem({...editingGalleryItem, date: e.target.value})}
                  required
                  className="rounded-xl"
                />
              </div>

              {/* Kelola Foto Album */}
              <div className="space-y-1.5 border-t border-slate-100 pt-3">
                <div className="flex justify-between items-center mb-1">
                  <Label className="text-xs font-bold text-slate-700">Foto Album ({(editingGalleryItem.images?.length || 1)})</Label>
                  <label className="text-[10px] font-black text-[#5A29D6] hover:underline cursor-pointer bg-purple-50 px-2.5 py-1 rounded-md flex items-center gap-1">
                    <Plus className="w-3.5 h-3.5" />
                    {uploadingMoreEdit ? 'Mengunggah...' : 'Tambah Foto'}
                    <input
                      type="file"
                      multiple
                      accept="image/*"
                      disabled={uploadingMoreEdit}
                      onChange={handleUploadMoreToEdit}
                      className="hidden"
                    />
                  </label>
                </div>
                
                {/* Images grid with remove action */}
                <div className="grid grid-cols-4 gap-2 max-h-40 overflow-y-auto border border-slate-100 rounded-xl p-2 bg-slate-50/30">
                  {(editingGalleryItem.images || [editingGalleryItem.url || editingGalleryItem.coverUrl]).map((imgUrl: string, idx: number) => (
                    <div key={idx} className="aspect-square relative rounded-lg overflow-hidden border border-slate-200/50 bg-white group">
                      <img src={imgUrl} alt="Album item" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => handleRemoveImageFromEdit(imgUrl)}
                        className="absolute inset-0 bg-black/60 flex items-center justify-center text-white opacity-0 group-hover:opacity-100 transition-opacity duration-150 cursor-pointer"
                        title="Hapus Foto dari Album"
                      >
                        <Trash2 className="w-4 h-4 text-red-200 hover:text-red-400" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <Button
                  type="button"
                  onClick={() => setEditingGalleryItem(null)}
                  variant="outline"
                  className="rounded-xl"
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  disabled={savingEditGallery}
                  className="bg-[#5A29D6] hover:bg-[#4C1D95] text-white rounded-xl font-bold"
                >
                  {savingEditGallery ? 'Menyimpan...' : 'Simpan Perubahan'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
