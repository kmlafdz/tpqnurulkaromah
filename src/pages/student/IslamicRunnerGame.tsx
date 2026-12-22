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
  loadStudentCharacter,
  playGameSfx,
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

const LANE_X = [-2.55, 0, 2.55] as const;
const LANE_LETTERS = ['A', 'B', 'C'] as const;
const GATE_COLORS = [0x4f46e5, 0x7c3aed, 0x0d9488] as const;

interface GateWave {
  group: THREE.Group;
  z: number;
  question: ShuffledQuestion;
  resolved: boolean;
  labelPositions: [THREE.Vector3, THREE.Vector3, THREE.Vector3];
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

interface ProjectedLabel {
  x: number;
  y: number;
  scale: number;
  visible: boolean;
  text: string;
  letter: string;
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
  activeQuestion: ShuffledQuestion | null;
  bannerFeedback: { text: string; tone: 'good' | 'bad' | 'info' } | null;
  isGameOver: boolean;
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
    activeQuestion: null,
    bannerFeedback: null,
    isGameOver: false,
  });

  const [gateLabels, setGateLabels] = useState<ProjectedLabel[]>([]);
  const [showSwipeHint, setShowSwipeHint] = useState(true);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const pausedRef = useRef(false);
  const mutedRef = useRef(false);
  const targetLaneRef = useRef<number>(1);
  const swipeStartRef = useRef<{ x: number; y: number; consumed: boolean } | null>(null);
  const feedbackTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    mutedRef.current = muted;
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
    }
  }, []);

  // Desktop keyboard controls (ArrowLeft/Right, A/D, Escape/P)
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

  // Mobile swipe-only controls (snappy Subway-Surfers response)
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const t = e.touches[0];
    if (!t) return;
    swipeStartRef.current = { x: t.clientX, y: t.clientY, consumed: false };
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

  // Main Three.js Runner Engine
  useEffect(() => {
    if (!readyToRun || !mountRef.current) return;
    const container = mountRef.current;

    targetLaneRef.current = 1;
    setPaused(false);
    setSaveResult(null);
    setDamageFlash(false);

    const bag = new QuizShuffleBag(difficulty);

    // ── Three.js Setup ───────────────────────────────────────────────────────
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1e1b4b);
    scene.fog = new THREE.FogExp2(0x2e1065, 0.0145);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const camera = new THREE.PerspectiveCamera(58, width / height, 0.1, 140);
    camera.position.set(0, 4.4, 7.0);
    camera.lookAt(0, 1.4, -12);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Lighting
    const hemiLight = new THREE.HemisphereLight(0xe0e7ff, 0x312e81, 1.05);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, 1.15);
    dirLight.position.set(6, 14, 10);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 512;
    dirLight.shadow.mapSize.height = 512;
    scene.add(dirLight);

    // Sky dome gradient feel via distant glowing crescent moon & stars
    const skyStarsGeo = new THREE.BufferGeometry();
    const starPositions = new Float32Array(120 * 3);
    for (let i = 0; i < 120; i++) {
      starPositions[i * 3] = (Math.random() - 0.5) * 90;
      starPositions[i * 3 + 1] = 10 + Math.random() * 28;
      starPositions[i * 3 + 2] = -25 - Math.random() * 75;
    }
    skyStarsGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const skyStarsMat = new THREE.PointsMaterial({ color: 0xfef08a, size: 0.35 });
    const skyStars = new THREE.Points(skyStarsGeo, skyStarsMat);
    scene.add(skyStars);

    // ── Track & Endless Scenery ──────────────────────────────────────────────
    const roadMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
    const road = new THREE.Mesh(new THREE.PlaneGeometry(8.8, 160), roadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0, -55);
    road.receiveShadow = true;
    scene.add(road);

    const grassMat = new THREE.MeshStandardMaterial({ color: 0x065f46, roughness: 0.9 });
    const leftGrass = new THREE.Mesh(new THREE.PlaneGeometry(40, 160), grassMat);
    leftGrass.rotation.x = -Math.PI / 2;
    leftGrass.position.set(-24.4, -0.02, -55);
    scene.add(leftGrass);

    const rightGrass = new THREE.Mesh(new THREE.PlaneGeometry(40, 160), grassMat);
    rightGrass.rotation.x = -Math.PI / 2;
    rightGrass.position.set(24.4, -0.02, -55);
    scene.add(rightGrass);

    // Curbs
    const curbMat = new THREE.MeshStandardMaterial({ color: 0x7c3aed, roughness: 0.5 });
    const leftCurb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.25, 160), curbMat);
    leftCurb.position.set(-4.5, 0.12, -55);
    scene.add(leftCurb);

    const rightCurb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.25, 160), curbMat);
    rightCurb.position.set(4.5, 0.12, -55);
    scene.add(rightCurb);

    // Scrolling lane dashes & side lanterns/trees
    const dashMat = new THREE.MeshBasicMaterial({ color: 0xc4b5fd });
    const dashGeo = new THREE.PlaneGeometry(0.14, 2.2);
    const dashes: THREE.Mesh[] = [];
    for (let i = 0; i < 20; i++) {
      [-1.275, 1.275].forEach((x) => {
        const dash = new THREE.Mesh(dashGeo, dashMat);
        dash.rotation.x = -Math.PI / 2;
        dash.position.set(x, 0.02, 8 - i * 6.5);
        scene.add(dash);
        dashes.push(dash);
      });
    }

    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.7 });
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.5 });
    const lanternMat = new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.85,
    });

    const props: THREE.Group[] = [];
    for (let i = 0; i < 16; i++) {
      [-1, 1].forEach((side) => {
        const prop = new THREE.Group();
        const isLantern = i % 2 === 0;
        if (isLantern) {
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 3.4, 8), poleMat);
          pole.position.y = 1.7;
          prop.add(pole);
          const lamp = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), lanternMat);
          lamp.position.y = 3.55;
          prop.add(lamp);
        } else {
          const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 1.8, 8), trunkMat);
          trunk.position.y = 0.9;
          prop.add(trunk);
          const crown = new THREE.Mesh(new THREE.ConeGeometry(1.05, 2.4, 8), leafMat);
          crown.position.y = 2.6;
          prop.add(crown);
        }
        prop.position.set(side * 6.2, 0, 8 - i * 8);
        scene.add(prop);
        props.push(prop);
      });
    }

    // ── Player Character 3D ──────────────────────────────────────────────────
    const character = buildCharacter3D(charConfig);
    character.group.rotation.y = Math.PI; // Face down the track (-Z)
    character.group.position.set(0, 0, 0);
    scene.add(character.group);

    // ── Dynamic Entities (Gates, Boosters, Stars, Particles) ─────────────────
    const gateWaves: GateWave[] = [];
    const pickups: PickupEntity[] = [];
    const particles: Particle[] = [];

    const pillarGeo = new THREE.CylinderGeometry(0.12, 0.14, 3.1, 10);
    const barGeo = new THREE.BoxGeometry(2.25, 0.34, 0.28);
    const panelGeo = new THREE.PlaneGeometry(2.05, 2.55);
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
      // Spawn 3 bonus stars in a random lane
      const starLane = Math.floor(Math.random() * 3);
      for (let i = 0; i < 3; i++) {
        const g = new THREE.Group();
        const mesh = new THREE.Mesh(starGeo, starMat);
        g.add(mesh);
        g.position.set(LANE_X[starLane], 1.15, waveZ + 12 + i * 3.8);
        scene.add(g);
        pickups.push({
          mesh: g,
          lane: starLane,
          z: g.position.z,
          kind: 'star',
          collected: false,
        });
      }

      // 65% chance to spawn a special Booster between waves
      if (Math.random() < 0.65) {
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

        g.position.set(LANE_X[boosterLane], 1.25, waveZ + 18);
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

      const labelPositions: [THREE.Vector3, THREE.Vector3, THREE.Vector3] = [
        new THREE.Vector3(LANE_X[0], 2.15, zPos),
        new THREE.Vector3(LANE_X[1], 2.15, zPos),
        new THREE.Vector3(LANE_X[2], 2.15, zPos),
      ];

      for (let lane = 0; lane < 3; lane++) {
        const lx = LANE_X[lane];
        const gateCol = GATE_COLORS[lane];
        const frameMat = new THREE.MeshStandardMaterial({
          color: gateCol,
          emissive: gateCol,
          emissiveIntensity: 0.25,
          roughness: 0.35,
          metalness: 0.25,
        });
        const panelMat = new THREE.MeshBasicMaterial({
          color: gateCol,
          transparent: true,
          opacity: 0.24,
          side: THREE.DoubleSide,
        });

        const leftPillar = new THREE.Mesh(pillarGeo, frameMat);
        leftPillar.position.set(lx - 1.05, 1.55, 0);
        waveGroup.add(leftPillar);

        const rightPillar = new THREE.Mesh(pillarGeo, frameMat);
        rightPillar.position.set(lx + 1.05, 1.55, 0);
        waveGroup.add(rightPillar);

        const topBar = new THREE.Mesh(barGeo, frameMat);
        topBar.position.set(lx, 3.12, 0);
        waveGroup.add(topBar);

        const panel = new THREE.Mesh(panelGeo, panelMat);
        panel.position.set(lx, 1.45, 0);
        waveGroup.add(panel);
      }

      scene.add(waveGroup);
      gateWaves.push({
        group: waveGroup,
        z: zPos,
        question: q,
        resolved: false,
        labelPositions,
      });

      spawnPickupsBeforeWave(zPos);
    };

    // Spawn initial 2 waves
    spawnGateWave(-52);
    spawnGateWave(-52 - diffMeta.gateSpacing);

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

    const showFeedback = (text: string, tone: 'good' | 'bad' | 'info') => {
      setHud((prev) => ({ ...prev, bannerFeedback: { text, tone } }));
      if (feedbackTimeoutRef.current) window.clearTimeout(feedbackTimeoutRef.current);
      feedbackTimeoutRef.current = window.setTimeout(() => {
        setHud((prev) => ({ ...prev, bannerFeedback: null }));
      }, 1450);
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
    const projVec = new THREE.Vector3();

    const triggerGameOver = () => {
      isGameOver = true;
      playGameSfx('gameover', mutedRef.current);
      syncHud(null);
      setGateLabels([]);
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

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const rawDt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (pausedRef.current || isGameOver) {
        renderer.render(scene, camera);
        return;
      }

      const dt = rawDt;

      // Update booster timers
      if (slowTimer > 0) slowTimer = Math.max(0, slowTimer - dt);
      if (doubleTimer > 0) doubleTimer = Math.max(0, doubleTimer - dt);
      if (magnetTimer > 0) magnetTimer = Math.max(0, magnetTimer - dt);
      if (celebrateTimer > 0) celebrateTimer = Math.max(0, celebrateTimer - dt);
      if (hurtTimer > 0) hurtTimer = Math.max(0, hurtTimer - dt);
      if (shakeTimer > 0) shakeTimer = Math.max(0, shakeTimer - dt);

      const effectiveSpeed = slowTimer > 0 ? currentSpeed * 0.55 : currentSpeed;
      const moveDz = effectiveSpeed * dt;

      // Passive distance score
      score += moveDz * 0.4 * (doubleTimer > 0 ? 2 : 1);

      // Smooth lane X interpolation & banking
      const targetX = LANE_X[targetLaneRef.current];
      const dx = targetX - playerX;
      playerX += dx * Math.min(1, dt * 15);
      character.group.position.x = playerX;

      const bankAngle = Math.max(-0.32, Math.min(0.32, -dx * 0.18));
      character.updateAnimation(dt, {
        mode: 'run',
        speedFactor: effectiveSpeed / 13,
        bankAngle,
        celebrateTimer,
        hurtTimer,
        hasShield,
      });

      // Scroll dashes & props
      for (const d of dashes) {
        d.position.z += moveDz;
        if (d.position.z > 10) d.position.z -= 20 * 6.5;
      }
      for (const p of props) {
        p.position.z += moveDz;
        if (p.position.z > 10) p.position.z -= 16 * 8;
      }

      // Move pickups & check collisions
      for (let i = pickups.length - 1; i >= 0; i--) {
        const pk = pickups[i];
        pk.z += moveDz;
        pk.mesh.position.z = pk.z;
        pk.mesh.rotation.y += dt * 3.2;
        pk.mesh.position.y = 1.2 + Math.sin(now * 0.005 + i) * 0.16;

        // Magnet pulls stars smoothly toward player
        if (pk.kind === 'star' && magnetTimer > 0 && pk.z > -18 && pk.z < 2.2) {
          pk.mesh.position.x += (playerX - pk.mesh.position.x) * Math.min(1, dt * 12);
          pk.z += dt * 10;
          pk.mesh.position.z = pk.z;
        }

        if (
          !pk.collected &&
          Math.abs(pk.z) < 1.35 &&
          Math.abs(pk.mesh.position.x - playerX) < 1.15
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

        if (pk.z > 9) {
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
            spawnBurst(new THREE.Vector3(playerX, 1.6, 0), 0x10b981, 18);
            showFeedback(`Benar! +${gained} Poin (Combo ×${combo})`, 'good');
          } else if (hasShield) {
            hasShield = false;
            shakeTimer = 0.25;
            playGameSfx('shield', mutedRef.current);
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

        if (wave.z > 10) {
          scene.remove(wave.group);
          gateWaves.splice(i, 1);
          const furthestZ = gateWaves.reduce((min, g) => Math.min(min, g.z), -20);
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
      camera.position.x += (playerX * 0.34 - camera.position.x) * Math.min(1, dt * 8) + shakeX;
      camera.position.y = 4.4 + shakeY;
      camera.lookAt(playerX * 0.22, 1.45, -13);

      renderer.render(scene, camera);

      // Project the next unresolved gate wave's 3 answer labels to screen coords
      const nextWave = gateWaves.find((w) => !w.resolved && w.z < -2.2 && w.z > -54);
      if (nextWave) {
        const cw = container.clientWidth || window.innerWidth;
        const ch = container.clientHeight || window.innerHeight;
        const projected: ProjectedLabel[] = [];
        for (let lane = 0; lane < 3; lane++) {
          projVec.set(LANE_X[lane], 3.35, nextWave.z);
          projVec.project(camera);
          const sx = (projVec.x * 0.5 + 0.5) * cw;
          const sy = (-projVec.y * 0.5 + 0.5) * ch;
          const dist = Math.max(4, Math.abs(nextWave.z));
          const scale = Math.max(0.68, Math.min(1.06, 22 / dist));
          projected.push({
            x: sx,
            y: sy,
            scale,
            visible: projVec.z < 1 && sy > 110 && sy < ch - 40,
            text: nextWave.question.options[lane],
            letter: LANE_LETTERS[lane],
          });
        }
        setGateLabels(projected);
      } else {
        setGateLabels([]);
      }

      // Periodic HUD state sync (~12fps to keep React ultra-light)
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
      window.removeEventListener('resize', onResize);
      if (feedbackTimeoutRef.current) window.clearTimeout(feedbackTimeoutRef.current);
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
      activeQuestion: null,
      bannerFeedback: null,
      isGameOver: false,
    });
    setRunKey((k) => k + 1);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1E1B4B] overflow-hidden select-none touch-none"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      {/* 3D WebGL Canvas */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Red Damage Flash Overlay */}
      {damageFlash && (
        <div className="pointer-events-none fixed inset-0 bg-rose-500/35 z-20 transition-opacity" />
      )}

      {/* Projected 3D Gate Answer Pills */}
      <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
        {gateLabels.map((lbl, idx) =>
          lbl.visible ? (
            <div
              key={idx}
              style={{
                transform: `translate(-50%, -50%) translate3d(${lbl.x}px, ${lbl.y}px, 0) scale(${lbl.scale})`,
              }}
              className={`absolute top-0 left-0 max-w-[132px] px-2.5 py-1.5 rounded-xl text-center shadow-lg border backdrop-blur-md ${
                idx === 0
                  ? 'bg-indigo-600/90 border-indigo-300/70 text-white'
                  : idx === 1
                  ? 'bg-violet-600/90 border-violet-300/70 text-white'
                  : 'bg-teal-600/90 border-teal-300/70 text-white'
              }`}
            >
              <span className="inline-block text-[9px] font-black bg-white/20 px-1.5 py-0.2 rounded mr-1">
                {lbl.letter}
              </span>
              <span className="text-[11px] font-extrabold leading-tight break-words">
                {lbl.text}
              </span>
            </div>
          ) : null
        )}
      </div>

      {/* TOP HUD */}
      <div className="fixed top-0 inset-x-0 z-30 pt-notch px-3 sm:px-5 pb-2 pointer-events-none">
        <div className="max-w-2xl mx-auto space-y-2">
          {/* Bar 1: Controls, Lives, Score */}
          <div className="flex items-center justify-between gap-2 pointer-events-auto">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => navigate('/santri/game')}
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
                    ? 'bg-rose-500/40 border-rose-300/40 text-rose-100'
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
                <span className="ml-1 inline-flex items-center text-cyan-300 text-xs font-black">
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
                <span className="text-[11px] font-black px-2.5 py-0.5 rounded-full bg-sky-500/85 text-white shadow">
                  🐢 Slow {hud.slowSec}d
                </span>
              )}
              {hud.doubleSec > 0 && (
                <span className="text-[11px] font-black px-2.5 py-0.5 rounded-full bg-amber-500/90 text-slate-950 shadow">
                  ⚡ 2× Poin {hud.doubleSec}d
                </span>
              )}
              {hud.magnetSec > 0 && (
                <span className="text-[11px] font-black px-2.5 py-0.5 rounded-full bg-fuchsia-500/85 text-white shadow">
                  🧲 Magnet {hud.magnetSec}d
                </span>
              )}
              {hud.hasShield && (
                <span className="text-[11px] font-black px-2.5 py-0.5 rounded-full bg-cyan-500/85 text-slate-950 shadow">
                  🛡️ Perisai Siap
                </span>
              )}
            </div>
          )}

          {/* Question Card */}
          {hud.activeQuestion && !hud.isGameOver && (
            <div className="bg-white/95 backdrop-blur-md rounded-2xl p-3 shadow-xl border border-purple-200/80">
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
                {hud.activeQuestion.options.map((opt, idx) => (
                  <div
                    key={idx}
                    className={`rounded-xl px-2 py-1 text-center border text-[10px] sm:text-xs font-bold leading-tight ${
                      idx === 0
                        ? 'bg-indigo-50 border-indigo-200 text-indigo-800'
                        : idx === 1
                        ? 'bg-violet-50 border-violet-200 text-violet-800'
                        : 'bg-teal-50 border-teal-200 text-teal-800'
                    }`}
                  >
                    <span className="font-black mr-1">{LANE_LETTERS[idx]}.</span>
                    {opt}
                  </div>
                ))}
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
        <div className="pointer-events-none fixed bottom-8 inset-x-0 z-20 flex justify-center px-4">
          <div className="bg-slate-900/75 border border-white/15 backdrop-blur-md text-white text-xs font-bold px-4 py-2 rounded-full shadow-lg animate-pulse">
            👈 Geser Kiri / Kanan untuk pindah jalur 👉
          </div>
        </div>
      )}

      {/* Pause Modal */}
      {paused && !hud.isGameOver && (
        <div className="fixed inset-0 z-40 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 w-full max-w-xs text-center shadow-2xl space-y-4">
            <h2 className="text-xl font-black text-slate-900">Game Dijeda</h2>
            <p className="text-xs text-slate-500">
              Skor sementara: <strong className="text-[#5A29D6]">{hud.score.toLocaleString('id-ID')}</strong>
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
                onClick={() => navigate('/santri/game')}
                className="w-full py-2.5 rounded-2xl bg-slate-100 text-slate-600 font-bold text-xs active:scale-95 cursor-pointer"
              >
                Kembali ke Portal Game
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Game Over Modal */}
      {hud.isGameOver && (
        <div className="fixed inset-0 z-40 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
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
                  {saveResult.newAllTime
                    ? 'Rekor All-Time Baru!'
                    : 'Rekor Bulanan Baru!'}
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
                onClick={() => navigate('/santri/game')}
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
