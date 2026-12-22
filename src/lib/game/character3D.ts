import * as THREE from 'three';

export type CharacterGender = 'putra' | 'putri';
export type CharacterAccessory = 'none' | 'glasses' | 'backpack' | 'star_aura';

export interface StudentCharacterConfig {
  gender: CharacterGender;
  skinColor: string;
  outfitColor: string;
  headwearColor: string;
  accessory: CharacterAccessory;
}

export const DEFAULT_CHARACTER_CONFIG: StudentCharacterConfig = {
  gender: 'putra',
  skinColor: '#F2C19E',
  outfitColor: '#7C3AED',
  headwearColor: '#1E1B4B',
  accessory: 'none',
};

export const SKIN_PRESETS = [
  { name: 'Cerah', hex: '#FAD6B8' },
  { name: 'Kuning Langsat', hex: '#F2C19E' },
  { name: 'Sawo Matang', hex: '#C98E62' },
  { name: 'Cokelat Hangat', hex: '#8D5524' },
];

export const OUTFIT_PRESETS = [
  { name: 'Ungu TPQ', hex: '#7C3AED' },
  { name: 'Hijau Zamrud', hex: '#059669' },
  { name: 'Biru Langit', hex: '#2563EB' },
  { name: 'Merah Marun', hex: '#BE123C' },
  { name: 'Putih Bersih', hex: '#F1F5F9' },
  { name: 'Kuning Emas', hex: '#D97706' },
];

export const HEADWEAR_PRESETS = [
  { name: 'Hitam Peci', hex: '#1E1B4B' },
  { name: 'Putih', hex: '#F8FAFC' },
  { name: 'Ungu Muda', hex: '#A78BFA' },
  { name: 'Toska', hex: '#0D9488' },
  { name: 'Pink Lembut', hex: '#EC4899' },
  { name: 'Emas', hex: '#CA8A04' },
];

export const ACCESSORY_PRESETS: { id: CharacterAccessory; label: string }[] = [
  { id: 'none', label: 'Polos' },
  { id: 'glasses', label: 'Kacamata' },
  { id: 'backpack', label: 'Tas Ransel' },
  { id: 'star_aura', label: 'Aura Bintang' },
];

export interface Character3DRig {
  group: THREE.Group;
  bodyRoot: THREE.Group;
  headGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  shieldMesh: THREE.Mesh;
  starAuraGroup: THREE.Group | null;
  updateAnimation: (
    dt: number,
    opts: {
      mode: 'idle' | 'run';
      speedFactor?: number;
      bankAngle?: number;
      celebrateTimer?: number;
      hurtTimer?: number;
      hasShield?: boolean;
    }
  ) => void;
  dispose: () => void;
}

export function buildCharacter3D(rawConfig?: Partial<StudentCharacterConfig>): Character3DRig {
  const cfg: StudentCharacterConfig = { ...DEFAULT_CHARACTER_CONFIG, ...rawConfig };

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const skinMat = trackMat(
    new THREE.MeshStandardMaterial({ color: cfg.skinColor, roughness: 0.65, metalness: 0.05 })
  );
  const outfitMat = trackMat(
    new THREE.MeshStandardMaterial({ color: cfg.outfitColor, roughness: 0.55, metalness: 0.08 })
  );
  const headwearMat = trackMat(
    new THREE.MeshStandardMaterial({ color: cfg.headwearColor, roughness: 0.5, metalness: 0.1 })
  );
  const pantsMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: cfg.gender === 'putra' ? '#1E293B' : cfg.outfitColor,
      roughness: 0.65,
    })
  );
  const shoeMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#0F172A', roughness: 0.4, metalness: 0.15 })
  );
  const shoeSoleMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.5 })
  );
  const eyeMat = trackMat(new THREE.MeshStandardMaterial({ color: '#0F172A', roughness: 0.2 }));
  const eyeShineMat = trackMat(new THREE.MeshBasicMaterial({ color: '#FFFFFF' }));
  const blushMat = trackMat(
    new THREE.MeshBasicMaterial({ color: '#FB7185', transparent: true, opacity: 0.45 })
  );
  const accentGoldMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#FBBF24', roughness: 0.3, metalness: 0.5 })
  );

  const group = new THREE.Group();
  const bodyRoot = new THREE.Group();
  group.add(bodyRoot);

  // ── TORSO ────────────────────────────────────────────────────────────────
  if (cfg.gender === 'putra') {
    const torso = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.68, 0.78, 0.38)), outfitMat);
    torso.position.y = 1.08;
    torso.castShadow = true;
    bodyRoot.add(torso);

    // Koko collar + button strip
    const collar = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.18, 0.2, 0.1, 14)),
      headwearMat
    );
    collar.position.set(0, 1.49, 0);
    bodyRoot.add(collar);

    const buttonStrip = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.08, 0.42, 0.04)),
      accentGoldMat
    );
    buttonStrip.position.set(0, 1.24, 0.19);
    bodyRoot.add(buttonStrip);
  } else {
    // Putri: slim inner torso + flared gamis skirt + seamless hijab shoulder/chest drape
    const upperTorso = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.48, 0.48, 0.28)), outfitMat);
    upperTorso.position.y = 1.15;
    upperTorso.castShadow = true;
    bodyRoot.add(upperTorso);

    const skirt = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.28, 0.47, 0.78, 20)),
      outfitMat
    );
    skirt.position.y = 0.62;
    skirt.castShadow = true;
    bodyRoot.add(skirt);

    // Decorative waist belt
    const belt = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.305, 0.315, 0.075, 20)),
      accentGoldMat
    );
    belt.position.y = 0.99;
    bodyRoot.add(belt);

    // Hijab neck & chest/shoulder drape anchored to bodyRoot so torso never clips through
    const hijabNeck = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.22, 0.3, 0.22, 18)),
      headwearMat
    );
    hijabNeck.position.set(0, 1.54, -0.01);
    hijabNeck.castShadow = true;
    bodyRoot.add(hijabNeck);

    const hijabChestDrape = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.3, 0.43, 0.44, 20)),
      headwearMat
    );
    hijabChestDrape.position.set(0, 1.24, -0.01);
    hijabChestDrape.scale.set(1.02, 1, 0.78);
    hijabChestDrape.castShadow = true;
    bodyRoot.add(hijabChestDrape);

    // Rounded back hijab cape
    const hijabBackCape = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.34, 18, 14)),
      headwearMat
    );
    hijabBackCape.position.set(0, 1.32, -0.14);
    hijabBackCape.scale.set(1.05, 1.15, 0.65);
    hijabBackCape.castShadow = true;
    bodyRoot.add(hijabBackCape);

    // Gold hijab brooch pin cleanly on the front surface
    const pin = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.036, 10, 10)), accentGoldMat);
    pin.position.set(0, 1.37, 0.295);
    bodyRoot.add(pin);
  }

  // ── HEAD & FACE ──────────────────────────────────────────────────────────
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.78, 0);
  bodyRoot.add(headGroup);

  const headRadius = cfg.gender === 'putri' ? 0.3 : 0.33;
  const headMesh = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(headRadius, 20, 18)), skinMat);
  headMesh.castShadow = true;
  headGroup.add(headMesh);

  // Convention: character faces +Z locally.
  const faceZ = cfg.gender === 'putri' ? 0.265 : 0.29;
  const leftEye = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.042, 10, 10)), eyeMat);
  leftEye.position.set(-0.105, 0.03, faceZ);
  headGroup.add(leftEye);

  const rightEye = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.042, 10, 10)), eyeMat);
  rightEye.position.set(0.105, 0.03, faceZ);
  headGroup.add(rightEye);

  const lShine = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.015, 8, 8)), eyeShineMat);
  lShine.position.set(-0.09, 0.045, faceZ + 0.033);
  headGroup.add(lShine);

  const rShine = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.015, 8, 8)), eyeShineMat);
  rShine.position.set(0.12, 0.045, faceZ + 0.033);
  headGroup.add(rShine);

  // Cheeks
  const lBlush = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.042, 10)), blushMat);
  lBlush.position.set(-0.17, -0.04, faceZ + 0.002);
  lBlush.rotation.y = -0.35;
  headGroup.add(lBlush);

  const rBlush = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.042, 10)), blushMat);
  rBlush.position.set(0.17, -0.04, faceZ + 0.002);
  rBlush.rotation.y = 0.35;
  headGroup.add(rBlush);

  // Smile
  const smile = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.056, 0.013, 8, 12, Math.PI)),
    eyeMat
  );
  smile.position.set(0, -0.068, faceZ + 0.012);
  smile.rotation.z = Math.PI;
  headGroup.add(smile);

  // ── HEADWEAR (Peci / Hijab) ──────────────────────────────────────────────
  if (cfg.gender === 'putra') {
    // Hair rim at back
    const hairMat = trackMat(new THREE.MeshStandardMaterial({ color: '#1F2937', roughness: 0.85 }));
    const hairBack = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.335, 16, 14, 0, Math.PI * 2, 0, Math.PI * 0.55)),
      hairMat
    );
    hairBack.rotation.x = -0.35;
    headGroup.add(hairBack);

    // Peci (traditional Indonesian cap)
    const peci = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.28, 0.31, 0.24, 18)),
      headwearMat
    );
    peci.position.set(0, 0.25, -0.02);
    peci.scale.set(0.95, 1, 1.12);
    peci.castShadow = true;
    headGroup.add(peci);

    const peciBand = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.312, 0.314, 0.04, 18)),
      accentGoldMat
    );
    peciBand.position.set(0, 0.15, -0.02);
    peciBand.scale.set(0.95, 1, 1.12);
    headGroup.add(peciBand);
  } else {
    // Hijab hood cleanly enclosing top, sides & back of head with crisp face frame
    const hijabDome = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.355, 22, 18)),
      headwearMat
    );
    hijabDome.position.set(0, 0.025, -0.065);
    hijabDome.scale.set(1.03, 1.04, 1.0);
    hijabDome.castShadow = true;
    headGroup.add(hijabDome);

    // Clean hijab rim/pet framing the face without clipping cheeks or forehead
    const hijabRim = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.285, 0.055, 12, 24)),
      headwearMat
    );
    hijabRim.position.set(0, 0.01, 0.145);
    hijabRim.scale.set(0.96, 1.02, 0.85);
    headGroup.add(hijabRim);
  }

  // ── ARMS ─────────────────────────────────────────────────────────────────
  const makeArm = (side: -1 | 1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * (cfg.gender === 'putri' ? 0.47 : 0.44), cfg.gender === 'putri' ? 1.32 : 1.38, 0);

    const sleeve = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.1, 0.095, 0.48, 12)),
      outfitMat
    );
    sleeve.position.y = -0.22;
    sleeve.castShadow = true;
    pivot.add(sleeve);

    const hand = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.09, 12, 12)), skinMat);
    hand.position.y = -0.49;
    pivot.add(hand);

    bodyRoot.add(pivot);
    return pivot;
  };

  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  // ── LEGS ─────────────────────────────────────────────────────────────────
  const makeLeg = (side: -1 | 1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.18, 0.68, 0);

    const legMesh = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.115, 0.1, 0.54, 12)),
      pantsMat
    );
    legMesh.position.y = -0.27;
    legMesh.castShadow = true;
    pivot.add(legMesh);

    const shoe = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 0.15, 0.34)), shoeMat);
    shoe.position.set(0, -0.58, 0.05);
    shoe.castShadow = true;
    pivot.add(shoe);

    const sole = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.23, 0.04, 0.35)), shoeSoleMat);
    sole.position.set(0, -0.65, 0.05);
    pivot.add(sole);

    bodyRoot.add(pivot);
    return pivot;
  };

  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  // ── ACCESSORIES ──────────────────────────────────────────────────────────
  let starAuraGroup: THREE.Group | null = null;

  if (cfg.accessory === 'glasses') {
    const frameMat = trackMat(
      new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.25, metalness: 0.7 })
    );
    const lensMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#38BDF8',
        transparent: true,
        opacity: 0.28,
        roughness: 0.1,
      })
    );
    [-0.115, 0.115].forEach((x) => {
      const ring = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.08, 0.014, 8, 18)), frameMat);
      ring.position.set(x, 0.03, 0.33);
      headGroup.add(ring);

      const lens = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.075, 16)), lensMat);
      lens.position.set(x, 0.03, 0.328);
      headGroup.add(lens);
    });
    const bridge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.07, 0.018, 0.018)), frameMat);
    bridge.position.set(0, 0.035, 0.33);
    headGroup.add(bridge);
  } else if (cfg.accessory === 'backpack') {
    const bagMat = trackMat(
      new THREE.MeshStandardMaterial({ color: '#F59E0B', roughness: 0.55, metalness: 0.1 })
    );
    const pocketMat = trackMat(
      new THREE.MeshStandardMaterial({ color: '#B45309', roughness: 0.6 })
    );
    const bag = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.48, 0.54, 0.24)), bagMat);
    bag.position.set(0, 1.12, -0.31);
    bag.castShadow = true;
    bodyRoot.add(bag);

    const pocket = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.36, 0.22, 0.08)), pocketMat);
    pocket.position.set(0, 0.98, -0.44);
    bodyRoot.add(pocket);
  } else if (cfg.accessory === 'star_aura') {
    starAuraGroup = new THREE.Group();
    starAuraGroup.position.y = 1.2;
    const starMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#FACC15',
        emissive: '#F59E0B',
        emissiveIntensity: 0.6,
        roughness: 0.2,
      })
    );
    const starGeo = trackGeo(new THREE.OctahedronGeometry(0.1, 0));
    for (let i = 0; i < 4; i++) {
      const angle = (i / 4) * Math.PI * 2;
      const star = new THREE.Mesh(starGeo, starMat);
      star.position.set(Math.cos(angle) * 0.78, Math.sin(angle * 2) * 0.15, Math.sin(angle) * 0.78);
      starAuraGroup.add(star);
    }
    bodyRoot.add(starAuraGroup);
  }

  // ── SHIELD BUBBLE (shown when Shield booster active) ─────────────────────
  const shieldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#22D3EE',
      emissive: '#06B6D4',
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.28,
      roughness: 0.1,
      side: THREE.DoubleSide,
    })
  );
  const shieldMesh = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(1.18, 22, 18)), shieldMat);
  shieldMesh.position.y = 1.12;
  shieldMesh.visible = false;
  group.add(shieldMesh);

  let phase = 0;

  const updateAnimation: Character3DRig['updateAnimation'] = (dt, opts) => {
    const speed = opts.speedFactor ?? 1;
    phase += dt * (opts.mode === 'run' ? 11.5 * speed : 2.6);

    if (opts.mode === 'run') {
      const swing = Math.sin(phase);
      const legAmp = cfg.gender === 'putri' ? 0.42 : 0.85;
      leftLeg.rotation.x = swing * legAmp;
      rightLeg.rotation.x = -swing * legAmp;
      leftArm.rotation.x = -swing * 0.85;
      rightArm.rotation.x = swing * 0.85;
      leftArm.rotation.z = 0.12;
      rightArm.rotation.z = -0.12;

      // Energetic Subway-Surfers running bounce + forward lean
      const bounce = Math.abs(Math.cos(phase)) * 0.14;
      bodyRoot.position.y = bounce;
      bodyRoot.rotation.x = 0.14;
      headGroup.rotation.y = Math.sin(phase * 0.5) * 0.06;
    } else {
      // Idle breathing
      leftLeg.rotation.x = 0;
      rightLeg.rotation.x = 0;
      leftArm.rotation.x = Math.sin(phase) * 0.08;
      rightArm.rotation.x = -Math.sin(phase) * 0.08;
      leftArm.rotation.z = 0.1;
      rightArm.rotation.z = -0.1;
      bodyRoot.position.y = Math.sin(phase) * 0.04;
      bodyRoot.rotation.x = 0;
      headGroup.rotation.y = Math.sin(phase * 0.6) * 0.12;
    }

    // Banking lean when switching lanes
    const targetBank = opts.bankAngle ?? 0;
    bodyRoot.rotation.z += (targetBank - bodyRoot.rotation.z) * Math.min(1, dt * 14);

    // Celebrate jump
    if ((opts.celebrateTimer ?? 0) > 0) {
      const t = opts.celebrateTimer!;
      bodyRoot.position.y += Math.sin(t * Math.PI * 2) * 0.35;
      bodyRoot.rotation.y = (1 - t) * Math.PI * 2;
    } else if ((opts.hurtTimer ?? 0) > 0) {
      const t = opts.hurtTimer!;
      bodyRoot.rotation.z += Math.sin(t * 45) * 0.22;
      bodyRoot.rotation.y = 0;
    } else {
      bodyRoot.rotation.y = 0;
    }

    if (starAuraGroup) {
      starAuraGroup.rotation.y += dt * 2.2;
    }

    shieldMesh.visible = Boolean(opts.hasShield);
    if (shieldMesh.visible) {
      shieldMesh.rotation.y += dt * 1.4;
      const pulse = 1 + Math.sin(phase * 1.5) * 0.035;
      shieldMesh.scale.set(pulse, pulse, pulse);
    }
  };

  const dispose = () => {
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
  };

  return {
    group,
    bodyRoot,
    headGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    shieldMesh,
    starAuraGroup,
    updateAnimation,
    dispose,
  };
}
