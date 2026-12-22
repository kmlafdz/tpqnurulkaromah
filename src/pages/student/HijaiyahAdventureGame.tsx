import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import * as THREE from 'three';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuthStore } from '@/store/authStore';
import type { GameDifficulty } from '@/lib/islamicQuizBank';
import {
  HIJAIYAH_DIFFICULTY_META,
  HijaiyahRoundGenerator,
  playHijaiyahChallengeAudio,
  stopHijaiyahAudio,
  type HijaiyahChallenge,
  type HijaiyahRound,
} from '@/lib/hijaiyahBank';
import {
  buildCharacter3D,
  DEFAULT_CHARACTER_CONFIG,
  type StudentCharacterConfig,
} from '@/lib/game/character3D';
import {
  GameBgmPlayer,
  loadStudentCharacter,
  playGameSfx,
  stopAllGameBgm,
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

type ArenaBoosterKind = 'life' | 'shield' | 'double' | 'freeze';

const ARENA_BOOSTERS: { kind: ArenaBoosterKind; color: number; emissive: number }[] = [
  { kind: 'life', color: 0xf43f5e, emissive: 0xbe123c },
  { kind: 'shield', color: 0x22d3ee, emissive: 0x0891b2 },
  { kind: 'double', color: 0xfacc15, emissive: 0xd97706 },
  { kind: 'freeze', color: 0x38bdf8, emissive: 0x0284c7 },
];

const ORB_PALETTES = ['#4F46E5', '#7C3AED', '#0D9488', '#D97706'] as const;

interface LetterNode {
  group: THREE.Group;
  x: number;
  z: number;
  challenge: HijaiyahChallenge;
  isCorrect: boolean;
  consumed: boolean;
  texture: THREE.CanvasTexture;
  materials: THREE.Material[];
}

interface BoosterNode {
  group: THREE.Group;
  x: number;
  z: number;
  kind: ArenaBoosterKind;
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
  timeLeft: number;
  maxTime: number;
  doubleSec: number;
  freezeSec: number;
  hasShield: boolean;
  target: HijaiyahChallenge | null;
  feedback: { text: string; tone: 'good' | 'bad' | 'info' } | null;
  isGameOver: boolean;
}

/**
 * Generates a crisp, large Arabic Hijaiyah badge texture using the bundled Lateef font.
 * Scales cleanly for 1, 2, or 3 connected letters.
 */
function createHijaiyahBadgeTexture(
  arabicText: string,
  bgHex: string,
  letterCount: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 420;
  canvas.height = 420;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, 420, 420);

  // Outer glow ring
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(210, 210, 196, 0, Math.PI * 2);
  ctx.fill();

  // Inner vibrant circle
  ctx.fillStyle = bgHex;
  ctx.beginPath();
  ctx.arc(210, 210, 180, 0, Math.PI * 2);
  ctx.fill();

  // Soft top highlight arc
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath();
  ctx.arc(210, 165, 142, Math.PI, 0);
  ctx.fill();

  // Crisp Arabic text with harakat (Lateef)
  const fontSize = letterCount >= 3 ? 124 : letterCount === 2 ? 156 : 210;
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 ${fontSize}px Lateef, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 10;
  ctx.fillText(arabicText, 210, 222);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export default function HijaiyahAdventureGame() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { userData } = useAuthStore();

  const rawDiff = searchParams.get('difficulty') as GameDifficulty | null;
  const difficulty: GameDifficulty =
    rawDiff === 'mudah' || rawDiff === 'sedang' || rawDiff === 'sulit' ? rawDiff : 'mudah';
  const diffMeta = HIJAIYAH_DIFFICULTY_META[difficulty];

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
    timeLeft: diffMeta.roundSeconds,
    maxTime: diffMeta.roundSeconds,
    doubleSec: 0,
    freezeSec: 0,
    hasShield: false,
    target: null,
    feedback: null,
    isGameOver: false,
  });

  // Virtual joystick visual state
  const [joyKnob, setJoyKnob] = useState<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  const mountRef = useRef<HTMLDivElement | null>(null);
  const bgmRef = useRef<GameBgmPlayer | null>(null);
  const pausedRef = useRef(false);
  const gameOverRef = useRef(false);
  const mutedRef = useRef(false);
  const joyVecRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const joyOriginRef = useRef<{ id: number; cx: number; cy: number } | null>(null);
  const keysRef = useRef<Set<string>>(new Set());
  const feedbackTimerRef = useRef<number | null>(null);
  const roundAudioTimerRef = useRef<number | null>(null);
  const currentTargetRef = useRef<HijaiyahChallenge | null>(null);

  useEffect(() => {
    pausedRef.current = paused || confirmExit;
    gameOverRef.current = hud.isGameOver;
    if (paused || confirmExit || hud.isGameOver) {
      if (roundAudioTimerRef.current) {
        window.clearTimeout(roundAudioTimerRef.current);
        roundAudioTimerRef.current = null;
      }
      stopHijaiyahAudio();
      bgmRef.current?.stop();
    } else {
      bgmRef.current?.start(mutedRef.current);
    }
  }, [paused, confirmExit, hud.isGameOver]);

  useEffect(() => {
    mutedRef.current = muted;
    bgmRef.current?.setMuted(muted);
    if (muted) {
      stopHijaiyahAudio();
    }
  }, [muted]);

  // Load student class & character config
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

  // Desktop keyboard movement (WASD + Arrows)
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
        setPaused((p) => !p);
        return;
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'w', 'a', 's', 'd', 'W', 'A', 'S', 'D'].includes(e.key)) {
        e.preventDefault();
        keysRef.current.add(e.key.toLowerCase());
        if (!pausedRef.current && !gameOverRef.current) {
          bgmRef.current?.start(mutedRef.current);
        }
      }
    };
    const up = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  // Virtual joystick handlers
  const handleJoyPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    (e.currentTarget as HTMLDivElement).setPointerCapture?.(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    joyOriginRef.current = { id: e.pointerId, cx, cy };
    if (!pausedRef.current && !gameOverRef.current) {
      bgmRef.current?.start(mutedRef.current);
    }
    updateJoystick(e.clientX, e.clientY);
  };

  const updateJoystick = (clientX: number, clientY: number) => {
    const origin = joyOriginRef.current;
    if (!origin) return;
    const maxR = 42;
    const dx = clientX - origin.cx;
    const dy = clientY - origin.cy;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxR);
    const angle = Math.atan2(dy, dx);
    const kx = dist > 2 ? Math.cos(angle) * clamped : 0;
    const ky = dist > 2 ? Math.sin(angle) * clamped : 0;
    joyVecRef.current = { x: kx / maxR, y: ky / maxR };
    setJoyKnob({ x: kx, y: ky, active: true });
  };

  const handleJoyPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!joyOriginRef.current || joyOriginRef.current.id !== e.pointerId) return;
    e.stopPropagation();
    updateJoystick(e.clientX, e.clientY);
  };

  const resetJoystick = () => {
    joyOriginRef.current = null;
    joyVecRef.current = { x: 0, y: 0 };
    setJoyKnob({ x: 0, y: 0, active: false });
  };

  const replayTargetAudio = useCallback(() => {
    if (currentTargetRef.current && !gameOverRef.current) {
      playHijaiyahChallengeAudio(currentTargetRef.current, mutedRef.current);
    }
  }, []);

  // Main Three.js 3D Arena Engine
  useEffect(() => {
    if (!readyToRun || !mountRef.current) return;
    const container = mountRef.current;

    setPaused(false);
    setConfirmExit(false);
    setSaveResult(null);
    setDamageFlash(false);

    const bgm = new GameBgmPlayer();
    bgmRef.current = bgm;
    bgm.start(mutedRef.current);

    const generator = new HijaiyahRoundGenerator(difficulty);

    // ── Three.js Scene: Sunny TPQ Garden Courtyard ───────────────────────────
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x7dd3fc);
    scene.fog = new THREE.FogExp2(0xbae6fd, 0.015);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    let isPortrait = width / height < 0.85;

    const camera = new THREE.PerspectiveCamera(isPortrait ? 66 : 52, width / height, 0.1, 160);
    camera.position.set(0, isPortrait ? 12.6 : 9.8, isPortrait ? 12.8 : 10.2);
    camera.lookAt(0, 0.7, -0.8);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Warm neutral ground bounce (0xe7e5e4) so the character's skin never gets a green tint!
    const hemiLight = new THREE.HemisphereLight(0xf8fafc, 0xe7e5e4, 1.05);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfffbeb, 1.2);
    sunLight.position.set(10, 18, 12);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 512;
    sunLight.shadow.mapSize.height = 512;
    scene.add(sunLight);

    // Ground grass + central stone courtyard
    const outerGrass = new THREE.Mesh(
      new THREE.PlaneGeometry(70, 70),
      new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.92 })
    );
    outerGrass.rotation.x = -Math.PI / 2;
    outerGrass.receiveShadow = true;
    scene.add(outerGrass);

    const courtyard = new THREE.Mesh(
      new THREE.PlaneGeometry(16.4, 14.8),
      new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.88 })
    );
    courtyard.rotation.x = -Math.PI / 2;
    courtyard.position.y = 0.02;
    courtyard.receiveShadow = true;
    scene.add(courtyard);

    // Stone cross path in courtyard
    const pathMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.85 });
    const pathH = new THREE.Mesh(new THREE.PlaneGeometry(15.6, 2.2), pathMat);
    pathH.rotation.x = -Math.PI / 2;
    pathH.position.y = 0.03;
    scene.add(pathH);

    const pathV = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 14.0), pathMat);
    pathV.rotation.x = -Math.PI / 2;
    pathV.position.y = 0.03;
    scene.add(pathV);

    // Low wooden garden fence around playable boundary (x: ±8.2, z: ±7.4)
    const fenceMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 });
    const postMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.8 });
    const addFenceRail = (w: number, d: number, x: number, z: number) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.55, d), fenceMat);
      rail.position.set(x, 0.35, z);
      rail.castShadow = true;
      scene.add(rail);
    };
    addFenceRail(16.8, 0.22, 0, -7.5);
    addFenceRail(16.8, 0.22, 0, 7.5);
    addFenceRail(0.22, 15.2, -8.3, 0);
    addFenceRail(0.22, 15.2, 8.3, 0);

    // Stylized TPQ Mosque Backdrop at z = -12.5
    const mosque = new THREE.Group();
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.7 });
    const domeMat = new THREE.MeshStandardMaterial({ color: 0x059669, roughness: 0.4, metalness: 0.25 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.3, metalness: 0.6 });

    const mBody = new THREE.Mesh(new THREE.BoxGeometry(9, 4.2, 4.5), wallMat);
    mBody.position.y = 2.1;
    mosque.add(mBody);

    const mDome = new THREE.Mesh(new THREE.SphereGeometry(2.6, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.58), domeMat);
    mDome.position.y = 4.1;
    mosque.add(mDome);

    const mSpire = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.12, 1.3, 8), goldMat);
    mSpire.position.y = 7.1;
    mosque.add(mSpire);

    const mArch = new THREE.Mesh(
      new THREE.BoxGeometry(2.0, 2.5, 0.15),
      new THREE.MeshStandardMaterial({ color: 0x047857, roughness: 0.6 })
    );
    mArch.position.set(0, 1.25, 2.28);
    mosque.add(mArch);

    mosque.position.set(0, 0, -12.2);
    scene.add(mosque);

    // Corner trees outside fence
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.78 });
    [
      [-10.5, -8.5],
      [10.5, -8.5],
      [-10.8, 0.5],
      [10.8, 0.5],
      [-10.2, 7.5],
      [10.2, 7.5],
    ].forEach(([tx, tz]) => {
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 2.0, 8), postMat);
      trunk.position.y = 1.0;
      tree.add(trunk);
      const crown = new THREE.Mesh(new THREE.SphereGeometry(1.35, 12, 10), leafMat);
      crown.position.y = 2.65;
      crown.castShadow = true;
      tree.add(crown);
      tree.position.set(tx, 0, tz);
      scene.add(tree);
    });

    // ── Player 3D Character ──────────────────────────────────────────────────
    const character = buildCharacter3D(charConfig);
    character.group.position.set(0, 0, 2.0);
    scene.add(character.group);

    // ── Dynamic Nodes: Letters, Booster, Particles ───────────────────────────
    let letterNodes: LetterNode[] = [];
    let activeBooster: BoosterNode | null = null;
    const particles: Particle[] = [];
    const particleGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);

    const spawnBurst = (pos: THREE.Vector3, hexColor: number, count = 14) => {
      const mat = new THREE.MeshBasicMaterial({ color: hexColor });
      for (let i = 0; i < count; i++) {
        const m = new THREE.Mesh(particleGeo, mat);
        m.position.copy(pos);
        scene.add(m);
        particles.push({
          mesh: m,
          vel: new THREE.Vector3(
            (Math.random() - 0.5) * 6.5,
            2.4 + Math.random() * 4.5,
            (Math.random() - 0.5) * 6.5
          ),
          life: 0.55 + Math.random() * 0.25,
        });
      }
    };

    const clearLetterNodes = () => {
      for (const n of letterNodes) {
        scene.remove(n.group);
        n.texture.dispose();
        n.materials.forEach((m) => m.dispose());
      }
      letterNodes = [];
    };

    const clearBooster = () => {
      if (activeBooster) {
        scene.remove(activeBooster.group);
        activeBooster = null;
      }
    };

    // ── Mutable Run State ────────────────────────────────────────────────────
    let score = 0;
    let lives = 3;
    let combo = 0;
    let maxCombo = 0;
    let correctCount = 0;
    let roundsSpawned = 0;
    let timeLeft = diffMeta.roundSeconds;
    let doubleTimer = 0;
    let freezeTimer = 0;
    let hasShield = false;
    let celebrateTimer = 0;
    let hurtTimer = 0;
    let shakeTimer = 0;
    let isGameOver = false;
    let playerX = 0;
    let playerZ = 2.0;
    let playerYaw = 0;
    let currentRound: HijaiyahRound | null = null;

    const showFeedback = (text: string, tone: 'good' | 'bad' | 'info') => {
      setHud((prev) => ({ ...prev, feedback: { text, tone } }));
      if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = window.setTimeout(() => {
        setHud((prev) => ({ ...prev, feedback: null }));
      }, 1650);
    };

    const syncHud = () => {
      setHud((prev) => ({
        ...prev,
        score: Math.floor(score),
        lives,
        combo,
        maxCombo,
        correctCount,
        timeLeft: Math.ceil(timeLeft),
        maxTime: diffMeta.roundSeconds,
        doubleSec: Math.ceil(doubleTimer),
        freezeSec: Math.ceil(freezeTimer),
        hasShield,
        target: currentRound?.target || null,
        isGameOver,
      }));
    };

    const spawnBoosterIfNeeded = () => {
      if (activeBooster || roundsSpawned < 2 || roundsSpawned % 2 !== 0) return;
      const spec = ARENA_BOOSTERS[Math.floor(Math.random() * ARENA_BOOSTERS.length)];
      const g = new THREE.Group();
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.45, 1),
        new THREE.MeshStandardMaterial({
          color: spec.color,
          emissive: spec.emissive,
          emissiveIntensity: 0.6,
          roughness: 0.2,
        })
      );
      g.add(core);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.62, 0.06, 8, 20),
        new THREE.MeshBasicMaterial({ color: spec.color })
      );
      ring.rotation.x = Math.PI / 2;
      g.add(ring);

      // Pick a clear spot away from player
      const bx = playerX > 0 ? -4.8 : 4.8;
      const bz = playerZ > 0 ? -4.2 : 4.2;
      g.position.set(bx, 1.15, bz);
      scene.add(g);
      activeBooster = { group: g, x: bx, z: bz, kind: spec.kind };
    };

    const spawnRound = (playAudioNow = true) => {
      clearLetterNodes();
      const round = generator.next();
      currentRound = round;
      currentTargetRef.current = round.target;
      roundsSpawned += 1;
      timeLeft = diffMeta.roundSeconds;

      // Candidate well-separated spots in courtyard
      const spots: [number, number][] = [
        [-5.2, -4.4],
        [5.2, -4.4],
        [-5.2, 4.2],
        [5.2, 4.2],
        [0, -4.8],
        [0, 4.8],
      ];
      // Sort spots farthest from player first so player doesn't instantly collide on spawn
      spots.sort(
        (a, b) =>
          Math.hypot(b[0] - playerX, b[1] - playerZ) -
          Math.hypot(a[0] - playerX, a[1] - playerZ)
      );

      round.options.forEach((challenge, idx) => {
        const [sx, sz] = spots[idx % spots.length];
        const bgHex = ORB_PALETTES[idx % ORB_PALETTES.length];
        const group = new THREE.Group();

        const ringMat = new THREE.MeshStandardMaterial({
          color: bgHex,
          emissive: bgHex,
          emissiveIntensity: 0.45,
          roughness: 0.35,
        });
        const baseRing = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.15, 0.16, 24), ringMat);
        baseRing.position.y = 0.08;
        group.add(baseRing);

        const tex = createHijaiyahBadgeTexture(
          challenge.arabicDisplay,
          bgHex,
          challenge.items.length
        );
        const spriteMat = new THREE.SpriteMaterial({ map: tex, transparent: true });
        const sprite = new THREE.Sprite(spriteMat);
        sprite.scale.set(2.45, 2.45, 1);
        sprite.position.y = 1.65;
        group.add(sprite);

        group.position.set(sx, 0, sz);
        scene.add(group);

        letterNodes.push({
          group,
          x: sx,
          z: sz,
          challenge,
          isCorrect: challenge.id === round.target.id,
          consumed: false,
          texture: tex,
          materials: [ringMat, spriteMat],
        });
      });

      spawnBoosterIfNeeded();
      syncHud();

      if (roundAudioTimerRef.current) {
        window.clearTimeout(roundAudioTimerRef.current);
        roundAudioTimerRef.current = null;
      }
      if (playAudioNow) {
        roundAudioTimerRef.current = window.setTimeout(() => {
          roundAudioTimerRef.current = null;
          if (!isGameOver && !pausedRef.current && currentTargetRef.current?.id === round.target.id) {
            playHijaiyahChallengeAudio(round.target, mutedRef.current);
          }
        }, 320);
      }
    };

    const triggerGameOver = () => {
      isGameOver = true;
      gameOverRef.current = true;
      if (roundAudioTimerRef.current) {
        window.clearTimeout(roundAudioTimerRef.current);
        roundAudioTimerRef.current = null;
      }
      bgm.stop();
      stopAllGameBgm();
      stopHijaiyahAudio();
      playGameSfx('gameover', mutedRef.current);
      syncHud();

      if (studentNis) {
        setSaveResult({
          saving: true,
          newAllTime: false,
          newMonthly: false,
          bestAllTime: Math.floor(score),
          bestMonthly: Math.floor(score),
        });
        submitGameScore({
          gameId: 'hijaiyah-3d',
          studentId: studentNis,
          studentName,
          className,
          difficulty,
          score: Math.floor(score),
          correctCount,
          maxCombo,
          characterConfig: charConfig,
        })
          .then((res) => setSaveResult({ saving: false, ...res }))
          .catch(() => setSaveResult(null));
      }
    };

    spawnRound(true);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      isPortrait = w / h < 0.85;
      camera.fov = isPortrait ? 66 : 52;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // ── Animation Loop ───────────────────────────────────────────────────────
    let rafId = 0;
    let lastTime = performance.now();
    let hudAccum = 0;

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (pausedRef.current || isGameOver) {
        renderer.render(scene, camera);
        return;
      }

      // Timers
      if (doubleTimer > 0) doubleTimer = Math.max(0, doubleTimer - dt);
      if (freezeTimer > 0) freezeTimer = Math.max(0, freezeTimer - dt);
      if (celebrateTimer > 0) celebrateTimer = Math.max(0, celebrateTimer - dt);
      if (hurtTimer > 0) hurtTimer = Math.max(0, hurtTimer - dt);
      if (shakeTimer > 0) shakeTimer = Math.max(0, shakeTimer - dt);

      if (freezeTimer <= 0) {
        timeLeft -= dt;
        if (timeLeft <= 0) {
          lives -= 1;
          combo = 0;
          hurtTimer = 0.5;
          shakeTimer = 0.35;
          playGameSfx('wrong', mutedRef.current);
          if (lives <= 0) {
            triggerGameOver();
            return;
          }
          showFeedback('⏰ Waktu habis! -1 Nyawa, lanjut huruf baru', 'bad');
          spawnRound(true);
        }
      }

      // Combine virtual joystick + keyboard input
      let ix = joyVecRef.current.x;
      let iz = joyVecRef.current.y;
      const keys = keysRef.current;
      if (keys.has('arrowleft') || keys.has('a')) ix -= 1;
      if (keys.has('arrowright') || keys.has('d')) ix += 1;
      if (keys.has('arrowup') || keys.has('w')) iz -= 1;
      if (keys.has('arrowdown') || keys.has('s')) iz += 1;

      const mag = Math.hypot(ix, iz);
      const moving = mag > 0.08;
      if (moving) {
        const nx = ix / Math.max(1, mag);
        const nz = iz / Math.max(1, mag);
        const moveSpeed = 7.4;
        playerX = Math.max(-7.3, Math.min(7.3, playerX + nx * moveSpeed * dt));
        playerZ = Math.max(-6.4, Math.min(6.4, playerZ + nz * moveSpeed * dt));

        // Rotate character smoothly to face movement direction
        const targetYaw = Math.atan2(nx, nz);
        let diff = targetYaw - playerYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        playerYaw += diff * Math.min(1, dt * 14);
      }

      character.group.position.set(playerX, 0, playerZ);
      character.group.rotation.y = playerYaw;
      character.updateAnimation(dt, {
        mode: moving ? 'run' : 'idle',
        speedFactor: 1.05,
        celebrateTimer,
        hurtTimer,
        hasShield,
      });

      // Float letter badges & check collision
      for (const node of letterNodes) {
        if (node.consumed) continue;
        const sprite = node.group.children[1];
        if (sprite) {
          sprite.position.y = 1.65 + Math.sin(now * 0.0045 + node.x) * 0.16;
        }
        const dist = Math.hypot(playerX - node.x, playerZ - node.z);
        if (dist < 1.55) {
          node.consumed = true;
          if (node.isCorrect) {
            combo += 1;
            maxCombo = Math.max(maxCombo, combo);
            correctCount += 1;
            const gained = Math.round(
              (100 + Math.min(combo * 20, 180) + Math.floor(timeLeft * 4)) *
                diffMeta.multiplier *
                (doubleTimer > 0 ? 2 : 1)
            );
            score += gained;
            celebrateTimer = 0.55;
            playGameSfx('correct', mutedRef.current);
            spawnBurst(new THREE.Vector3(node.x, 1.4, node.z), 0x10b981, 18);
            showFeedback(
              `✅ ${node.challenge.arabicDisplay} = ${node.challenge.reading} +${gained}`,
              'good'
            );
            spawnRound(true);
            break;
          } else if (hasShield) {
            hasShield = false;
            shakeTimer = 0.25;
            scene.remove(node.group);
            playGameSfx('shield', mutedRef.current);
            spawnBurst(new THREE.Vector3(node.x, 1.3, node.z), 0x22d3ee, 14);
            showFeedback(
              `🛡️ Perisai menahan! Itu ${node.challenge.arabicDisplay} (${node.challenge.reading})`,
              'info'
            );
          } else {
            lives -= 1;
            combo = 0;
            hurtTimer = 0.5;
            shakeTimer = 0.35;
            scene.remove(node.group);
            playGameSfx('wrong', mutedRef.current);
            spawnBurst(new THREE.Vector3(node.x, 1.3, node.z), 0xf43f5e, 14);
            setDamageFlash(true);
            window.setTimeout(() => setDamageFlash(false), 320);
            if (lives <= 0) {
              triggerGameOver();
              return;
            }
            showFeedback(
              `Bukan! Itu ${node.challenge.arabicDisplay} (${node.challenge.reading})`,
              'bad'
            );
          }
        }
      }

      // Booster animation & pickup
      if (activeBooster) {
        activeBooster.group.rotation.y += dt * 3.0;
        activeBooster.group.position.y = 1.15 + Math.sin(now * 0.005) * 0.16;
        if (Math.hypot(playerX - activeBooster.x, playerZ - activeBooster.z) < 1.35) {
          const kind = activeBooster.kind;
          const bx = activeBooster.x;
          const bz = activeBooster.z;
          clearBooster();
          playGameSfx('booster', mutedRef.current);
          spawnBurst(new THREE.Vector3(bx, 1.2, bz), 0xfacc15, 14);
          if (kind === 'life') {
            if (lives < 3) {
              lives += 1;
              showFeedback('❤️ +1 Nyawa Dipulihkan!', 'good');
            } else {
              score += 150;
              showFeedback('❤️ Nyawa Penuh! +150 Poin', 'good');
            }
          } else if (kind === 'shield') {
            hasShield = true;
            showFeedback('🛡️ Perisai Aktif!', 'info');
          } else if (kind === 'double') {
            doubleTimer = 12;
            showFeedback('⚡ 2× Poin Aktif (12 dtk)', 'info');
          } else if (kind === 'freeze') {
            freezeTimer = 10;
            showFeedback('❄️ Waktu Dibekukan (10 dtk)', 'info');
          }
        }
      }

      // Particles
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

      // Smooth camera tracking (wider elevated view on vertical/portrait mobile screens)
      const shakeX = shakeTimer > 0 ? (Math.random() - 0.5) * 0.4 : 0;
      const shakeY = shakeTimer > 0 ? (Math.random() - 0.5) * 0.3 : 0;
      const camFollowX = isPortrait ? 0.28 : 0.45;
      const camFollowZ = isPortrait ? 0.38 : 0.55;
      const camHeight = isPortrait ? 12.6 : 9.8;
      const camDistZ = isPortrait ? 12.2 : 9.6;

      camera.position.x += (playerX * camFollowX - camera.position.x) * Math.min(1, dt * 6) + shakeX;
      camera.position.z += (playerZ * camFollowZ + camDistZ - camera.position.z) * Math.min(1, dt * 6);
      camera.position.y = camHeight + shakeY;
      camera.lookAt(playerX * (isPortrait ? 0.22 : 0.35), 0.7, playerZ * (isPortrait ? 0.3 : 0.45) - 0.9);

      renderer.render(scene, camera);

      hudAccum += dt;
      if (hudAccum >= 0.1) {
        hudAccum = 0;
        syncHud();
      }
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      if (roundAudioTimerRef.current) {
        window.clearTimeout(roundAudioTimerRef.current);
        roundAudioTimerRef.current = null;
      }
      bgm.stop();
      stopAllGameBgm();
      stopHijaiyahAudio();
      window.removeEventListener('resize', onResize);
      if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
      clearLetterNodes();
      clearBooster();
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
      timeLeft: diffMeta.roundSeconds,
      maxTime: diffMeta.roundSeconds,
      doubleSec: 0,
      freezeSec: 0,
      hasShield: false,
      target: null,
      feedback: null,
      isGameOver: false,
    });
    setRunKey((k) => k + 1);
  };

  const timePct = Math.max(0, Math.min(100, (hud.timeLeft / Math.max(1, hud.maxTime)) * 100));

  return (
    <div className="relative w-full h-full bg-[#0F172A] overflow-hidden select-none touch-none">
      {/* 3D WebGL Arena Canvas */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Damage Flash */}
      {damageFlash && (
        <div className="pointer-events-none absolute inset-0 bg-rose-500/35 z-20 transition-opacity" />
      )}

      {/* TOP HUD */}
      <div className="absolute top-0 inset-x-0 z-30 pt-notch px-3 sm:px-5 pb-2 pointer-events-none">
        <div className="max-w-2xl mx-auto space-y-2">
          {/* Controls, Lives, Score */}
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
                title={muted ? 'Nyalakan Suara' : 'Matikan Suara'}
              >
                <Volume2 className={`w-4 h-4 ${muted ? 'opacity-45' : ''}`} />
              </button>
            </div>

            {/* Hearts */}
            <div className="flex items-center gap-1 bg-slate-900/65 border border-white/15 px-3 py-1.5 rounded-2xl backdrop-blur-md">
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

            {/* Score */}
            <div className="bg-slate-900/65 border border-white/15 px-3 py-1 rounded-2xl backdrop-blur-md text-right min-w-[86px]">
              <p className="text-[10px] font-bold text-purple-200 uppercase leading-none">
                {hud.combo > 1 ? `Combo ×${hud.combo}` : diffMeta.label}
              </p>
              <p className="text-base font-black text-amber-300 leading-tight tabular-nums">
                {hud.score.toLocaleString('id-ID')}
              </p>
            </div>
          </div>

          {/* Target Sound Prompt Card */}
          {hud.target && !hud.isGameOver && (
            <div className="bg-white/95 backdrop-blur-md rounded-2xl p-3 shadow-xl border border-purple-200/80 pointer-events-auto">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-purple-100 text-[#5A29D6]">
                      {hud.target.badgeLabel}
                    </span>
                    <span className="text-[10px] font-bold text-slate-500 truncate">
                      {hud.target.makhrajHint}
                    </span>
                  </div>
                  <p className="text-sm sm:text-base font-black text-slate-900 mt-1">
                    Tangkap bunyi:{' '}
                    <span className="text-lg sm:text-xl text-[#5A29D6] underline decoration-amber-400 decoration-2 underline-offset-2">
                      “{hud.target.reading}”
                    </span>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={replayTargetAudio}
                  className="shrink-0 px-3.5 py-2.5 rounded-2xl bg-gradient-to-r from-[#5A29D6] to-[#7C3AED] text-white font-black text-xs shadow-md active:scale-95 transition flex items-center gap-1.5 cursor-pointer"
                >
                  <Volume2 className="w-4 h-4" />
                  Dengar
                </button>
              </div>

              {/* Round Timer Bar */}
              <div className="flex items-center gap-2 mt-2">
                <div className="flex-1 h-1.5 rounded-full bg-slate-200 overflow-hidden">
                  <div
                    style={{ width: `${timePct}%` }}
                    className={`h-full rounded-full transition-all duration-300 ${
                      hud.freezeSec > 0
                        ? 'bg-sky-400'
                        : timePct > 45
                        ? 'bg-emerald-500'
                        : timePct > 20
                        ? 'bg-amber-400'
                        : 'bg-rose-500'
                    }`}
                  />
                </div>
                <span className="text-[10px] font-black text-slate-500 tabular-nums w-9 text-right">
                  {hud.freezeSec > 0 ? `❄️${hud.freezeSec}s` : `${hud.timeLeft}s`}
                </span>
              </div>
            </div>
          )}

          {/* Active Booster Badges */}
          {(hud.doubleSec > 0 || hud.freezeSec > 0 || hud.hasShield) && (
            <div className="flex items-center justify-center gap-1.5 flex-wrap">
              {hud.doubleSec > 0 && (
                <span className="text-[11px] font-black px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 shadow">
                  ⚡ 2× Poin {hud.doubleSec}d
                </span>
              )}
              {hud.freezeSec > 0 && (
                <span className="text-[11px] font-black px-2.5 py-0.5 rounded-full bg-sky-500 text-white shadow">
                  ❄️ Beku {hud.freezeSec}d
                </span>
              )}
              {hud.hasShield && (
                <span className="text-[11px] font-black px-2.5 py-0.5 rounded-full bg-cyan-400 text-slate-950 shadow">
                  🛡️ Perisai Siap
                </span>
              )}
            </div>
          )}

          {/* Feedback Toast */}
          {hud.feedback && (
            <div className="flex justify-center">
              <div
                className={`px-3.5 py-1.5 rounded-full text-xs font-black shadow-lg border ${
                  hud.feedback.tone === 'good'
                    ? 'bg-emerald-500 text-white border-emerald-300'
                    : hud.feedback.tone === 'bad'
                    ? 'bg-rose-600 text-white border-rose-300'
                    : 'bg-sky-500 text-white border-sky-200'
                }`}
              >
                {hud.feedback.text}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* VIRTUAL THUMBSTICK (Mobile & Touch) */}
      {!hud.isGameOver && !paused && !confirmExit && (
        <div className="absolute bottom-6 left-5 z-30 flex items-end gap-3">
          <div
            onPointerDown={handleJoyPointerDown}
            onPointerMove={handleJoyPointerMove}
            onPointerUp={resetJoystick}
            onPointerCancel={resetJoystick}
            onTouchStart={(e) => e.stopPropagation()}
            onTouchMove={(e) => e.stopPropagation()}
            onTouchEnd={(e) => e.stopPropagation()}
            className="w-28 h-28 rounded-full bg-slate-950/35 border-2 border-white/35 backdrop-blur-xs flex items-center justify-center relative touch-none shadow-xl"
          >
            <div
              style={{
                transform: `translate3d(${joyKnob.x}px, ${joyKnob.y}px, 0)`,
              }}
              className={`w-12 h-12 rounded-full border-2 border-white shadow-lg transition-colors ${
                joyKnob.active ? 'bg-[#7C3AED]' : 'bg-white/75'
              }`}
            />
          </div>
          <span className="hidden sm:inline-block text-[11px] font-bold text-white/85 bg-slate-950/45 px-3 py-1.5 rounded-full backdrop-blur-xs">
            Gunakan WASD / Panah atau Joystick
          </span>
        </div>
      )}

      {/* PAUSE MODAL */}
      {paused && !hud.isGameOver && !confirmExit && (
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
                className="w-full py-3 rounded-2xl bg-[#5A29D6] text-white font-black text-sm shadow-lg active:scale-95 cursor-pointer flex items-center justify-center gap-2"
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

      {/* EXIT CONFIRMATION MODAL */}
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
                  stopHijaiyahAudio();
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

      {/* GAME OVER MODAL */}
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
                Mode {diffMeta.label} • Hijaiyah 3D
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
                  <p className="text-[10px] font-bold text-slate-400">Huruf Benar</p>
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
                className="w-full py-3 rounded-2xl bg-gradient-to-r from-[#5A29D6] to-[#7C3AED] text-white font-black text-sm shadow-lg active:scale-95 cursor-pointer flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" /> Main Lagi
              </button>
              <button
                type="button"
                onClick={() => {
                  stopAllGameBgm();
                  stopHijaiyahAudio();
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
