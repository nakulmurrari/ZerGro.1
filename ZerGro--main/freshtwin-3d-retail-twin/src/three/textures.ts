import * as THREE from 'three';
import { LiveSkuState } from '../types/twin';

export interface SupermarketTextures {
  floorColor: THREE.CanvasTexture;
  floorRoughness: THREE.CanvasTexture;
  warehouseFloor: THREE.CanvasTexture;
  woodOak: THREE.CanvasTexture;
  brushedSteel: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  disposables: THREE.Texture[];
}

function finalizeTexture(
  tex: THREE.CanvasTexture,
  anisotropy: number,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.anisotropy = Math.min(8, Math.max(1, anisotropy));
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

export function createSupermarketTextures(maxAnisotropy: number): SupermarketTextures {
  const disposables: THREE.Texture[] = [];

  // 1. Bright polished terrazzo store floor
  const floorCanvas = document.createElement('canvas');
  floorCanvas.width = 512;
  floorCanvas.height = 512;
  const fCtx = floorCanvas.getContext('2d')!;
  fCtx.fillStyle = '#eef2f6';
  fCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 700; i++) {
    const x = Math.abs((Math.sin(i * 12.9898) * 43758.5453) % 1) * 512;
    const y = Math.abs((Math.sin(i * 78.233) * 43758.5453) % 1) * 512;
    fCtx.fillStyle = i % 3 === 0 ? '#cbd5e1' : i % 3 === 1 ? '#e2e8f0' : '#ffffff';
    fCtx.fillRect(x, y, 2, 2);
  }

  fCtx.strokeStyle = '#d1d9e4';
  fCtx.lineWidth = 3;
  fCtx.strokeRect(1.5, 1.5, 253, 253);
  fCtx.strokeRect(257.5, 1.5, 253, 253);
  fCtx.strokeRect(1.5, 257.5, 253, 253);
  fCtx.strokeRect(257.5, 257.5, 253, 253);

  const floorColor = finalizeTexture(
    new THREE.CanvasTexture(floorCanvas),
    maxAnisotropy,
    true,
    10,
    7,
  );
  disposables.push(floorColor);

  // 2. Floor roughness map
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 256;
  roughCanvas.height = 256;
  const rCtx = roughCanvas.getContext('2d')!;
  rCtx.fillStyle = '#5a5a5a';
  rCtx.fillRect(0, 0, 256, 256);
  rCtx.strokeStyle = '#d4d4d4';
  rCtx.lineWidth = 4;
  rCtx.strokeRect(0, 0, 128, 128);
  rCtx.strokeRect(128, 0, 128, 128);
  rCtx.strokeRect(0, 128, 128, 128);
  rCtx.strokeRect(128, 128, 128, 128);

  const floorRoughness = finalizeTexture(
    new THREE.CanvasTexture(roughCanvas),
    maxAnisotropy,
    false,
    10,
    7,
  );
  disposables.push(floorRoughness);

  // 3. Warehouse concrete floor
  const whCanvas = document.createElement('canvas');
  whCanvas.width = 512;
  whCanvas.height = 512;
  const wCtx = whCanvas.getContext('2d')!;
  wCtx.fillStyle = '#cbd5e1';
  wCtx.fillRect(0, 0, 512, 512);
  wCtx.fillStyle = '#f59e0b';
  wCtx.fillRect(0, 488, 512, 12);
  wCtx.fillStyle = '#334155';
  for (let x = 0; x < 512; x += 48) {
    wCtx.fillRect(x, 488, 22, 12);
  }
  const warehouseFloor = finalizeTexture(
    new THREE.CanvasTexture(whCanvas),
    maxAnisotropy,
    true,
    6,
    2,
  );
  disposables.push(warehouseFloor);

  // 4. Warm oak wood texture
  const woodCanvas = document.createElement('canvas');
  woodCanvas.width = 256;
  woodCanvas.height = 256;
  const wdCtx = woodCanvas.getContext('2d')!;
  wdCtx.fillStyle = '#bf8f60';
  wdCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    wdCtx.fillStyle = y % 64 === 0 ? '#b78556' : '#c6976a';
    wdCtx.fillRect(0, y, 256, 30);
    wdCtx.fillStyle = '#8b5e34';
    wdCtx.fillRect(0, y + 30, 256, 2);
  }
  const woodOak = finalizeTexture(
    new THREE.CanvasTexture(woodCanvas),
    maxAnisotropy,
    true,
    2,
    2,
  );
  disposables.push(woodOak);

  // 5. Brushed steel texture
  const steelCanvas = document.createElement('canvas');
  steelCanvas.width = 256;
  steelCanvas.height = 256;
  const sCtx = steelCanvas.getContext('2d')!;
  sCtx.fillStyle = '#d4dbe3';
  sCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    sCtx.fillStyle = y % 4 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(100,116,139,0.1)';
    sCtx.fillRect(0, y, 256, 1);
  }
  const brushedSteel = finalizeTexture(
    new THREE.CanvasTexture(steelCanvas),
    maxAnisotropy,
    true,
  );
  disposables.push(brushedSteel);

  // 6. Soft radial contact shadow
  const shCanvas = document.createElement('canvas');
  shCanvas.width = 128;
  shCanvas.height = 128;
  const shCtx = shCanvas.getContext('2d')!;
  const grad = shCtx.createRadialGradient(64, 64, 8, 64, 64, 62);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.36)');
  grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.14)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  shCtx.fillStyle = grad;
  shCtx.fillRect(0, 0, 128, 128);
  const contactShadow = finalizeTexture(new THREE.CanvasTexture(shCanvas), 1, true);
  disposables.push(contactShadow);

  return {
    floorColor,
    floorRoughness,
    warehouseFloor,
    woodOak,
    brushedSteel,
    contactShadow,
    disposables,
  };
}

export function createZoneSignTexture(
  title: string,
  subtitle: string,
  accentHex: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 150;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 512, 150);

  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 16, 150);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 40px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 38, 56);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 24px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(subtitle, 38, 108);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

export function drawProductTagCanvas(
  canvas: HTMLCanvasElement,
  item: LiveSkuState,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const badgeColor =
    item.visualStatus === 'healthy'
      ? '#16a34a'
      : item.visualStatus === 'warning'
        ? '#d97706'
        : '#dc2626';

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Clean rounded dark card
  ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
  ctx.beginPath();
  ctx.roundRect(4, 4, canvas.width - 8, canvas.height - 8, 18);
  ctx.fill();

  ctx.strokeStyle = badgeColor;
  ctx.lineWidth = 6;
  ctx.stroke();

  // Status bar
  ctx.fillStyle = badgeColor;
  ctx.beginPath();
  ctx.roundRect(18, 18, 14, canvas.height - 36, 7);
  ctx.fill();

  // Product Name
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 32px "Plus Jakarta Sans", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${item.name} (${item.id})`, 48, 42);

  // Stock & Risk Summary
  const stockLabel =
    item.inventory <= 0
      ? 'OUT OF STOCK'
      : `${item.inventory} units · ${item.freshnessPct ?? 0}% fresh`;
  ctx.fillStyle = item.inventory <= 0 ? '#fca5a5' : '#cbd5e1';
  ctx.font = '600 24px "JetBrains Mono", monospace';
  ctx.fillText(stockLabel, 48, 86);
}

export function drawXRInspectorCanvas(
  canvas: HTMLCanvasElement,
  item: LiveSkuState | null,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);

  if (!item) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('3D Store Spatial View', 28, 56);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '400 20px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Point or pinch any product to inspect', 28, 108);
    ctx.fillText('stock, freshness, and AI recommendations.', 28, 140);
    return;
  }

  const statusColor =
    item.visualStatus === 'healthy'
      ? '#16a34a'
      : item.visualStatus === 'warning'
        ? '#d97706'
        : '#dc2626';

  ctx.fillStyle = statusColor;
  ctx.fillRect(0, 0, canvas.width, 16);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.fillText(`${item.storeId} · ${item.id} · ${item.freshnessRisk.toUpperCase()}`, 28, 52);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 32px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(item.name, 28, 96);

  const rows: Array<[string, string]> = [
    ['Inventory', `${item.inventory} units`],
    ['Freshness', item.freshnessPct !== null ? `${item.freshnessPct}%` : 'No Stock'],
    ['Predicted Demand', `${item.predictedDemand} units/day`],
    ['Coverage', `${item.coverageDays} days`],
    ['Price', `₹${item.effectivePriceInr}`],
  ];

  let y = 148;
  for (const [label, val] of rows) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 20px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(label, 28, y);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '600 20px "JetBrains Mono", monospace';
    ctx.fillText(val, 240, y);
    y += 42;
  }
}
