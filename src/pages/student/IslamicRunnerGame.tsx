import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import * as THREE from 'three';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuthStore } from '@/store/authStore';
import {
  DIFFICULTY_META,
  QuizShuffleBag,
  type GameDifficulty,
  type ShuffledQuestion,
} from '@/lib/islamicQuizBank';
import {
  buildCharacter3D,
  DEFAULT_CHARACTER_CONFIG,
  type StudentCharacterConfig,
} from '@/lib/game/character3D';
import {
  GameBgmPlayer,
  loadStudentCharacter,
  playGameSfx,
  speakGameVoice,
  stopAllGameBgm,
  stopGameVoice,
  submitGameScore,
} from '@/lib/game/gameScores';
import {
  ArrowLeft,
  Award,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Sparkles,
  Volume2,
} from '@/components/VadivamIcons';

type BoosterKind = 'life' | 'slow' | 'double' | 'shield' | 'magnet';

interface BoosterSpec {
  kind: BoosterKind;
  label: string;
  emoji: string;
  color: number;
  emissive: number;
}

const BOOSTER_SPECS: BoosterSpec[] = [
  { kind: 'life', label: '+1 Nyawa', emoji: '❤️', color: 0xf43f5e, emissive: 0xbe123c },
  { kind: 'slow', label: 'Slow Speed', emoji: '🐢', color: 0x38bdf8, emissive: 0x0284c7 },
  { kind: 'double', label: '2× Poin', emoji: '⚡', color: 0xfacc15, emissive: 0xd97706 },
  { kind: 'shield', label: 'Perisai', emoji: '🛡️', color: 0x22d3ee, emissive: 0x0891b2 },
  { kind: 'magnet', label: 'Magnet', emoji: '🧲', color: 0xe879f9, emissive: 0xa21caf },
];

// Wider 3-lane track so 3D answer boards never overlap visually
const LANE_X = [-2.85, 0, 2.85] as const;
const LANE_LETTERS = ['A', 'B', 'C'] as const;
const GATE_COLORS = [0x4f46e5, 0x7c3aed, 0x0d9488] as const;
const GATE_HEX_STR = ['#4338CA', '#6D28D9', '#0F766E'] as const;

interface GateWave {
  group: THREE.Group;
  textures: THREE.CanvasTexture[];
  materials: THREE.Material[];
  z: number;
  question: ShuffledQuestion;
  resolved: boolean;
}

interface PickupEntity {
  mesh: THREE.Group;
  lane: number;
  z: number;
  kind: BoosterKind | 'star';
  collected: boolean;
}

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
}

interface HudState {
  score: number;
  lives: number;
  combo: number;
  maxCombo: number;
  correctCount: number;
  slowSec: number;
  doubleSec: number;
  magnetSec: number;
  hasShield: boolean;
  activeLane: number;
  timePhase: 'Siang' | 'Sore' | 'Malam' | 'Pagi';
  activeQuestion: ShuffledQuestion | null;
  bannerFeedback: { text: string; tone: 'good' | 'bad' | 'info' } | null;
  isGameOver: boolean;
}

/**
 * Generates a crisp, high-contrast 3D signboard texture for each answer gate.
 * Mounted directly on the 3D gate arch so the 3 lane answers stay completely separate.
 */
function createAnswerBoardTexture(
  letter: string,
  answerText: string,
  bgHex: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Rounded dark backing + colored board
  const r = 28;
  ctx.clearRect(0, 0, 512, 256);

  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.roundRect(6, 6, 500, 244, r);
  ctx.fill();

  ctx.fillStyle = bgHex;
  ctx.beginPath();
  ctx.roundRect(14, 14, 484, 228, r - 6);
  ctx.fill();

  // Bright crisp border
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.roundRect(14, 14, 484, 228, r - 6);
  ctx.stroke();

  // Letter badge pill at top center
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.roundRect(206, 26, 100, 48, 16);
  ctx.fill();

  ctx.fillStyle = bgHex;
  ctx.font = '900 34px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(letter, 256, 51);

  // Word-wrap answer text into max 2 clean lines
  const words = answerText.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';
  const fontSize = answerText.length > 22 ? 32 : answerText.length > 14 ? 38 : 44;
  ctx.font = `900 ${fontSize}px system-ui, -apple-system, sans-serif`;

  for (const w of words) {
    const test = current ? `${current} ${w}` : w;
    if (ctx.measureText(test).width > 436 && current) {
      lines.push(current);
      current = w;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);

  const displayLines = lines.slice(0, 2);
  if (lines.length > 2) {
    displayLines[1] = `${displayLines[1].slice(0, 18)}…`;
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 6;

  if (displayLines.length === 1) {
    ctx.fillText(displayLines[0], 256, 158);
  } else {
    ctx.fillText(displayLines[0], 256, 132);
    ctx.fillText(displayLines[1], 256, 186);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/**
 * Builds a stylized 3D residential house with pitched roof, door, fence, and glowing windows.
 */
function buildHouseProp(
  side: -1 | 1,
  wallHex: number,
  roofHex: number,
  windowMat: THREE.MeshStandardMaterial
): THREE.Group {
  const house = new THREE.Group();

  const wallMat = new THREE.MeshStandardMaterial({ color: wallHex, roughness: 0.78 });
  const roofMat = new THREE.MeshStandardMaterial({ color: roofHex, roughness: 0.7 });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.8 });
  const fenceMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.7 });

  // Main house body
  const body = new THREE.Mesh(new THREE.BoxGeometry(4.4, 3.3, 4.8), wallMat);
  body.position.y = 1.65;
  body.castShadow = true;
  body.receiveShadow = true;
  house.add(body);

  // Pyramid pitched roof
  const roof = new THREE.Mesh(new THREE.ConeGeometry(3.65, 2.0, 4), roofMat);
  roof.position.y = 4.25;
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  house.add(roof);

  // Front face points toward the road (-side on X axis)
  const faceX = -side * 2.22;

  const door = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.55, 0.95), doorMat);
  door.position.set(faceX, 0.78, 0);
  house.add(door);

  // Two glowing windows facing the road
  [-1.35, 1.35].forEach((zOff) => {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.85, 0.85), windowMat);
    win.position.set(faceX, 1.95, zOff);
    house.add(win);
  });

  // Low front yard fence
  const fence = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.65, 5.4), fenceMat);
  fence.position.set(-side * 3.1, 0.32, 0);
  house.add(fence);

  return house;
}

export default function IslamicRunnerGame() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { userData } = useAuthStore();

  const rawDiff = searchParams.get('difficulty') as GameDifficulty | null;
  const difficulty: GameDifficulty =
    rawDiff === 'mudah' || rawDiff === 'sedang' || rawDiff === 'sulit' ? rawDiff : 'mudah';
  const diffMeta = DIFFICULTY_META[difficulty];

  const studentNis = userData?.studentId || userData?.username || '';
  const studentName = userData?.displayName || userData?.username || 'Santri';

  const [className, setClassName] = useState('');
  const [charConfig, setCharConfig] = useState<StudentCharacterConfig>(DEFAULT_CHARACTER_CONFIG);
  const [readyToRun, setReadyToRun] = useState(false);
  const [paused, setPaused] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const [muted, setMuted] = useState(false);
  const [runKey, setRunKey] = useState(0);
  const [damageFlash, setDamageFlash] = useState(false);
  const [saveResult, setSaveResult] = useState<{
    saving: boolean;
    newAllTime: boolean;
    newMonthly: boolean;
    bestAllTime: number;
    bestMonthly: number;
  } | null>(null);

  const [hud, setHud] = useState<HudState>({
    score: 0,
    lives: 3,
    combo: 0,
    maxCombo: 0,
    correctCount: 0,
    slowSec: 0,
    doubleSec: 0,
    magnetSec: 0,
    hasShield: false,
    activeLane: 1,
    timePhase: 'Siang',
    activeQuestion: null,
    bannerFeedback: null,
    isGameOver: false,
  });

  const [showSwipeHint, setShowSwipeHint] = useState(true);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const bgmRef = useRef<GameBgmPlayer | null>(null);
  const pausedRef = useRef(false);
  const gameOverRef = useRef(false);
  const mutedRef = useRef(false);
  const targetLaneRef = useRef<number>(1);
  const swipeStartRef = useRef<{ x: number; y: number; consumed: boolean } | null>(null);
  const feedbackTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    pausedRef.current = paused || confirmExit;
    gameOverRef.current = hud.isGameOver;
    if (bgmRef.current) {
      if (paused || confirmExit || hud.isGameOver) bgmRef.current.stop();
      else bgmRef.current.start(mutedRef.current);
    }
  }, [paused, confirmExit, hud.isGameOver]);

  useEffect(() => {
    mutedRef.current = muted;
    bgmRef.current?.setMuted(muted);
    if (muted) stopGameVoice();
  }, [muted]);

  // Load student class & 3D character config
  useEffect(() => {
    let active = true;
    Promise.all([
      loadStudentCharacter(studentNis),
      studentNis
        ? getDoc(doc(db, 'students', studentNis))
            .then((s) => (s.exists() ? String(s.data()?.className || '') : ''))
            .catch(() => '')
        : Promise.resolve(''),
    ]).then(([cfg, cls]) => {
      if (!active) return;
      setCharConfig(cfg);
      setClassName(cls);
      setReadyToRun(true);
    });
    return () => {
      active = false;
    };
  }, [studentNis]);

  // Hide swipe hint after 4s
  useEffect(() => {
    setShowSwipeHint(true);
    const t = window.setTimeout(() => setShowSwipeHint(false), 4500);
    return () => window.clearTimeout(t);
  }, [runKey]);

  const shiftLane = useCallback((delta: -1 | 1) => {
    if (pausedRef.current) return;
    const prev = targetLaneRef.current;
    const next = Math.max(0, Math.min(2, prev + delta));
    if (next !== prev) {
      targetLaneRef.current = next;
      playGameSfx('swipe', mutedRef.current);
      setShowSwipeHint(false);
      setHud((h) => ({ ...h, activeLane: next }));
    }
    // Ensure BGM starts on first user gesture if game is actively running
    if (!pausedRef.current && !gameOverRef.current) {
      bgmRef.current?.start(mutedRef.current);
    }
  }, []);

  // Desktop keyboard controls
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        shiftLane(-1);
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        shiftLane(1);
      } else if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
        setPaused((p) => !p);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shiftLane]);

  // Mobile swipe-only controls
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const t = e.touches[0];
    if (!t) return;
    swipeStartRef.current = { x: t.clientX, y: t.clientY, consumed: false };
    if (!pausedRef.current && !gameOverRef.current) {
      bgmRef.current?.start(mutedRef.current);
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const st = swipeStartRef.current;
    if (!st || st.consumed) return;
    const t = e.touches[0];
    if (!t) return;
    const dx = t.clientX - st.x;
    const dy = t.clientY - st.y;
    if (Math.abs(dx) >= 28 && Math.abs(dx) > Math.abs(dy) * 0.9) {
      st.consumed = true;
      shiftLane(dx < 0 ? -1 : 1);
    }
  };

  const handleTouchEnd = () => {
    swipeStartRef.current = null;
  };

  // Main Three.js Neighborhood Runner Engine
  useEffect(() => {
    if (!readyToRun || !mountRef.current) return;
    const container = mountRef.current;

    targetLaneRef.current = 1;
    setPaused(false);
    setSaveResult(null);
    setDamageFlash(false);

    const bgm = new GameBgmPlayer();
    bgmRef.current = bgm;
    bgm.start(mutedRef.current);

    const bag = new QuizShuffleBag(difficulty);

    // ── Three.js Setup (Daytime Start -> Dynamic Day-Night Cycle) ────────────
    const scene = new THREE.Scene();
    const skyColor = new THREE.Color(0x7dd3fc);
    const fogColor = new THREE.Color(0xbae6fd);
    scene.background = skyColor;
    const fog = new THREE.FogExp2(fogColor.getHex(), 0.0095);
    scene.fog = fog;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const camera = new THREE.PerspectiveCamera(56, width / height, 0.1, 180);
    camera.position.set(0, 4.7, 7.6);
    camera.lookAt(0, 1.8, -14);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Dynamic Lighting (neutral ground bounce so character skin stays natural)
    const hemiLight = new THREE.HemisphereLight(0xf0f9ff, 0xe2e8f0, 1.05);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfffbeb, 1.45);
    sunLight.position.set(14, 24, 12);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 512;
    sunLight.shadow.mapSize.height = 512;
    scene.add(sunLight);

    // Soft player night fill light (ramps up at night so character & path stay clear)
    const playerGlowLight = new THREE.PointLight(0xfef08a, 0, 18);
    playerGlowLight.position.set(0, 3.8, 2.5);
    scene.add(playerGlowLight);

    // Celestial Bodies (Sun, Moon, Night Stars)
    const sunMesh = new THREE.Mesh(
      new THREE.SphereGeometry(4.2, 20, 20),
      new THREE.MeshBasicMaterial({ color: 0xfef08a })
    );
    scene.add(sunMesh);

    const moonMesh = new THREE.Mesh(
      new THREE.SphereGeometry(3.1, 18, 18),
      new THREE.MeshBasicMaterial({ color: 0xe2e8f0 })
    );
    scene.add(moonMesh);

    const skyStarsGeo = new THREE.BufferGeometry();
    const starPositions = new Float32Array(140 * 3);
    for (let i = 0; i < 140; i++) {
      starPositions[i * 3] = (Math.random() - 0.5) * 120;
      starPositions[i * 3 + 1] = 14 + Math.random() * 34;
      starPositions[i * 3 + 2] = -35 - Math.random() * 95;
    }
    skyStarsGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const skyStarsMat = new THREE.PointsMaterial({
      color: 0xfef9c3,
      size: 0.42,
      transparent: true,
      opacity: 0,
    });
    const skyStars = new THREE.Points(skyStarsGeo, skyStarsMat);
    scene.add(skyStars);

    // ── Residential Road, Sidewalks & Lawns ──────────────────────────────────
    const roadMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.88 });
    const road = new THREE.Mesh(new THREE.PlaneGeometry(9.8, 200), roadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0, -75);
    road.receiveShadow = true;
    scene.add(road);

    const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.8 });
    const leftWalk = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.22, 200), sidewalkMat);
    leftWalk.position.set(-5.65, 0.11, -75);
    leftWalk.receiveShadow = true;
    scene.add(leftWalk);

    const rightWalk = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.22, 200), sidewalkMat);
    rightWalk.position.set(5.65, 0.11, -75);
    rightWalk.receiveShadow = true;
    scene.add(rightWalk);

    const grassMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.92 });
    const leftGrass = new THREE.Mesh(new THREE.PlaneGeometry(46, 200), grassMat);
    leftGrass.rotation.x = -Math.PI / 2;
    leftGrass.position.set(-29.4, -0.02, -75);
    scene.add(leftGrass);

    const rightGrass = new THREE.Mesh(new THREE.PlaneGeometry(46, 200), grassMat);
    rightGrass.rotation.x = -Math.PI / 2;
    rightGrass.position.set(29.4, -0.02, -75);
    scene.add(rightGrass);

    // Scrolling white road lane dashes
    const dashMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    const dashGeo = new THREE.PlaneGeometry(0.16, 2.4);
    const dashes: THREE.Mesh[] = [];
    for (let i = 0; i < 24; i++) {
      [-1.425, 1.425].forEach((x) => {
        const dash = new THREE.Mesh(dashGeo, dashMat);
        dash.rotation.x = -Math.PI / 2;
        dash.position.set(x, 0.02, 10 - i * 7);
        scene.add(dash);
        dashes.push(dash);
      });
    }

    // Shared materials that glow warmly at dusk/night
    const houseWindowMat = new THREE.MeshStandardMaterial({
      color: 0x93c5fd,
      emissive: 0xfde047,
      emissiveIntensity: 0.05,
      roughness: 0.25,
    });
    const lampBulbMat = new THREE.MeshStandardMaterial({
      color: 0xfef9c3,
      emissive: 0xfbbf24,
      emissiveIntensity: 0.1,
      roughness: 0.2,
    });

    const houseWalls = [0xfff7ed, 0xeff6ff, 0xecfdf5, 0xfef3c7, 0xfdf2f8, 0xf1f5f9];
    const houseRoofs = [0xc2410c, 0x9a3412, 0x334155, 0xb45309, 0x7c2d12, 0x475569];
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.78 });
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.45, roughness: 0.5 });

    // Scrolling Neighborhood Blocks (Houses + Trees + Street Lamps)
    const neighborhoodBlocks: THREE.Group[] = [];
    const blockSpacing = 12;
    const blockCount = 14;

    for (let i = 0; i < blockCount; i++) {
      [-1, 1].forEach((side) => {
        const block = new THREE.Group();
        const paletteIdx = (i + (side === 1 ? 2 : 0)) % houseWalls.length;

        // House
        const house = buildHouseProp(
          side as -1 | 1,
          houseWalls[paletteIdx],
          houseRoofs[paletteIdx],
          houseWindowMat
        );
        house.position.set(side * 10.2, 0, 0);
        block.add(house);

        // Yard Tree next to house
        const tree = new THREE.Group();
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 1.7, 8), trunkMat);
        trunk.position.y = 0.85;
        tree.add(trunk);
        const foliage = new THREE.Mesh(new THREE.SphereGeometry(1.05, 10, 10), leafMat);
        foliage.position.y = 2.3;
        tree.add(foliage);
        tree.position.set(side * 7.6, 0, 4.4);
        block.add(tree);

        // Sidewalk Street Lamp
        const lamp = new THREE.Group();
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 4.2, 8), poleMat);
        pole.position.y = 2.1;
        lamp.add(pole);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.08, 0.08), poleMat);
        arm.position.set(-side * 0.42, 4.15, 0);
        lamp.add(arm);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10), lampBulbMat);
        bulb.position.set(-side * 0.82, 4.02, 0);
        lamp.add(bulb);
        lamp.position.set(side * 5.7, 0.2, -3.5);
        block.add(lamp);

        block.position.set(0, 0, 10 - i * blockSpacing);
        scene.add(block);
        neighborhoodBlocks.push(block);
      });
    }

    // ── Player Character 3D ──────────────────────────────────────────────────
    const character = buildCharacter3D(charConfig);
    character.group.rotation.y = Math.PI;
    character.group.position.set(0, 0, 0);
    scene.add(character.group);

    // ── Dynamic Entities (Gates, Boosters, Stars, Particles) ─────────────────
    const gateWaves: GateWave[] = [];
    const pickups: PickupEntity[] = [];
    const particles: Particle[] = [];

    const pillarGeo = new THREE.CylinderGeometry(0.11, 0.13, 3.0, 10);
    const boardGeo = new THREE.PlaneGeometry(2.58, 1.29);
    const boardBackGeo = new THREE.BoxGeometry(2.64, 1.35, 0.14);
    const panelGeo = new THREE.PlaneGeometry(2.35, 2.65);
    const starGeo = new THREE.OctahedronGeometry(0.36, 0);
    const starMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.55,
      metalness: 0.4,
      roughness: 0.2,
    });
    const particleGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);

    const spawnBurst = (pos: THREE.Vector3, hexColor: number, count = 14) => {
      const mat = new THREE.MeshBasicMaterial({ color: hexColor });
      for (let i = 0; i < count; i++) {
        const m = new THREE.Mesh(particleGeo, mat);
        m.position.copy(pos);
        scene.add(m);
        particles.push({
          mesh: m,
          vel: new THREE.Vector3(
            (Math.random() - 0.5) * 6,
            2.2 + Math.random() * 4.5,
            (Math.random() - 0.5) * 5
          ),
          life: 0.55 + Math.random() * 0.25,
        });
      }
    };

    const spawnPickupsBeforeWave = (waveZ: number) => {
      const starLane = Math.floor(Math.random() * 3);
      for (let i = 0; i < 3; i++) {
        const g = new THREE.Group();
        const mesh = new THREE.Mesh(starGeo, starMat);
        g.add(mesh);
        g.position.set(LANE_X[starLane], 1.15, waveZ + 18 + i * 4.2);
        scene.add(g);
        pickups.push({
          mesh: g,
          lane: starLane,
          z: g.position.z,
          kind: 'star',
          collected: false,
        });
      }

      if (Math.random() < 0.7) {
        const boosterLane = (starLane + 1 + Math.floor(Math.random() * 2)) % 3;
        const spec = BOOSTER_SPECS[Math.floor(Math.random() * BOOSTER_SPECS.length)];
        const g = new THREE.Group();
        const coreMat = new THREE.MeshStandardMaterial({
          color: spec.color,
          emissive: spec.emissive,
          emissiveIntensity: 0.65,
          roughness: 0.2,
          metalness: 0.3,
        });
        const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 1), coreMat);
        g.add(core);

        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(0.62, 0.055, 8, 20),
          new THREE.MeshBasicMaterial({ color: spec.color })
        );
        ring.rotation.x = Math.PI / 2;
        g.add(ring);

        g.position.set(LANE_X[boosterLane], 1.25, waveZ + 26);
        scene.add(g);
        pickups.push({
          mesh: g,
          lane: boosterLane,
          z: g.position.z,
          kind: spec.kind,
          collected: false,
        });
      }
    };

    const spawnGateWave = (zPos: number) => {
      const q = bag.next();
      const waveGroup = new THREE.Group();
      waveGroup.position.z = zPos;

      const waveTextures: THREE.CanvasTexture[] = [];
      const waveMaterials: THREE.Material[] = [];

      for (let lane = 0; lane < 3; lane++) {
        const lx = LANE_X[lane];
        const gateCol = GATE_COLORS[lane];
        const frameMat = new THREE.MeshStandardMaterial({
          color: gateCol,
          emissive: gateCol,
          emissiveIntensity: 0.3,
          roughness: 0.35,
          metalness: 0.2,
        });
        const panelMat = new THREE.MeshBasicMaterial({
          color: gateCol,
          transparent: true,
          opacity: 0.18,
          side: THREE.DoubleSide,
        });
        const boardTex = createAnswerBoardTexture(
          LANE_LETTERS[lane],
          q.options[lane],
          GATE_HEX_STR[lane]
        );
        const boardFaceMat = new THREE.MeshBasicMaterial({
          map: boardTex,
          transparent: true,
        });

        waveTextures.push(boardTex);
        waveMaterials.push(frameMat, panelMat, boardFaceMat);

        const leftPillar = new THREE.Mesh(pillarGeo, frameMat);
        leftPillar.position.set(lx - 1.2, 1.5, 0);
        waveGroup.add(leftPillar);

        const rightPillar = new THREE.Mesh(pillarGeo, frameMat);
        rightPillar.position.set(lx + 1.2, 1.5, 0);
        waveGroup.add(rightPillar);

        // Translucent energy gate
        const panel = new THREE.Mesh(panelGeo, panelMat);
        panel.position.set(lx, 1.4, 0);
        waveGroup.add(panel);

        // Crisp non-overlapping 3D signboard mounted above the arch
        const boardBacking = new THREE.Mesh(boardBackGeo, frameMat);
        boardBacking.position.set(lx, 3.55, 0);
        waveGroup.add(boardBacking);

        const boardFront = new THREE.Mesh(boardGeo, boardFaceMat);
        boardFront.position.set(lx, 3.55, 0.08);
        waveGroup.add(boardFront);
      }

      scene.add(waveGroup);
      gateWaves.push({
        group: waveGroup,
        textures: waveTextures,
        materials: waveMaterials,
        z: zPos,
        question: q,
        resolved: false,
      });

      spawnPickupsBeforeWave(zPos);
    };

    // Generous initial spacing so player has plenty of time to read & swipe
    spawnGateWave(-68);
    spawnGateWave(-68 - diffMeta.gateSpacing);

    // ── Day-Night Color Palettes ─────────────────────────────────────────────
    const colDaySky = new THREE.Color(0x7dd3fc);
    const colSunsetSky = new THREE.Color(0xf97316);
    const colNightSky = new THREE.Color(0x0f172a);
    const colDawnSky = new THREE.Color(0xf472b6);

    const colDayFog = new THREE.Color(0xbae6fd);
    const colSunsetFog = new THREE.Color(0xfdba74);
    const colNightFog = new THREE.Color(0x1e1b4b);
    const colDawnFog = new THREE.Color(0xfbcfe8);

    const colDaySun = new THREE.Color(0xfffbeb);
    const colSunsetSun = new THREE.Color(0xfb923c);
    const colNightMoon = new THREE.Color(0x93c5fd);

    const tmpSky = new THREE.Color();
    const tmpFog = new THREE.Color();
    const tmpLight = new THREE.Color();

    // ── Mutable Run State ────────────────────────────────────────────────────
    let score = 0;
    let lives = 3;
    let combo = 0;
    let maxCombo = 0;
    let correctCount = 0;
    let currentSpeed = diffMeta.baseSpeed;
    let slowTimer = 0;
    let doubleTimer = 0;
    let magnetTimer = 0;
    let hasShield = false;
    let celebrateTimer = 0;
    let hurtTimer = 0;
    let shakeTimer = 0;
    let isGameOver = false;
    let playerX = 0;
    let dayCycle = 0.08; // Start in bright morning/daylight
    let currentPhase: HudState['timePhase'] = 'Siang';

    const showFeedback = (text: string, tone: 'good' | 'bad' | 'info') => {
      setHud((prev) => ({ ...prev, bannerFeedback: { text, tone } }));
      if (feedbackTimeoutRef.current) window.clearTimeout(feedbackTimeoutRef.current);
      feedbackTimeoutRef.current = window.setTimeout(() => {
        setHud((prev) => ({ ...prev, bannerFeedback: null }));
      }, 1500);
    };

    const syncHud = (activeQ: ShuffledQuestion | null) => {
      setHud((prev) => ({
        ...prev,
        score: Math.floor(score),
        lives,
        combo,
        maxCombo,
        correctCount,
        slowSec: Math.ceil(slowTimer),
        doubleSec: Math.ceil(doubleTimer),
        magnetSec: Math.ceil(magnetTimer),
        hasShield,
        activeLane: targetLaneRef.current,
        timePhase: currentPhase,
        activeQuestion: activeQ,
        isGameOver,
      }));
    };

    syncHud(gateWaves[0]?.question || null);

    // ── Resize Handler ───────────────────────────────────────────────────────
    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // ── Animation Loop ───────────────────────────────────────────────────────
    let rafId = 0;
    let lastTime = performance.now();
    let hudSyncAccum = 0;

    const triggerGameOver = () => {
      isGameOver = true;
      gameOverRef.current = true;
      bgm.stop();
      stopAllGameBgm();
      playGameSfx('gameover', mutedRef.current);
      speakGameVoice('gameover', mutedRef.current);
      syncHud(null);
      if (studentNis) {
        setSaveResult({
          saving: true,
          newAllTime: false,
          newMonthly: false,
          bestAllTime: Math.floor(score),
          bestMonthly: Math.floor(score),
        });
        submitGameScore({
          gameId: 'lari-islami',
          studentId: studentNis,
          studentName,
          className,
          difficulty,
          score: Math.floor(score),
          correctCount,
          maxCombo,
          characterConfig: charConfig,
        })
          .then((res) => {
            setSaveResult({ saving: false, ...res });
          })
          .catch(() => {
            setSaveResult(null);
          });
      }
    };

    const updateDayNight = (dt: number) => {
      // Complete full Siang -> Sore -> Malam -> Pagi cycle every ~58 seconds
      dayCycle = (dayCycle + dt / 58) % 1;

      let nightFactor = 0;
      if (dayCycle < 0.34) {
        // Siang Cerah
        currentPhase = 'Siang';
        tmpSky.copy(colDaySky);
        tmpFog.copy(colDayFog);
        tmpLight.copy(colDaySun);
        nightFactor = 0;
      } else if (dayCycle < 0.48) {
        // Siang -> Sore (Golden Hour)
        currentPhase = 'Sore';
        const t = (dayCycle - 0.34) / 0.14;
        tmpSky.lerpColors(colDaySky, colSunsetSky, t);
        tmpFog.lerpColors(colDayFog, colSunsetFog, t);
        tmpLight.lerpColors(colDaySun, colSunsetSun, t);
        nightFactor = t * 0.45;
      } else if (dayCycle < 0.58) {
        // Sore -> Malam
        currentPhase = 'Malam';
        const t = (dayCycle - 0.48) / 0.1;
        tmpSky.lerpColors(colSunsetSky, colNightSky, t);
        tmpFog.lerpColors(colSunsetFog, colNightFog, t);
        tmpLight.lerpColors(colSunsetSun, colNightMoon, t);
        nightFactor = 0.45 + t * 0.55;
      } else if (dayCycle < 0.84) {
        // Malam Tenang
        currentPhase = 'Malam';
        tmpSky.copy(colNightSky);
        tmpFog.copy(colNightFog);
        tmpLight.copy(colNightMoon);
        nightFactor = 1;
      } else if (dayCycle < 0.92) {
        // Malam -> Fajar
        currentPhase = 'Pagi';
        const t = (dayCycle - 0.84) / 0.08;
        tmpSky.lerpColors(colNightSky, colDawnSky, t);
        tmpFog.lerpColors(colNightFog, colDawnFog, t);
        tmpLight.lerpColors(colNightMoon, colSunsetSun, t);
        nightFactor = 1 - t * 0.65;
      } else {
        // Fajar -> Siang
        currentPhase = 'Pagi';
        const t = (dayCycle - 0.92) / 0.08;
        tmpSky.lerpColors(colDawnSky, colDaySky, t);
        tmpFog.lerpColors(colDawnFog, colDayFog, t);
        tmpLight.lerpColors(colSunsetSun, colDaySun, t);
        nightFactor = 0.35 * (1 - t);
      }

      skyColor.copy(tmpSky);
      fog.color.copy(tmpFog);
      sunLight.color.copy(tmpLight);
      sunLight.intensity = 1.45 - nightFactor * 0.85;
      hemiLight.intensity = 1.15 - nightFactor * 0.55;
      playerGlowLight.intensity = nightFactor * 2.1;

      // Windows & street lamps glow warmly at dusk/night
      houseWindowMat.emissiveIntensity = 0.04 + nightFactor * 1.15;
      lampBulbMat.emissiveIntensity = 0.08 + nightFactor * 1.45;
      skyStarsMat.opacity = Math.max(0, (nightFactor - 0.35) / 0.65);

      // Orbit Sun & Moon across the distant horizon
      const sunAngle = (dayCycle - 0.18) * Math.PI * 2;
      sunMesh.position.set(Math.cos(sunAngle) * 42, Math.sin(sunAngle) * 30 + 6, -98);
      sunMesh.visible = sunMesh.position.y > -4;

      const moonAngle = sunAngle + Math.PI;
      moonMesh.position.set(Math.cos(moonAngle) * 42, Math.sin(moonAngle) * 30 + 6, -98);
      moonMesh.visible = moonMesh.position.y > -4;
    };

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const rawDt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (pausedRef.current || isGameOver) {
        renderer.render(scene, camera);
        return;
      }

      const dt = rawDt;
      updateDayNight(dt);

      if (slowTimer > 0) slowTimer = Math.max(0, slowTimer - dt);
      if (doubleTimer > 0) doubleTimer = Math.max(0, doubleTimer - dt);
      if (magnetTimer > 0) magnetTimer = Math.max(0, magnetTimer - dt);
      if (celebrateTimer > 0) celebrateTimer = Math.max(0, celebrateTimer - dt);
      if (hurtTimer > 0) hurtTimer = Math.max(0, hurtTimer - dt);
      if (shakeTimer > 0) shakeTimer = Math.max(0, shakeTimer - dt);

      const effectiveSpeed = slowTimer > 0 ? currentSpeed * 0.55 : currentSpeed;
      const moveDz = effectiveSpeed * dt;

      score += moveDz * 0.4 * (doubleTimer > 0 ? 2 : 1);

      // Smooth lane X interpolation & banking
      const targetX = LANE_X[targetLaneRef.current];
      const dx = targetX - playerX;
      playerX += dx * Math.min(1, dt * 15);
      character.group.position.x = playerX;
      playerGlowLight.position.x = playerX;

      const bankAngle = Math.max(-0.32, Math.min(0.32, -dx * 0.16));
      character.updateAnimation(dt, {
        mode: 'run',
        speedFactor: effectiveSpeed / 13,
        bankAngle,
        celebrateTimer,
        hurtTimer,
        hasShield,
      });

      // Scroll dashes & residential neighborhood blocks
      for (const d of dashes) {
        d.position.z += moveDz;
        if (d.position.z > 12) d.position.z -= 24 * 7;
      }
      for (const b of neighborhoodBlocks) {
        b.position.z += moveDz;
        if (b.position.z > 16) b.position.z -= blockCount * blockSpacing;
      }

      // Move pickups & check collisions
      for (let i = pickups.length - 1; i >= 0; i--) {
        const pk = pickups[i];
        pk.z += moveDz;
        pk.mesh.position.z = pk.z;
        pk.mesh.rotation.y += dt * 3.2;
        pk.mesh.position.y = 1.2 + Math.sin(now * 0.005 + i) * 0.16;

        if (pk.kind === 'star' && magnetTimer > 0 && pk.z > -20 && pk.z < 2.2) {
          pk.mesh.position.x += (playerX - pk.mesh.position.x) * Math.min(1, dt * 12);
          pk.z += dt * 10;
          pk.mesh.position.z = pk.z;
        }

        if (
          !pk.collected &&
          Math.abs(pk.z) < 1.35 &&
          Math.abs(pk.mesh.position.x - playerX) < 1.25
        ) {
          pk.collected = true;
          scene.remove(pk.mesh);

          if (pk.kind === 'star') {
            const pts = 25 * (doubleTimer > 0 ? 2 : 1);
            score += pts;
            playGameSfx('star', mutedRef.current);
            spawnBurst(new THREE.Vector3(playerX, 1.3, 0), 0xfacc15, 7);
          } else {
            playGameSfx('booster', mutedRef.current);
            speakGameVoice('runner_booster', mutedRef.current);
            const spec = BOOSTER_SPECS.find((b) => b.kind === pk.kind)!;
            spawnBurst(new THREE.Vector3(playerX, 1.4, 0), spec.color, 14);
            if (pk.kind === 'life') {
              if (lives < 3) {
                lives += 1;
                showFeedback('❤️ +1 Nyawa Dipulihkan!', 'good');
              } else {
                score += 150;
                showFeedback('❤️ Nyawa Penuh! +150 Bonus Poin', 'good');
              }
            } else if (pk.kind === 'slow') {
              slowTimer = 8;
              showFeedback('🐢 Slow Speed Aktif (8 dtk)', 'info');
            } else if (pk.kind === 'double') {
              doubleTimer = 10;
              showFeedback('⚡ 2× Poin Aktif (10 dtk)', 'info');
            } else if (pk.kind === 'shield') {
              hasShield = true;
              showFeedback('🛡️ Perisai Aktif! Melindungi 1× Salah', 'info');
            } else if (pk.kind === 'magnet') {
              magnetTimer = 8;
              showFeedback('🧲 Magnet Bintang Aktif (8 dtk)', 'info');
            }
          }
          pickups.splice(i, 1);
          continue;
        }

        if (pk.z > 10) {
          scene.remove(pk.mesh);
          pickups.splice(i, 1);
        }
      }

      // Move Answer Gate Waves & evaluate collision
      for (let i = gateWaves.length - 1; i >= 0; i--) {
        const wave = gateWaves[i];
        wave.z += moveDz;
        wave.group.position.z = wave.z;

        if (!wave.resolved && wave.z >= -0.35) {
          wave.resolved = true;
          const chosenLane = targetLaneRef.current;
          const isCorrect = chosenLane === wave.question.correctIndex;

          if (isCorrect) {
            combo += 1;
            maxCombo = Math.max(maxCombo, combo);
            correctCount += 1;
            const gained = Math.round(
              (100 + Math.min(combo * 20, 200)) *
                diffMeta.multiplier *
                (doubleTimer > 0 ? 2 : 1)
            );
            score += gained;
            currentSpeed = Math.min(diffMeta.maxSpeed, currentSpeed + diffMeta.speedStep);
            celebrateTimer = 0.6;
            playGameSfx('correct', mutedRef.current);
            speakGameVoice('runner_correct', mutedRef.current);
            spawnBurst(new THREE.Vector3(playerX, 1.6, 0), 0x10b981, 18);
            showFeedback(`Benar! +${gained} Poin (Combo ×${combo})`, 'good');
          } else if (hasShield) {
            hasShield = false;
            shakeTimer = 0.25;
            playGameSfx('shield', mutedRef.current);
            speakGameVoice('runner_shield', mutedRef.current);
            spawnBurst(new THREE.Vector3(playerX, 1.4, 0), 0x22d3ee, 16);
            showFeedback(
              `🛡️ Perisai Menahan! Jawaban: ${wave.question.options[wave.question.correctIndex]}`,
              'info'
            );
          } else {
            lives -= 1;
            combo = 0;
            hurtTimer = 0.55;
            shakeTimer = 0.4;
            playGameSfx('wrong', mutedRef.current);
            if (lives > 0) speakGameVoice('runner_wrong', mutedRef.current);
            spawnBurst(new THREE.Vector3(playerX, 1.4, 0), 0xf43f5e, 16);
            setDamageFlash(true);
            window.setTimeout(() => setDamageFlash(false), 320);
            showFeedback(
              `Kurang Tepat! Jawaban: ${wave.question.options[wave.question.correctIndex]}`,
              'bad'
            );
            if (lives <= 0) {
              triggerGameOver();
              return;
            }
          }
        }

        if (wave.z > 12) {
          scene.remove(wave.group);
          wave.textures.forEach((t) => t.dispose());
          wave.materials.forEach((m) => m.dispose());
          gateWaves.splice(i, 1);
          const furthestZ = gateWaves.reduce((min, g) => Math.min(min, g.z), -30);
          spawnGateWave(furthestZ - diffMeta.gateSpacing);
        }
      }

      // Particles update
      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.life -= dt;
        pt.vel.y -= 12 * dt;
        pt.mesh.position.addScaledVector(pt.vel, dt);
        pt.mesh.rotation.x += dt * 6;
        pt.mesh.rotation.y += dt * 6;
        if (pt.life <= 0) {
          scene.remove(pt.mesh);
          particles.splice(i, 1);
        }
      }

      // Camera smooth follow + shake
      const shakeX = shakeTimer > 0 ? (Math.random() - 0.5) * 0.45 : 0;
      const shakeY = shakeTimer > 0 ? (Math.random() - 0.5) * 0.35 : 0;
      camera.position.x += (playerX * 0.32 - camera.position.x) * Math.min(1, dt * 8) + shakeX;
      camera.position.y = 4.7 + shakeY;
      camera.lookAt(playerX * 0.2, 1.85, -14);

      renderer.render(scene, camera);

      hudSyncAccum += dt;
      if (hudSyncAccum >= 0.085) {
        hudSyncAccum = 0;
        const upcoming = gateWaves.find((w) => !w.resolved) || null;
        syncHud(upcoming?.question || null);
      }
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      bgm.stop();
      stopAllGameBgm();
      stopGameVoice();
      window.removeEventListener('resize', onResize);
      if (feedbackTimeoutRef.current) window.clearTimeout(feedbackTimeoutRef.current);
      gateWaves.forEach((w) => {
        w.textures.forEach((t) => t.dispose());
        w.materials.forEach((m) => m.dispose());
      });
      character.dispose();
      renderer.dispose();
    };
  }, [readyToRun, difficulty, runKey, charConfig, className, studentNis, studentName, diffMeta]);

  const handleRestart = () => {
    setHud({
      score: 0,
      lives: 3,
      combo: 0,
      maxCombo: 0,
      correctCount: 0,
      slowSec: 0,
      doubleSec: 0,
      magnetSec: 0,
      hasShield: false,
      activeLane: 1,
      timePhase: 'Siang',
      activeQuestion: null,
      bannerFeedback: null,
      isGameOver: false,
    });
    setRunKey((k) => k + 1);
  };

  return (
    <div
      className="relative w-full h-full bg-[#0F172A] overflow-hidden select-none touch-none"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      {/* 3D WebGL Canvas */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Red Damage Flash Overlay */}
      {damageFlash && (
        <div className="pointer-events-none absolute inset-0 bg-rose-500/35 z-20 transition-opacity" />
      )}

      {/* TOP HUD */}
      <div className="absolute top-0 inset-x-0 z-30 pt-notch px-3 sm:px-5 pb-2 pointer-events-none">
        <div className="max-w-2xl mx-auto space-y-2">
          {/* Bar 1: Controls, Lives, Score */}
          <div className="flex items-center justify-between gap-2 pointer-events-auto">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  if (hud.isGameOver) navigate('/santri/game');
                  else setConfirmExit(true);
                }}
                className="w-9 h-9 rounded-xl bg-slate-900/65 border border-white/15 text-white flex items-center justify-center backdrop-blur-md active:scale-95 cursor-pointer"
                title="Keluar ke Portal Game"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                className="w-9 h-9 rounded-xl bg-slate-900/65 border border-white/15 text-white flex items-center justify-center backdrop-blur-md active:scale-95 cursor-pointer"
                title="Jeda"
              >
                {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                className={`w-9 h-9 rounded-xl border flex items-center justify-center backdrop-blur-md active:scale-95 cursor-pointer ${
                  muted
                    ? 'bg-rose-500/50 border-rose-300/40 text-rose-100'
                    : 'bg-slate-900/65 border-white/15 text-white'
                }`}
                title={muted ? 'Nyalakan Musik & Suara' : 'Matikan Musik & Suara'}
              >
                <Volume2 className={`w-4 h-4 ${muted ? 'opacity-45' : ''}`} />
              </button>
            </div>

            {/* Hearts + Day/Night Indicator */}
            <div className="flex items-center gap-1.5 bg-slate-900/65 border border-white/15 px-3 py-1.5 rounded-2xl backdrop-blur-md">
              <span className="text-xs mr-0.5" title={`Waktu: ${hud.timePhase}`}>
                {hud.timePhase === 'Siang'
                  ? '☀️'
                  : hud.timePhase === 'Sore'
                  ? '🌅'
                  : hud.timePhase === 'Malam'
                  ? '🌙'
                  : '🌤️'}
              </span>
              {[0, 1, 2].map((idx) => (
                <span
                  key={idx}
                  className={`text-base transition-transform ${
                    idx < hud.lives ? 'scale-100' : 'scale-75 opacity-25 grayscale'
                  }`}
                >
                  ❤️
                </span>
              ))}
              {hud.hasShield && (
                <span className="ml-0.5 inline-flex items-center text-cyan-300 text-xs font-black">
                  <Shield className="w-3.5 h-3.5" />
                </span>
              )}
            </div>

            {/* Score & Combo */}
            <div className="bg-slate-900/65 border border-white/15 px-3 py-1 rounded-2xl backdrop-blur-md text-right min-w-[86px]">
              <p className="text-[10px] font-bold text-purple-200 uppercase leading-none">
                {hud.combo > 1 ? `Combo ×${hud.combo}` : diffMeta.label}
              </p>
              <p className="text-base font-black text-amber-300 leading-tight tabular-nums">
                {hud.score.toLocaleString('id-ID')}
              </p>
            </div>
          </div>

          {/* Active Boosters Strip */}
          {(hud.slowSec > 0 || hud.doubleSec > 0 || hud.magnetSec > 0 || hud.hasShield) && (
            <div className="flex items-center justify-center gap-1.5 flex-wrap">
              {hud.slowSec > 0 && (
                <span className="text-[11px] font-black px-2.5 py-0.5 rounded-full bg-sky-500/90 text-white shadow">
                  🐢 Slow {hud.slowSec}d
                </span>
              )}
              {hud.doubleSec > 0 && (
                <span className="text-[11px] font-black px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 shadow">
                  ⚡ 2× Poin {hud.doubleSec}d
                </span>
              )}
              {hud.magnetSec > 0 && (
                <span className="text-[11px] font-black px-2.5 py-0.5 rounded-full bg-fuchsia-500/90 text-white shadow">
                  🧲 Magnet {hud.magnetSec}d
                </span>
              )}
              {hud.hasShield && (
                <span className="text-[11px] font-black px-2.5 py-0.5 rounded-full bg-cyan-400 text-slate-950 shadow">
                  🛡️ Perisai Siap
                </span>
              )}
            </div>
          )}

          {/* Question Card (with active lane highlight — clean & zero overlap) */}
          {hud.activeQuestion && !hud.isGameOver && (
            <div className="bg-white/95 backdrop-blur-md rounded-2xl p-3 shadow-xl border border-slate-200/90">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-purple-100 text-[#5A29D6]">
                  {hud.activeQuestion.topic} • {hud.activeQuestion.gradeRange}
                </span>
                <span className="text-[10px] font-bold text-slate-400">
                  Benar: {hud.correctCount}
                </span>
              </div>
              <p className="text-xs sm:text-sm font-black text-slate-900 leading-snug">
                {hud.activeQuestion.question}
              </p>
              <div className="grid grid-cols-3 gap-1.5 mt-2">
                {hud.activeQuestion.options.map((opt, idx) => {
                  const isCurrentLane = hud.activeLane === idx;
                  const baseTone =
                    idx === 0
                      ? isCurrentLane
                        ? 'bg-indigo-600 border-indigo-700 text-white ring-2 ring-indigo-300'
                        : 'bg-indigo-50 border-indigo-200 text-indigo-900'
                      : idx === 1
                      ? isCurrentLane
                        ? 'bg-violet-600 border-violet-700 text-white ring-2 ring-violet-300'
                        : 'bg-violet-50 border-violet-200 text-violet-900'
                      : isCurrentLane
                      ? 'bg-teal-600 border-teal-700 text-white ring-2 ring-teal-300'
                      : 'bg-teal-50 border-teal-200 text-teal-900';

                  return (
                    <div
                      key={idx}
                      className={`rounded-xl px-2 py-1.5 text-center border text-[10px] sm:text-xs font-extrabold leading-tight transition-all ${baseTone}`}
                    >
                      <span className="inline-block font-black mr-1">{LANE_LETTERS[idx]}.</span>
                      {opt}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Feedback Toast */}
          {hud.bannerFeedback && (
            <div className="flex justify-center">
              <div
                className={`px-3.5 py-1.5 rounded-full text-xs font-black shadow-lg border ${
                  hud.bannerFeedback.tone === 'good'
                    ? 'bg-emerald-500 text-white border-emerald-300'
                    : hud.bannerFeedback.tone === 'bad'
                    ? 'bg-rose-600 text-white border-rose-300'
                    : 'bg-sky-500 text-white border-sky-200'
                }`}
              >
                {hud.bannerFeedback.text}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Swipe Hint (auto hides) */}
      {showSwipeHint && !hud.isGameOver && !paused && (
        <div className="pointer-events-none absolute bottom-8 inset-x-0 z-20 flex justify-center px-4">
          <div className="bg-slate-900/75 border border-white/15 backdrop-blur-md text-white text-xs font-bold px-4 py-2 rounded-full shadow-lg animate-pulse">
            👈 Geser Kiri / Kanan untuk pindah jalur 👉
          </div>
        </div>
      )}

      {/* Pause Modal */}
      {paused && !hud.isGameOver && (
        <div className="absolute inset-0 z-40 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 w-full max-w-xs text-center shadow-2xl space-y-4">
            <h2 className="text-xl font-black text-slate-900">Game Dijeda</h2>
            <p className="text-xs text-slate-500">
              Skor sementara:{' '}
              <strong className="text-[#5A29D6]">{hud.score.toLocaleString('id-ID')}</strong>
            </p>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setPaused(false)}
                className="w-full py-3 rounded-2xl bg-[#5A29D6] text-white font-black text-sm shadow-lg shadow-purple-500/25 active:scale-95 cursor-pointer flex items-center justify-center gap-2"
              >
                <Play className="w-4 h-4" /> Lanjutkan
              </button>
              <button
                type="button"
                onClick={handleRestart}
                className="w-full py-2.5 rounded-2xl bg-purple-50 text-[#5A29D6] font-bold text-xs active:scale-95 cursor-pointer flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" /> Ulangi dari Awal
              </button>
              <button
                type="button"
                onClick={() => {
                  setPaused(false);
                  setConfirmExit(true);
                }}
                className="w-full py-2.5 rounded-2xl bg-slate-100 text-slate-600 font-bold text-xs active:scale-95 cursor-pointer"
              >
                Kembali ke Portal Game
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Exit Confirmation Modal */}
      {confirmExit && !hud.isGameOver && (
        <div className="absolute inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 w-full max-w-xs text-center shadow-2xl space-y-4">
            <h2 className="text-lg font-black text-slate-900">Keluar dari Permainan?</h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              Skor saat ini ({hud.score.toLocaleString('id-ID')} poin) tidak akan tersimpan jika
              kamu keluar sekarang.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setConfirmExit(false)}
                className="py-2.5 rounded-2xl bg-slate-100 text-slate-700 font-extrabold text-xs active:scale-95 cursor-pointer"
              >
                Lanjut Main
              </button>
              <button
                type="button"
                onClick={() => {
                  stopAllGameBgm();
                  stopGameVoice();
                  navigate('/santri/game');
                }}
                className="py-2.5 rounded-2xl bg-rose-600 text-white font-extrabold text-xs active:scale-95 cursor-pointer"
              >
                Ya, Keluar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Game Over Modal */}
      {hud.isGameOver && (
        <div className="absolute inset-0 z-40 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 w-full max-w-sm text-center shadow-2xl space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white flex items-center justify-center shadow-lg">
              <Award className="w-8 h-8" />
            </div>

            <div>
              <span
                className={`inline-block text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full border ${diffMeta.badgeClass}`}
              >
                Mode {diffMeta.label} • {diffMeta.grade}
              </span>
              <h2 className="text-2xl font-black text-slate-900 mt-1.5">Permainan Selesai!</h2>
              {(saveResult?.newAllTime || saveResult?.newMonthly) && (
                <p className="inline-flex items-center gap-1 text-xs font-black text-amber-600 bg-amber-50 border border-amber-200 px-3 py-1 rounded-full mt-2">
                  <Sparkles className="w-3.5 h-3.5" />
                  {saveResult.newAllTime ? 'Rekor All-Time Baru!' : 'Rekor Bulanan Baru!'}
                </p>
              )}
            </div>

            <div className="bg-gradient-to-br from-purple-50 to-indigo-50 rounded-2xl p-4 border border-purple-100">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Skor Akhir
              </p>
              <p className="text-4xl font-black text-[#5A29D6] tabular-nums">
                {hud.score.toLocaleString('id-ID')}
              </p>
              <div className="grid grid-cols-2 gap-2 mt-3 pt-3 border-t border-purple-200/60">
                <div>
                  <p className="text-[10px] font-bold text-slate-400">Jawaban Benar</p>
                  <p className="text-base font-black text-emerald-600">{hud.correctCount}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400">Combo Tertinggi</p>
                  <p className="text-base font-black text-amber-600">×{hud.maxCombo}</p>
                </div>
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={handleRestart}
                className="w-full py-3 rounded-2xl bg-gradient-to-r from-[#5A29D6] to-[#7C3AED] text-white font-black text-sm shadow-lg shadow-purple-500/25 active:scale-95 cursor-pointer flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" /> Main Lagi
              </button>
              <button
                type="button"
                onClick={() => {
                  stopAllGameBgm();
                  stopGameVoice();
                  navigate('/santri/game');
                }}
                className="w-full py-2.5 rounded-2xl bg-slate-100 text-slate-700 font-bold text-xs active:scale-95 cursor-pointer"
              >
                Lihat Leaderboard & Portal Game
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
