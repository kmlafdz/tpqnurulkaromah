import React, { useState, useEffect, useRef } from 'react';
import ModalPortal from '@/components/ModalPortal';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { ZoomIn, ZoomOut, Move, Check, X } from '@/components/VadivamIcons';

interface ImageCropperProps {
  imageSrc: string;
  onCrop: (croppedFile: File) => void;
  onCancel: () => void;
}

export default function ImageCropper({ imageSrc, onCrop, onCancel }: ImageCropperProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStart = useRef({ x: 0, y: 0 });

  const CROP_SIZE = 400; // Output dimension (high resolution 1:1)

  // Load image
  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = imageSrc;
    img.onload = () => {
      setImage(img);
      setZoom(1);
      setOffset({ x: 0, y: 0 });
    };
  }, [imageSrc]);

  // Redraw canvas whenever image, zoom, or offset changes
  useEffect(() => {
    if (!image || !canvasRef.current) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Clear canvas
    ctx.clearRect(0, 0, CROP_SIZE, CROP_SIZE);

    // Calculate base scale to cover the canvas (cover fit)
    const baseScale = Math.max(CROP_SIZE / image.width, CROP_SIZE / image.height);
    const activeScale = baseScale * zoom;

    const drawnWidth = image.width * activeScale;
    const drawnHeight = image.height * activeScale;

    // Centered position + offset
    const centerX = (CROP_SIZE - drawnWidth) / 2;
    const centerY = (CROP_SIZE - drawnHeight) / 2;

    const x = centerX + offset.x;
    const y = centerY + offset.y;

    // Draw image
    ctx.drawImage(image, x, y, drawnWidth, drawnHeight);
  }, [image, zoom, offset]);

  // Constrain offset to keep the canvas covered
  const constrainOffset = (newOffset: { x: number; y: number }, currentZoom: number) => {
    if (!image) return newOffset;

    const baseScale = Math.max(CROP_SIZE / image.width, CROP_SIZE / image.height);
    const activeScale = baseScale * currentZoom;

    const drawnWidth = image.width * activeScale;
    const drawnHeight = image.height * activeScale;

    const limitX = Math.max(0, (drawnWidth - CROP_SIZE) / 2);
    const limitY = Math.max(0, (drawnHeight - CROP_SIZE) / 2);

    return {
      x: Math.max(-limitX, Math.min(limitX, newOffset.x)),
      y: Math.max(-limitY, Math.min(limitY, newOffset.y)),
    };
  };

  // Adjust offset when zoom changes to prevent transparent margins
  const handleZoomChange = (value: number[]) => {
    const newZoom = value[0];
    setZoom(newZoom);
    setOffset((prev) => constrainOffset(prev, newZoom));
  };

  // Drag handlers
  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsDragging(true);
    dragStart.current = {
      x: e.clientX - offset.x,
      y: e.clientY - offset.y,
    };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging) return;
    const rawOffset = {
      x: e.clientX - dragStart.current.x,
      y: e.clientY - dragStart.current.y,
    };
    setOffset(constrainOffset(rawOffset, zoom));
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  // Touch handlers for mobile devices
  const handleTouchStart = (e: React.TouchEvent) => {
    e.stopPropagation();
    if (e.touches.length !== 1) return;
    setIsDragging(true);
    dragStart.current = {
      x: e.touches[0].clientX - offset.x,
      y: e.touches[0].clientY - offset.y,
    };
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    e.stopPropagation();
    if (!isDragging || e.touches.length !== 1) return;
    const rawOffset = {
      x: e.touches[0].clientX - dragStart.current.x,
      y: e.touches[0].clientY - dragStart.current.y,
    };
    setOffset(constrainOffset(rawOffset, zoom));
  };

  const handleCrop = () => {
    if (!canvasRef.current) return;

    canvasRef.current.toBlob(
      (blob) => {
        if (blob) {
          const croppedFile = new File([blob], 'profile_cropped.jpg', {
            type: 'image/jpeg',
            lastModified: Date.now(),
          });
          onCrop(croppedFile);
        }
      },
      'image/jpeg',
      0.9
    );
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-[999] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <Card className="max-w-md w-full bg-white rounded-2xl shadow-2xl border-0 overflow-hidden">
        <CardHeader className="bg-primary text-white pb-4">
          <CardTitle className="text-xl font-bold flex items-center gap-2">
            <Move className="w-5 h-5" /> Potong Foto Profil
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-6 flex flex-col items-center gap-6">
          {/* Cropping area with circular mask overlay */}
          <div
            ref={containerRef}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleMouseUp}
            className="w-[280px] h-[280px] rounded-full overflow-hidden border-4 border-primary/20 relative shadow-inner cursor-move bg-slate-100 flex items-center justify-center select-none touch-none"
          >
            <canvas
              ref={canvasRef}
              width={CROP_SIZE}
              height={CROP_SIZE}
              className="w-full h-full object-cover"
            />
            {/* Guide overlay */}
            <div className="absolute inset-0 pointer-events-none border border-white/30 rounded-full" />
          </div>

          <p className="text-xs text-muted-foreground text-center">
            Geser gambar untuk menyesuaikan posisi. Gunakan slider di bawah untuk memperbesar.
          </p>

          {/* Zoom controls */}
          <div className="w-full flex items-center gap-3 px-4">
            <ZoomOut className="w-4 h-4 text-muted-foreground" />
            <input
              type="range"
              min={1}
              max={3}
              step={0.01}
              value={zoom}
              onChange={(e) => handleZoomChange([parseFloat(e.target.value)])}
              className="flex-1 h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-primary"
            />
            <ZoomIn className="w-4 h-4 text-muted-foreground" />
          </div>
        </CardContent>
        <CardFooter className="bg-slate-50 px-6 py-4 flex justify-between gap-4 border-t">
          <Button variant="outline" onClick={onCancel} className="rounded-xl flex-1 gap-2">
            <X className="w-4 h-4" /> Batal
          </Button>
          <Button onClick={handleCrop} className="rounded-xl flex-1 gap-2 shadow-md">
            <Check className="w-4 h-4" /> Selesai
          </Button>
        </CardFooter>
      </Card>
    </div>
    </ModalPortal>
  );
}
