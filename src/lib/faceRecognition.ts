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
let ssdLoaded = false;
let modelLoadingPromise: Promise<void> | null = null;

/**
 * Loads face-api models from /models/ directory in public folder.
 * Uses SsdMobilenetv1 as primary high-accuracy detector with TinyFaceDetector fallback.
 */
export async function loadFaceRecognitionModels(): Promise<void> {
  if (modelsLoaded) return;
  if (modelLoadingPromise) return modelLoadingPromise;

  modelLoadingPromise = (async () => {
    try {
      const MODEL_URL = '/models';
      await Promise.all([
        faceapi.nets.ssdMobilenetv1
          .loadFromUri(MODEL_URL)
          .then(() => {
            ssdLoaded = true;
          })
          .catch(() => {
            ssdLoaded = false;
          }),
        faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
        faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
        faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
      ]);
      modelsLoaded = true;
      console.log(
        `✓ Face recognition models loaded (detector: ${ssdLoaded ? 'SSD MobileNetV1' : 'TinyFaceDetector'})`
      );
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
 * Computes L2-normalized centroid descriptor from multiple pose descriptors
 * to dramatically stabilize face matching across angles & lighting.
 */
export function computeCentroidDescriptor(descriptors: Float32Array[]): Float32Array | null {
  if (!descriptors.length) return null;
  const len = descriptors[0].length;
  const avg = new Float32Array(len);
  for (const desc of descriptors) {
    for (let i = 0; i < len; i++) {
      avg[i] += desc[i];
    }
  }
  let normSq = 0;
  for (let i = 0; i < len; i++) {
    avg[i] /= descriptors.length;
    normSq += avg[i] * avg[i];
  }
  const norm = Math.sqrt(normSq) || 1;
  for (let i = 0; i < len; i++) {
    avg[i] /= norm;
  }
  return avg;
}

/**
 * High-accuracy detector options (SSD MobileNetV1 when available, else TinyFaceDetector)
 */
export function getDetectorOptions(inputSize: number = 416, scoreThreshold: number = 0.55) {
  if (ssdLoaded) {
    return new faceapi.SsdMobilenetv1Options({
      minConfidence: scoreThreshold,
      maxResults: 12,
    });
  }
  return new faceapi.TinyFaceDetectorOptions({
    inputSize,
    scoreThreshold,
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

  const options = getDetectorOptions(416, 0.6);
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
 * using top-2 descriptor scoring + second-best candidate ambiguity margin.
 */
export async function detectAndRecognizeFaces(
  videoOrCanvas: HTMLVideoElement | HTMLCanvasElement,
  enrolledStudents: EnrolledStudentFace[],
  alreadyAttendedIds: Set<string>,
  distanceThreshold: number = 0.44, // Stricter default Euclidean distance for high accuracy
  inputSize: number = 416
): Promise<DetectedFaceResult[]> {
  await loadFaceRecognitionModels();

  const options = getDetectorOptions(inputSize, 0.55);
  const fullDetections = await faceapi
    .detectAllFaces(videoOrCanvas, options)
    .withFaceLandmarks()
    .withFaceDescriptors();

  const results: DetectedFaceResult[] = [];
  const MIN_AMBIGUITY_MARGIN = 0.05;

  for (const det of fullDetections) {
    const { box, score } = det.detection;
    const descriptor = det.descriptor;

    // Skip very small/distant/low-confidence face boxes that cause false positives
    if (box.width < 52 || box.height < 52 || score < 0.55) {
      results.push({
        box: { x: box.x, y: box.y, width: box.width, height: box.height },
        score,
        state: 'LOW_CONFIDENCE',
      });
      continue;
    }

    // Score every enrolled student using best + top-2 descriptor blend
    let bestStudent: {
      studentId: string;
      studentName: string;
      distance: number;
      similarity: number;
    } | null = null;
    let bestDist = Infinity;
    let secondBestDist = Infinity;

    for (const student of enrolledStudents) {
      if (!student.descriptors || student.descriptors.length === 0) continue;
      const dists = student.descriptors
        .map((enrolledDesc) => faceapi.euclideanDistance(descriptor, enrolledDesc))
        .sort((a, b) => a - b);

      // Blend closest sample (65%) + 2nd closest sample (35%) when >=2 samples exist
      const effectiveDist =
        dists.length >= 2 ? dists[0] * 0.65 + dists[1] * 0.35 : dists[0];

      if (effectiveDist < bestDist) {
        secondBestDist = bestDist;
        bestDist = effectiveDist;
        const similarity = Math.max(0, Math.min(100, Math.round((1 - effectiveDist) * 100)));
        bestStudent = {
          studentId: student.studentId,
          studentName: student.studentName,
          distance: effectiveDist,
          similarity,
        };
      } else if (effectiveDist < secondBestDist) {
        secondBestDist = effectiveDist;
      }
    }

    const marginOk =
      enrolledStudents.length <= 1 ||
      secondBestDist === Infinity ||
      secondBestDist - bestDist >= MIN_AMBIGUITY_MARGIN;

    let state: DetectedFaceResult['state'] = 'UNKNOWN';

    if (bestStudent && bestDist <= distanceThreshold && marginOk) {
      if (alreadyAttendedIds.has(bestStudent.studentId)) {
        state = 'ALREADY_ATTENDED';
      } else {
        state = 'RECOGNIZED';
      }
    } else if (bestStudent && bestDist <= distanceThreshold + 0.12) {
      state = 'LOW_CONFIDENCE';
    } else {
      state = 'UNKNOWN';
    }

    results.push({
      box: {
        x: box.x,
        y: box.y,
        width: box.width,
        height: box.height,
      },
      score,
      descriptor,
      match: bestStudent || undefined,
      state,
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
