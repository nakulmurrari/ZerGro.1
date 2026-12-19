import * as THREE from 'three';
import { LiveSkuState, ProductId, VisualStatus } from '../types/twin';
import {
  createZoneSignTexture,
  drawProductTagCanvas,
  SupermarketTextures,
} from './textures';

export interface ProductVisualHandle {
  productId: ProductId;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  unitMeshes: THREE.Object3D[];
  beaconMaterial: THREE.MeshStandardMaterial;
  beaconRing: THREE.Mesh;
  shelfStripMaterial: THREE.MeshStandardMaterial;
  tagCanvas: HTMLCanvasElement;
  tagTexture: THREE.CanvasTexture;
  tagSprite: THREE.Sprite;
  baseY: number;
}

export interface SupermarketBuildResult {
  root: THREE.Group;
  productHandles: Map<ProductId, ProductVisualHandle>;
  hitMeshes: THREE.Mesh[];
  disposables: {
    geometries: THREE.BufferGeometry[];
    materials: THREE.Material[];
    textures: THREE.Texture[];
  };
}

const STATUS_COLORS: Record<VisualStatus, number> = {
  healthy: 0x16a34a,
  warning: 0xd97706,
  critical: 0xdc2626,
};

function trackGeo<T extends THREE.BufferGeometry>(
  geo: T,
  list: THREE.BufferGeometry[],
): T {
  list.push(geo);
  return geo;
}

function trackMat<T extends THREE.Material>(
  mat: T,
  list: THREE.Material[],
): T {
  list.push(mat);
  return mat;
}

function buildSignBoard(
  title: string,
  subtitle: string,
  accentHex: string,
  width: number,
  height: number,
  maxAnisotropy: number,
  geos: THREE.BufferGeometry[],
  mats: THREE.Material[],
  texturesOut: THREE.Texture[],
): THREE.Group {
  const group = new THREE.Group();
  const signTex = createZoneSignTexture(title, subtitle, accentHex, maxAnisotropy);
  texturesOut.push(signTex);

  const housingMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.6 }),
    mats,
  );
  const faceMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: signTex,
      roughness: 0.35,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: signTex,
      emissiveIntensity: 0.25,
    }),
    mats,
  );

  const frame = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(width, height, 0.08), geos),
    housingMat,
  );
  group.add(frame);

  const front = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(width - 0.06, height - 0.06), geos),
    faceMat,
  );
  front.position.z = 0.042;
  const back = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(width - 0.06, height - 0.06), geos),
    faceMat,
  );
  back.position.z = -0.042;
  back.rotation.y = Math.PI;
  group.add(front, back);

  return group;
}

function buildDisplayTable(
  width: number,
  depth: number,
  textures: SupermarketTextures,
  geos: THREE.BufferGeometry[],
  mats: THREE.Material[],
): THREE.Group {
  const group = new THREE.Group();
  const oakMat = trackMat(
    new THREE.MeshStandardMaterial({ map: textures.woodOak, roughness: 0.72, metalness: 0.04 }),
    mats,
  );
  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.7 }),
    mats,
  );
  const deckMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.3 }),
    mats,
  );

  const shadow = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(width + 0.5, depth + 0.5), geos),
    trackMat(
      new THREE.MeshBasicMaterial({
        map: textures.contactShadow,
        transparent: true,
        depthWrite: false,
        opacity: 0.45,
      }),
      mats,
    ),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  group.add(shadow);

  const legGeo = trackGeo(new THREE.BoxGeometry(0.08, 0.76, 0.08), geos);
  for (const lx of [-width / 2 + 0.14, width / 2 - 0.14]) {
    for (const lz of [-depth / 2 + 0.14, depth / 2 - 0.14]) {
      const leg = new THREE.Mesh(legGeo, steelMat);
      leg.position.set(lx, 0.38, lz);
      leg.castShadow = true;
      group.add(leg);
    }
  }

  const apron = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(width, 0.18, depth), geos),
    oakMat,
  );
  apron.position.y = 0.75;
  apron.castShadow = true;
  apron.receiveShadow = true;
  group.add(apron);

  const deck = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(width - 0.14, 0.05, depth - 0.14), geos),
    deckMat,
  );
  deck.position.y = 0.85;
  deck.receiveShadow = true;
  group.add(deck);

  return group;
}

function buildChilledDairyWall(
  width: number,
  textures: SupermarketTextures,
  geos: THREE.BufferGeometry[],
  mats: THREE.Material[],
): THREE.Group {
  const group = new THREE.Group();
  const shellMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.36, metalness: 0.65 }),
    mats,
  );
  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({ map: textures.brushedSteel, roughness: 0.25, metalness: 0.85 }),
    mats,
  );
  const glowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf0fdf4,
      emissive: new THREE.Color(0xdcfce7),
      emissiveIntensity: 0.35,
      roughness: 0.5,
    }),
    mats,
  );

  const base = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(width, 0.44, 1.3), geos),
    shellMat,
  );
  base.position.y = 0.22;
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);

  const backWall = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(width, 2.05, 0.14), geos),
    glowMat,
  );
  backWall.position.set(0, 1.46, -0.56);
  group.add(backWall);

  const canopy = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(width, 0.28, 1.32), geos),
    shellMat,
  );
  canopy.position.set(0, 2.55, 0);
  canopy.castShadow = true;
  group.add(canopy);

  const shelfGeo = trackGeo(new THREE.BoxGeometry(width - 0.3, 0.05, 1.0), geos);
  for (const sy of [0.56, 1.18, 1.78]) {
    const shelf = new THREE.Mesh(shelfGeo, steelMat);
    shelf.position.set(0, sy, -0.02);
    shelf.receiveShadow = true;
    group.add(shelf);
  }

  const mullionGeo = trackGeo(new THREE.BoxGeometry(0.06, 2.0, 0.06), geos);
  for (let x = -width / 2 + 0.1; x <= width / 2 - 0.08; x += (width - 0.2) / 3) {
    const mullion = new THREE.Mesh(mullionGeo, steelMat);
    mullion.position.set(x, 1.44, 0.58);
    group.add(mullion);
  }

  return group;
}

function buildCheckoutCounter(
  laneNumber: number,
  textures: SupermarketTextures,
  geos: THREE.BufferGeometry[],
  mats: THREE.Material[],
  texturesOut: THREE.Texture[],
  maxAnisotropy: number,
): THREE.Group {
  const group = new THREE.Group();
  const bodyMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.42, metalness: 0.18 }),
    mats,
  );
  const beltMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.82 }),
    mats,
  );
  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({ map: textures.brushedSteel, roughness: 0.24, metalness: 0.85 }),
    mats,
  );

  const cabinet = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.92, 0.86, 2.6), geos),
    bodyMat,
  );
  cabinet.position.y = 0.43;
  cabinet.castShadow = true;
  cabinet.receiveShadow = true;
  group.add(cabinet);

  const belt = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.56, 0.05, 1.6), geos),
    beltMat,
  );
  belt.position.set(0, 0.88, 0.3);
  group.add(belt);

  const scanner = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.66, 0.04, 0.52), geos),
    steelMat,
  );
  scanner.position.set(0, 0.88, -0.78);
  group.add(scanner);

  const pole = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 1.35, 10), geos),
    steelMat,
  );
  pole.position.set(0.36, 1.5, -0.9);
  group.add(pole);

  const signTex = createZoneSignTexture(`Lane ${laneNumber}`, 'Checkout', '#0d9488', maxAnisotropy);
  texturesOut.push(signTex);
  const pylon = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.54, 0.24, 0.08), geos),
    trackMat(
      new THREE.MeshStandardMaterial({
        map: signTex,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: signTex,
        emissiveIntensity: 0.22,
      }),
      mats,
    ),
  );
  pylon.position.set(0.36, 2.18, -0.9);
  group.add(pylon);

  return group;
}

function createProductGroup(
  item: LiveSkuState,
  textures: SupermarketTextures,
  geos: THREE.BufferGeometry[],
  mats: THREE.Material[],
  texturesOut: THREE.Texture[],
): ProductVisualHandle {
  const group = new THREE.Group();
  const unitMeshes: THREE.Object3D[] = [];

  const baseY =
    item.category === 'dairy' ? 0.59 : item.category === 'bakery' ? 0.88 : 0.88;

  group.position.set(item.worldPos[0], baseY, item.worldPos[2]);
  if (item.rotationY) group.rotation.y = item.rotationY;

  const crateMat = trackMat(
    new THREE.MeshStandardMaterial({ map: textures.woodOak, roughness: 0.78, metalness: 0.04 }),
    mats,
  );

  const addCrate = (w: number, d: number, h: number) => {
    const crate = new THREE.Group();
    const bottom = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, 0.03, d), geos), crateMat);
    bottom.position.y = 0.015;
    crate.add(bottom);
    const fb = trackGeo(new THREE.BoxGeometry(w, h, 0.03), geos);
    const lr = trackGeo(new THREE.BoxGeometry(0.03, h, d), geos);
    const f = new THREE.Mesh(fb, crateMat);
    f.position.set(0, h / 2, d / 2 - 0.015);
    const b = new THREE.Mesh(fb, crateMat);
    b.position.set(0, h / 2, -d / 2 + 0.015);
    const l = new THREE.Mesh(lr, crateMat);
    l.position.set(-w / 2 + 0.015, h / 2, 0);
    const r = new THREE.Mesh(lr, crateMat);
    r.position.set(w / 2 - 0.015, h / 2, 0);
    crate.add(f, b, l, r);
    group.add(crate);
  };

  const id = item.id;
  if (id === 'P001' || id === 'P006') {
    // Milk cartons (P001) or Yogurt cups (P006)
    const isMilk = id === 'P001';
    const bodyMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: isMilk ? 0xf8fafc : 0xe0f2fe,
        roughness: 0.38,
      }),
      mats,
    );
    const bandMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: isMilk ? 0x2563eb : 0x0d9488,
        roughness: 0.45,
      }),
      mats,
    );
    const bodyGeo = trackGeo(
      isMilk
        ? new THREE.BoxGeometry(0.14, 0.28, 0.14)
        : new THREE.CylinderGeometry(0.09, 0.07, 0.16, 12),
      geos,
    );
    const topGeo = trackGeo(
      isMilk
        ? new THREE.ConeGeometry(0.1, 0.07, 4)
        : new THREE.CylinderGeometry(0.095, 0.095, 0.02, 12),
      geos,
    );
    const bandGeo = trackGeo(
      isMilk
        ? new THREE.BoxGeometry(0.145, 0.08, 0.145)
        : new THREE.CylinderGeometry(0.088, 0.08, 0.05, 12),
      geos,
    );

    for (let i = 0; i < 10; i++) {
      const unit = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo, bodyMat);
      body.position.y = isMilk ? 0.14 : 0.08;
      body.castShadow = true;
      const top = new THREE.Mesh(topGeo, isMilk ? bodyMat : bandMat);
      top.position.y = isMilk ? 0.31 : 0.17;
      if (isMilk) top.rotation.y = Math.PI / 4;
      const band = new THREE.Mesh(bandGeo, bandMat);
      band.position.y = isMilk ? 0.15 : 0.09;
      unit.add(body, top, band);
      unit.position.set(((i % 5) - 2) * 0.36, 0, Math.floor(i / 5) * 0.34 - 0.17);
      group.add(unit);
      unitMeshes.push(unit);
    }
  } else if (id === 'P002') {
    // Bread (P002)
    addCrate(1.3, 0.9, 0.16);
    const crustMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.78 }),
      mats,
    );
    const flourMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.9 }),
      mats,
    );
    const loafGeo = trackGeo(new THREE.CapsuleGeometry(0.09, 0.24, 6, 10), geos);
    const scoreGeo = trackGeo(new THREE.BoxGeometry(0.04, 0.02, 0.18), geos);
    for (let i = 0; i < 8; i++) {
      const loaf = new THREE.Group();
      const body = new THREE.Mesh(loafGeo, crustMat);
      body.rotation.x = Math.PI / 2;
      body.position.y = 0.085;
      body.castShadow = true;
      const score = new THREE.Mesh(scoreGeo, flourMat);
      score.position.y = 0.17;
      loaf.add(body, score);
      loaf.position.set(((i % 4) - 1.5) * 0.28, 0.03, Math.floor(i / 4) * 0.38 - 0.19);
      group.add(loaf);
      unitMeshes.push(loaf);
    }
  } else if (id === 'P005' || id === 'P004' || id === 'P008') {
    // Apples (P005), Tomatoes (P004), Strawberries (P008)
    addCrate(1.25, 0.9, 0.18);
    const color = id === 'P005' ? 0xdc2626 : id === 'P004' ? 0xef4444 : 0xe11d48;
    const fruitMat = trackMat(
      new THREE.MeshStandardMaterial({ color, roughness: 0.32, metalness: 0.04 }),
      mats,
    );
    const leafMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.65 }),
      mats,
    );
    const r = id === 'P008' ? 0.065 : 0.095;
    const bodyGeo = trackGeo(
      id === 'P008' ? new THREE.ConeGeometry(r, 0.14, 10) : new THREE.SphereGeometry(r, 12, 10),
      geos,
    );
    const leafGeo = trackGeo(new THREE.CylinderGeometry(0.025, 0.01, 0.03, 6), geos);

    for (let i = 0; i < 12; i++) {
      const itemGrp = new THREE.Group();
      const fruit = new THREE.Mesh(bodyGeo, fruitMat);
      if (id === 'P008') {
        fruit.rotation.x = Math.PI;
        fruit.position.y = 0.08;
      } else {
        fruit.position.y = 0.09;
      }
      fruit.castShadow = true;
      const leaf = new THREE.Mesh(leafGeo, leafMat);
      leaf.position.y = 0.17;
      itemGrp.add(fruit, leaf);
      itemGrp.position.set(((i % 4) - 1.5) * 0.26, 0.03, Math.floor(i / 4) * 0.24 - 0.24);
      group.add(itemGrp);
      unitMeshes.push(itemGrp);
    }
  } else if (id === 'P003') {
    // Bananas (P003)
    addCrate(1.25, 0.9, 0.16);
    const bananaMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45 }),
      mats,
    );
    const tipMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x713f12, roughness: 0.8 }),
      mats,
    );
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.1, 0.02, 0),
      new THREE.Vector3(0, 0.11, 0.02),
      new THREE.Vector3(0.11, 0.03, 0),
    ]);
    const tubeGeo = trackGeo(new THREE.TubeGeometry(curve, 10, 0.028, 7, false), geos);
    const tipGeo = trackGeo(new THREE.ConeGeometry(0.02, 0.035, 6), geos);
    for (let b = 0; b < 8; b++) {
      const bunch = new THREE.Group();
      for (let f = -1; f <= 1; f++) {
        const finger = new THREE.Mesh(tubeGeo, bananaMat);
        finger.position.z = f * 0.038;
        finger.castShadow = true;
        bunch.add(finger);
      }
      const tip = new THREE.Mesh(tipGeo, tipMat);
      tip.position.set(-0.11, 0.03, 0);
      tip.rotation.z = Math.PI / 3;
      bunch.add(tip);
      bunch.position.set(((b % 4) - 1.5) * 0.27, 0.05, Math.floor(b / 4) * 0.34 - 0.17);
      group.add(bunch);
      unitMeshes.push(bunch);
    }
  } else if (id === 'P007') {
    // Spinach packs (P007)
    addCrate(1.25, 0.9, 0.16);
    const leafMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.65 }),
      mats,
    );
    const trayMat = trackMat(
      new THREE.MeshPhysicalMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.42 }),
      mats,
    );
    const leafGeo = trackGeo(new THREE.DodecahedronGeometry(0.08, 0), geos);
    const boxGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.11, 0.28), geos);
    for (let i = 0; i < 8; i++) {
      const pack = new THREE.Group();
      const leaves = new THREE.Mesh(leafGeo, leafMat);
      leaves.scale.set(1.2, 0.7, 1.4);
      leaves.position.y = 0.06;
      const tray = new THREE.Mesh(boxGeo, trayMat);
      tray.position.y = 0.06;
      pack.add(leaves, tray);
      pack.position.set(((i % 4) - 1.5) * 0.28, 0.03, Math.floor(i / 4) * 0.35 - 0.17);
      group.add(pack);
      unitMeshes.push(pack);
    }
  } else if (id === 'P009') {
    // Carrots (P009)
    addCrate(1.25, 0.9, 0.18);
    const carrotMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.55 }),
      mats,
    );
    const topMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.7 }),
      mats,
    );
    const rootGeo = trackGeo(new THREE.ConeGeometry(0.04, 0.26, 8), geos);
    const leafGeo = trackGeo(new THREE.ConeGeometry(0.05, 0.1, 6), geos);
    for (let i = 0; i < 10; i++) {
      const bunch = new THREE.Group();
      const c1 = new THREE.Mesh(rootGeo, carrotMat);
      c1.rotation.z = Math.PI / 2;
      c1.position.y = 0.06;
      c1.castShadow = true;
      const leaves = new THREE.Mesh(leafGeo, topMat);
      leaves.rotation.z = -Math.PI / 2;
      leaves.position.set(0.16, 0.06, 0);
      bunch.add(c1, leaves);
      bunch.position.set(((i % 5) - 2) * 0.22, 0.03, Math.floor(i / 5) * 0.32 - 0.16);
      group.add(bunch);
      unitMeshes.push(bunch);
    }
  } else {
    // Mushrooms (P010)
    addCrate(1.2, 0.88, 0.16);
    const capMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xf5f5f4, roughness: 0.62 }),
      mats,
    );
    const stemMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.72 }),
      mats,
    );
    const capGeo = trackGeo(new THREE.SphereGeometry(0.085, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), geos);
    const stemGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.038, 0.09, 8), geos);
    for (let i = 0; i < 10; i++) {
      const mush = new THREE.Group();
      const stem = new THREE.Mesh(stemGeo, stemMat);
      stem.position.y = 0.045;
      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.y = 0.085;
      cap.castShadow = true;
      mush.add(stem, cap);
      mush.position.set(((i % 5) - 2) * 0.21, 0.03, Math.floor(i / 5) * 0.32 - 0.16);
      group.add(mush);
      unitMeshes.push(mush);
    }
  }

  // Status LED strip + Diamond Beacon
  const initColor = STATUS_COLORS[item.visualStatus];
  const shelfStripMaterial = trackMat(
    new THREE.MeshStandardMaterial({
      color: initColor,
      emissive: new THREE.Color(initColor),
      emissiveIntensity: 0.75,
      roughness: 0.25,
    }),
    mats,
  );
  const strip = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.1, 0.04, 0.05), geos),
    shelfStripMaterial,
  );
  strip.position.set(0, 0.02, 0.52);
  group.add(strip);

  const beaconMaterial = trackMat(
    new THREE.MeshStandardMaterial({
      color: initColor,
      emissive: new THREE.Color(initColor),
      emissiveIntensity: 0.7,
      roughness: 0.2,
    }),
    mats,
  );
  const beaconRing = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.13, 0), geos),
    beaconMaterial,
  );
  beaconRing.position.set(0, 0.75, 0);
  group.add(beaconRing);

  // Crisp 3D Floating Nameplate Sprite above product
  const tagCanvas = document.createElement('canvas');
  tagCanvas.width = 420;
  tagCanvas.height = 120;
  drawProductTagCanvas(tagCanvas, item);
  const tagTexture = new THREE.CanvasTexture(tagCanvas);
  tagTexture.colorSpace = THREE.SRGBColorSpace;
  texturesOut.push(tagTexture);

  const spriteMat = trackMat(
    new THREE.SpriteMaterial({ map: tagTexture, transparent: true, depthTest: true }),
    mats,
  );
  const tagSprite = new THREE.Sprite(spriteMat);
  tagSprite.position.set(0, 1.32, 0);
  tagSprite.scale.set(1.65, 0.47, 1);
  group.add(tagSprite);

  // Invisible raycast collision box on layer 1
  const hitMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.45, 1.35, 1.2), geos),
    trackMat(new THREE.MeshBasicMaterial({ visible: false }), mats),
  );
  hitMesh.position.set(0, 0.55, 0);
  hitMesh.layers.set(1);
  hitMesh.userData.productId = item.id;
  group.add(hitMesh);

  return {
    productId: item.id,
    group,
    hitMesh,
    unitMeshes,
    beaconMaterial,
    beaconRing,
    shelfStripMaterial,
    tagCanvas,
    tagTexture,
    tagSprite,
    baseY,
  };
}

export function buildSupermarketWorld(
  items: LiveSkuState[],
  textures: SupermarketTextures,
  maxAnisotropy: number,
): SupermarketBuildResult {
  const root = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const signTextures: THREE.Texture[] = [];
  const productHandles = new Map<ProductId, ProductVisualHandle>();
  const hitMeshes: THREE.Mesh[] = [];

  // 1. Bright Store Floor + Rear Receiving Bay + Exterior Plaza
  const salesFloor = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(20, 14), geos),
    trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.floorColor,
        roughnessMap: textures.floorRoughness,
        roughness: 0.82,
        metalness: 0.04,
      }),
      mats,
    ),
  );
  salesFloor.rotation.x = -Math.PI / 2;
  salesFloor.position.set(0, 0, 1);
  salesFloor.receiveShadow = true;
  root.add(salesFloor);

  const whFloor = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(20, 4.4), geos),
    trackMat(
      new THREE.MeshStandardMaterial({ map: textures.warehouseFloor, roughness: 0.78 }),
      mats,
    ),
  );
  whFloor.rotation.x = -Math.PI / 2;
  whFloor.position.set(0, 0.005, -8.2);
  whFloor.receiveShadow = true;
  root.add(whFloor);

  const plaza = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(70, 70), geos),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xdbe2ea, roughness: 0.92 }), mats),
  );
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.y = -0.025;
  plaza.receiveShadow = true;
  root.add(plaza);

  // 2. Perimeter Walls & Storefront Glass
  const wallMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85 }),
    mats,
  );
  const sideWallGeo = trackGeo(new THREE.BoxGeometry(0.28, 3.8, 18.4), geos);
  const leftW = new THREE.Mesh(sideWallGeo, wallMat);
  leftW.position.set(-10.1, 1.9, -1.2);
  const rightW = new THREE.Mesh(sideWallGeo, wallMat);
  rightW.position.set(10.1, 1.9, -1.2);
  const rearW = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(20.4, 3.8, 0.28), geos),
    wallMat,
  );
  rearW.position.set(0, 1.9, -10.4);
  root.add(leftW, rightW, rearW);

  // Partition between Store and Warehouse Receiving Bay
  const partL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.8, 3.6, 0.22), geos), wallMat);
  partL.position.set(-6.1, 1.8, -5.9);
  const partR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.8, 3.6, 0.22), geos), wallMat);
  partR.position.set(6.1, 1.8, -5.9);
  root.add(partL, partR);

  // Dock Door
  const dock = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(3.4, 3.0, 0.14), geos),
    trackMat(
      new THREE.MeshStandardMaterial({ map: textures.brushedSteel, roughness: 0.35, metalness: 0.72 }),
      mats,
    ),
  );
  dock.position.set(0, 1.5, -10.24);
  root.add(dock);

  // 3. Instanced Ceiling LED Panels
  const ledGeo = trackGeo(new THREE.BoxGeometry(2.4, 0.08, 0.22), geos);
  const ledMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0xf8fafc),
      emissiveIntensity: 1.1,
    }),
    mats,
  );
  const leds = new THREE.InstancedMesh(ledGeo, ledMat, 9);
  const dummy = new THREE.Object3D();
  let lIdx = 0;
  for (const lx of [-5.5, 0, 5.5]) {
    for (const lz of [-3.2, 0.8, 4.8]) {
      dummy.position.set(lx, 3.9, lz);
      dummy.updateMatrix();
      leds.setMatrixAt(lIdx++, dummy.matrix);
    }
  }
  leds.instanceMatrix.needsUpdate = true;
  leds.computeBoundingSphere();
  root.add(leds);

  // 4. Display Tables for Produce & Bakery
  for (const [tx, tz] of [
    [-6.4, 1.4],
    [-3.8, 1.4],
    [-1.0, 1.4],
    [-6.4, -1.4],
    [-3.8, -1.4],
    [-1.0, -1.4],
    [2.2, -0.2],
  ]) {
    const tbl = buildDisplayTable(1.85, 1.35, textures, geos, mats);
    tbl.position.set(tx, 0, tz);
    root.add(tbl);
  }

  const bakeryCounter = buildDisplayTable(2.2, 1.45, textures, geos, mats);
  bakeryCounter.rotation.y = Math.PI / 2;
  bakeryCounter.position.set(6.4, 0, -2.8);
  root.add(bakeryCounter);

  // 5. Dairy Chilled Wall (Milk P001 + Yogurt P006)
  const dairyCase = buildChilledDairyWall(8.2, textures, geos, mats);
  dairyCase.position.set(-2.0, 0, -4.65);
  root.add(dairyCase);

  // 6. Checkout Lanes (Front)
  for (const [i, cx] of [-5.2, -1.0, 3.2].entries()) {
    const lane = buildCheckoutCounter(
      i + 1,
      textures,
      geos,
      mats,
      signTextures,
      maxAnisotropy,
    );
    lane.position.set(cx, 0, 5.4);
    root.add(lane);
  }

  // 7. Overhead Section Signs
  const signs: Array<{
    title: string;
    subtitle: string;
    accent: string;
    pos: [number, number, number];
    rotY?: number;
  }> = [
    { title: 'Fresh Produce', subtitle: 'Fruits & Vegetables', accent: '#16a34a', pos: [-3.8, 2.95, 0.0] },
    { title: 'Dairy & Chilled', subtitle: 'Milk · Yogurt', accent: '#2563eb', pos: [-2.0, 3.1, -4.6] },
    { title: 'Fresh Bakery', subtitle: 'Daily Bread', accent: '#d97706', pos: [6.4, 2.95, -2.8], rotY: -Math.PI / 2 },
    { title: 'Receiving Dock', subtitle: 'Next-Day Deliveries', accent: '#f59e0b', pos: [0, 3.1, -6.4] },
  ];
  for (const s of signs) {
    const board = buildSignBoard(
      s.title,
      s.subtitle,
      s.accent,
      2.5,
      0.74,
      maxAnisotropy,
      geos,
      mats,
      signTextures,
    );
    board.position.set(...s.pos);
    if (s.rotY) board.rotation.y = s.rotY;
    root.add(board);
  }

  // 8. Interactive Product Groups (P001 - P010)
  for (const item of items) {
    const handle = createProductGroup(item, textures, geos, mats, signTextures);
    root.add(handle.group);
    productHandles.set(item.id, handle);
    hitMeshes.push(handle.hitMesh);
  }

  return {
    root,
    productHandles,
    hitMeshes,
    disposables: {
      geometries: geos,
      materials: mats,
      textures: signTextures,
    },
  };
}
