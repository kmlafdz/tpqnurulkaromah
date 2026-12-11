import * as faceapi from '@vladmandic/face-api';

export interface EnrolledStudentFace {
  studentId: string;
  studentName: string;
  className: string;
  descriptors: Float32Array[];
}

export interface DetectedFaceResult {
  box: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  score: number;
  descriptor?: Float32Array;
  match?: {
    studentId: string;
    studentName: string;
    distance: number;
    similarity: number;
  };
  state: 'DETECTED' | 'RECOGNIZED' | 'UNKNOWN' | 'LOW_CONFIDENCE' | 'ALREADY_ATTENDED';
}

export interface FaceQualityCheck {
  isValid: boolean;
  score: number;
  boxWidth: number;
  boxHeight: number;
  pose: 'FRONT' | 'LEFT' | 'RIGHT' | 'UNKNOWN';
  yawOffset?: number;
  reason?: string;
}

// Global model load state
let modelsLoaded = false;
let modelLoadingPromise: Promise<void> | null = null;

/**
 * Loads face-api models from /models/ directory in public folder
 */
export async function loadFaceRecognitionModels(): Promise<void> {
  if (modelsLoaded) return;
  if (modelLoadingPromise) return modelLoadingPromise;

  modelLoadingPromise = (async () => {
    try {
      const MODEL_URL = '/models';
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
        faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
        faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
      ]);
      modelsLoaded = true;
      console.log('✓ Face recognition models loaded successfully from /models');
    } catch (error) {
      modelLoadingPromise = null;
      console.error('Failed to load face recognition models:', error);
      throw new Error('Gagal memuat model pengenalan wajah. Pastikan file model tersedia di /models.');
    }
  })();

  return modelLoadingPromise;
}

export function areModelsLoaded(): boolean {
  return modelsLoaded;
}

/**
 * Standard detector options for TinyFaceDetector (lightweight & fast)
 */
export function getDetectorOptions(inputSize: number = 320, scoreThreshold: number = 0.5) {
  return new faceapi.TinyFaceDetectorOptions({
    inputSize,
    scoreThreshold
  });
}

/**
 * Validates quality of a face during enrollment (size, alignment, angle)
 */
export function evaluateFaceQuality(
  detection: faceapi.WithFaceLandmarks<{ detection: faceapi.FaceDetection }, faceapi.FaceLandmarks68>
): FaceQualityCheck {
  const { box, score } = detection.detection;
  const landmarks = detection.landmarks;

  // Minimum bounding box dimensions
  if (box.width < 70 || box.height < 70) {
    return {
      isValid: false,
      score,
      boxWidth: box.width,
      boxHeight: box.height,
      pose: 'UNKNOWN',
      yawOffset: 0,
      reason: 'Wajah terlalu jauh atau terlalu kecil. Dekatkan wajah ke kamera.'
    };
  }

  if (score < 0.6) {
    return {
      isValid: false,
      score,
      boxWidth: box.width,
      boxHeight: box.height,
      pose: 'UNKNOWN',
      yawOffset: 0,
      reason: 'Tingkat keyakinan deteksi rendah. Pastikan pencahayaan cukup terang.'
    };
  }

  // Estimate yaw from landmarks (nose tip vs eye midpoint)
  const nose = landmarks.getNose();
  const leftEye = landmarks.getLeftEye();
  const rightEye = landmarks.getRightEye();

  const noseTip = nose[3] || nose[0];
  const leftEyeCenter = leftEye[0];
  const rightEyeCenter = rightEye[3];

  const eyeMidX = (leftEyeCenter.x + rightEyeCenter.x) / 2;
  const eyeDistance = Math.abs(rightEyeCenter.x - leftEyeCenter.x);
  const yawOffset = (noseTip.x - eyeMidX) / (eyeDistance || 1);

  // Comfortable yaw ranges:
  // - FRONT: close to center (|yawOffset| <= 0.08)
  // - LEFT: turned to subject's left (yawOffset > 0.08)
  // - RIGHT: turned to subject's right (yawOffset < -0.08)
  let pose: 'FRONT' | 'LEFT' | 'RIGHT' | 'UNKNOWN' = 'FRONT';
  if (yawOffset < -0.08) {
    if (yawOffset < -0.42) {
      return {
        isValid: false,
        score,
        boxWidth: box.width,
        boxHeight: box.height,
        pose: 'RIGHT',
        yawOffset,
        reason: 'Menoleh terlalu jauh ke kanan. Cukup miring sedikit saja.'
      };
    }
    pose = 'RIGHT';
  } else if (yawOffset > 0.08) {
    if (yawOffset > 0.42) {
      return {
        isValid: false,
        score,
        boxWidth: box.width,
        boxHeight: box.height,
        pose: 'LEFT',
        yawOffset,
        reason: 'Menoleh terlalu jauh ke kiri. Cukup miring sedikit saja.'
      };
    }
    pose = 'LEFT';
  } else {
    pose = 'FRONT';
  }

  return {
    isValid: true,
    score,
    boxWidth: box.width,
    boxHeight: box.height,
    pose,
    yawOffset
  };
}

/**
 * Detects a single face for enrollment and returns its descriptor
 */
export async function detectSingleFaceForEnrollment(
  videoOrCanvas: HTMLVideoElement | HTMLCanvasElement
): Promise<{
  detection: faceapi.WithFaceDescriptor<faceapi.WithFaceLandmarks<{ detection: faceapi.FaceDetection }, faceapi.FaceLandmarks68>> | null;
  quality: FaceQualityCheck | null;
}> {
  await loadFaceRecognitionModels();

  const options = getDetectorOptions(416, 0.5);
  const result = await faceapi
    .detectSingleFace(videoOrCanvas, options)
    .withFaceLandmarks()
    .withFaceDescriptor();

  if (!result) {
    return { detection: null, quality: null };
  }

  const quality = evaluateFaceQuality(result);
  return { detection: result, quality };
}

/**
 * Detects multiple faces in frame and matches against enrolled students in class
 */
export async function detectAndRecognizeFaces(
  videoOrCanvas: HTMLVideoElement | HTMLCanvasElement,
  enrolledStudents: EnrolledStudentFace[],
  alreadyAttendedIds: Set<string>,
  distanceThreshold: number = 0.50, // default 0.50 Euclidean distance
  inputSize: number = 320
): Promise<DetectedFaceResult[]> {
  await loadFaceRecognitionModels();

  const options = getDetectorOptions(inputSize, 0.45);
  const fullDetections = await faceapi
    .detectAllFaces(videoOrCanvas, options)
    .withFaceLandmarks()
    .withFaceDescriptors();

  const results: DetectedFaceResult[] = [];

  for (const det of fullDetections) {
    const { box, score } = det.detection;
    const descriptor = det.descriptor;

    let bestMatch: {
      studentId: string;
      studentName: string;
      distance: number;
      similarity: number;
    } | null = null;

    let minDistance = Infinity;

    // Compare with enrolled students of the selected class
    for (const student of enrolledStudents) {
      for (const enrolledDesc of student.descriptors) {
        const dist = faceapi.euclideanDistance(descriptor, enrolledDesc);
        if (dist < minDistance) {
          minDistance = dist;
          // Calculate similarity score percentage (0-100%)
          // For normalized 128-D vectors, distance 0.0 => 100%, 0.4 => 80%, 0.5 => 75%, 0.8 => 20%
          const similarity = Math.max(0, Math.min(100, Math.round((1 - (dist / 1.0)) * 100)));
          bestMatch = {
            studentId: student.studentId,
            studentName: student.studentName,
            distance: dist,
            similarity
          };
        }
      }
    }

    let state: DetectedFaceResult['state'] = 'DETECTED';

    if (bestMatch && minDistance <= distanceThreshold) {
      if (alreadyAttendedIds.has(bestMatch.studentId)) {
        state = 'ALREADY_ATTENDED';
      } else {
        state = 'RECOGNIZED';
      }
    } else {
      if (minDistance <= distanceThreshold + 0.15) {
        state = 'LOW_CONFIDENCE';
      } else {
        state = 'UNKNOWN';
      }
    }

    results.push({
      box: {
        x: box.x,
        y: box.y,
        width: box.width,
        height: box.height
      },
      score,
      descriptor,
      match: bestMatch || undefined,
      state
    });
  }

  return results;
}

/**
 * Converts Float32Array[] to string[] for Firestore storage.
 * Each descriptor is JSON-serialized to avoid Firestore's "nested arrays" limitation.
 */
export function descriptorsToStrings(descriptors: Float32Array[]): string[] {
  return descriptors.map(d => JSON.stringify(Array.from(d)));
}

/**
 * Converts stored string[] from Firestore back to Float32Array[].
 * Supports both new string[] format and legacy number[][] format for backward compat.
 */
export function stringsToDescriptors(stored: string[] | number[][]): Float32Array[] {
  return stored.map((item: string | number[]) => {
    if (typeof item === 'string') {
      return new Float32Array(JSON.parse(item));
    }
    // Legacy: item is already number[]
    return new Float32Array(item);
  });
}

/**
 * @deprecated Use descriptorsToStrings() instead.
 * Kept for reference — Firestore does NOT support nested arrays (number[][]).
 */
export function descriptorsToNumbers(descriptors: Float32Array[]): number[][] {
  return descriptors.map(d => Array.from(d));
}

/**
 * @deprecated Use stringsToDescriptors() instead.
 */
export function numbersToDescriptors(arrays: number[][]): Float32Array[] {
  return arrays.map(arr => new Float32Array(arr));
}
