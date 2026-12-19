import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { XRControllerModelFactory } from 'three/addons/webxr/XRControllerModelFactory.js';
import { XRHandModelFactory } from 'three/addons/webxr/XRHandModelFactory.js';
import {
  CameraZone,
  LiveSkuState,
  ProductId,
  VisualStatus,
  WeatherCondition,
} from '../types/twin';
import {
  buildSupermarketWorld,
  ProductVisualHandle,
  SupermarketBuildResult,
} from './models';
import {
  createSupermarketTextures,
  drawProductTagCanvas,
  drawXRInspectorCanvas,
  SupermarketTextures,
} from './textures';

const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3C = new THREE.Vector3();
const _tempMat4 = new THREE.Matrix4();

const ZONE_CAMERA_PRESETS: Record<
  CameraZone,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  overview: { pos: [0.4, 11.2, 13.8], target: [-0.5, 0.8, -0.6] },
  produce: { pos: [-3.6, 5.4, 6.2], target: [-3.6, 0.9, 0.0] },
  dairy: { pos: [-2.0, 4.6, 1.4], target: [-2.0, 1.2, -4.6] },
  bakery: { pos: [2.2, 4.2, 1.2], target: [6.4, 1.0, -2.8] },
  checkout: { pos: [-1.0, 4.5, 10.6], target: [-1.0, 0.9, 5.4] },
  warehouse: { pos: [0.0, 5.2, -2.4], target: [0.0, 1.2, -8.2] },
};

const STATUS_HEX: Record<VisualStatus, number> = {
  healthy: 0x16a34a,
  warning: 0xd97706,
  critical: 0xdc2626,
};

export interface SupermarketSceneCallbacks {
  onSelectProduct: (id: ProductId | null) => void;
  onHoverProduct: (id: ProductId | null, screenPos?: { x: number; y: number }) => void;
  onXrSupportDetected: (supported: boolean, mode: 'immersive-vr' | 'immersive-ar' | null) => void;
  onXrSessionChange: (active: boolean) => void;
  onContextLost: (lost: boolean) => void;
}

export class SupermarketSceneController {
  private container: HTMLElement;
  private callbacks: SupermarketSceneCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private raycaster: THREE.Raycaster;
  private pointer = new THREE.Vector2();
  private textures: SupermarketTextures;
  private world: SupermarketBuildResult;
  private keyLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private envRT: THREE.WebGLRenderTarget;

  private selectionRing: THREE.Mesh;
  private hoverRing: THREE.Mesh;

  private selectedProductId: ProductId | null = null;
  private hoveredProductId: ProductId | null = null;
  private riskFilter: 'all' | VisualStatus = 'all';
  private currentItemsMap = new Map<ProductId, LiveSkuState>();

  private cameraTransitionActive = false;
  private targetCamPos = new THREE.Vector3();
  private targetLookAt = new THREE.Vector3();

  private keysDown = new Set<string>();
  private pointerDownPos = new THREE.Vector2();
  private lastHoverRaycast = 0;

  private xrMode: 'immersive-vr' | 'immersive-ar' | null = null;
  private xrSpatialPanel: THREE.Mesh;
  private xrCanvas: HTMLCanvasElement;
  private xrCanvasTex: THREE.CanvasTexture;

  private frameId = 0;
  private disposed = false;
  private lastTime = performance.now();

  constructor(
    container: HTMLElement,
    initialItems: LiveSkuState[],
    callbacks: SupermarketSceneCallbacks,
  ) {
    this.container = container;
    this.callbacks = callbacks;

    this.isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.xr.enabled = true;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const bgHex = 0xe2e8f0;
    this.scene.background = new THREE.Color(bgHex);
    this.scene.fog = new THREE.FogExp2(bgHex, 0.012);

    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    pmremGenerator.dispose();

    this.camera = new THREE.PerspectiveCamera(45, width / height, 0.2, 140);
    this.camera.position.set(...ZONE_CAMERA_PRESETS.overview.pos);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.04;
    this.controls.minDistance = 2.4;
    this.controls.maxDistance = 30;
    this.controls.target.set(...ZONE_CAMERA_PRESETS.overview.target);
    this.controls.update();

    this.controls.addEventListener('start', () => {
      this.cameraTransitionActive = false;
    });

    this.hemiLight = new THREE.HemisphereLight(0xf0f7ff, 0xcbd5e1, 1.0);
    this.hemiLight.position.set(0, 20, 0);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff4e0, 1.35);
    this.keyLight.position.set(12, 18, 12);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.width = 2048;
    this.keyLight.shadow.mapSize.height = 2048;
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 50;
    this.keyLight.shadow.camera.left = -14;
    this.keyLight.shadow.camera.right = 14;
    this.keyLight.shadow.camera.top = 14;
    this.keyLight.shadow.camera.bottom = -14;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);

    const rimLight = new THREE.DirectionalLight(0xdbeafe, 0.55);
    rimLight.position.set(-14, 10, -12);
    this.scene.add(rimLight);

    const maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createSupermarketTextures(maxAnisotropy);
    this.world = buildSupermarketWorld(initialItems, this.textures, maxAnisotropy);
    this.scene.add(this.world.root);

    this.selectionRing = new THREE.Mesh(
      new THREE.RingGeometry(0.68, 0.8, 32),
      new THREE.MeshBasicMaterial({
        color: 0x0f766e,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.92,
      }),
    );
    this.selectionRing.rotation.x = -Math.PI / 2;
    this.selectionRing.visible = false;
    this.scene.add(this.selectionRing);

    this.hoverRing = new THREE.Mesh(
      new THREE.RingGeometry(0.66, 0.74, 28),
      new THREE.MeshBasicMaterial({
        color: 0x0284c7,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.75,
      }),
    );
    this.hoverRing.rotation.x = -Math.PI / 2;
    this.hoverRing.visible = false;
    this.scene.add(this.hoverRing);

    this.raycaster = new THREE.Raycaster();
    this.raycaster.layers.set(1);

    this.xrCanvas = document.createElement('canvas');
    this.xrCanvas.width = 640;
    this.xrCanvas.height = 380;
    this.xrCanvasTex = new THREE.CanvasTexture(this.xrCanvas);
    this.xrCanvasTex.colorSpace = THREE.SRGBColorSpace;
    drawXRInspectorCanvas(this.xrCanvas, null);
    this.xrCanvasTex.needsUpdate = true;

    this.xrSpatialPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(1.15, 0.68),
      new THREE.MeshBasicMaterial({ map: this.xrCanvasTex, side: THREE.DoubleSide }),
    );
    this.xrSpatialPanel.position.set(0, 1.75, -1.6);
    this.xrSpatialPanel.visible = false;
    this.scene.add(this.xrSpatialPanel);

    this.setupWebXR();
    this.updateInventoryVisuals(initialItems);
    this.bindEvents();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.startLoop();
  }

  private setupWebXR() {
    const controllerModelFactory = new XRControllerModelFactory();
    const handModelFactory = new XRHandModelFactory();

    const laserGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, -6),
    ]);
    const laserMat = new THREE.LineBasicMaterial({ color: 0x0d9488 });

    for (let i = 0; i < 2; i++) {
      const controller = this.renderer.xr.getController(i);
      const line = new THREE.Line(laserGeo, laserMat);
      controller.add(line);
      controller.addEventListener('selectstart', () => this.onXrSelect(controller));
      this.scene.add(controller);

      const grip = this.renderer.xr.getControllerGrip(i);
      grip.add(controllerModelFactory.createControllerModel(grip));
      this.scene.add(grip);

      const hand = this.renderer.xr.getHand(i);
      hand.add(handModelFactory.createHandModel(hand, 'mesh'));
      this.scene.add(hand);
    }

    if (typeof navigator !== 'undefined' && 'xr' in navigator && navigator.xr) {
      navigator.xr
        .isSessionSupported('immersive-ar')
        .then((ar) => {
          if (ar) {
            this.xrMode = 'immersive-ar';
            this.callbacks.onXrSupportDetected(true, 'immersive-ar');
            return;
          }
          return navigator.xr?.isSessionSupported('immersive-vr').then((vr) => {
            this.xrMode = vr ? 'immersive-vr' : null;
            this.callbacks.onXrSupportDetected(Boolean(vr), vr ? 'immersive-vr' : null);
          });
        })
        .catch(() => this.callbacks.onXrSupportDetected(false, null));
    } else {
      this.callbacks.onXrSupportDetected(false, null);
    }
  }

  private onXrSelect(controller: THREE.XRTargetRaySpace) {
    _tempMat4.identity().extractRotation(controller.matrixWorld);
    this.raycaster.ray.origin.setFromMatrixPosition(controller.matrixWorld);
    this.raycaster.ray.direction.set(0, 0, -1).applyMatrix4(_tempMat4);

    const hits = this.raycaster.intersectObjects(this.world.hitMeshes, false);
    if (hits.length > 0) {
      const productId = hits[0].object.userData.productId as ProductId | undefined;
      if (productId) {
        this.selectProduct(productId);
        const item = this.currentItemsMap.get(productId) ?? null;
        if (item) {
          drawXRInspectorCanvas(this.xrCanvas, item);
          this.xrCanvasTex.needsUpdate = true;
          this.xrSpatialPanel.position.set(
            item.worldPos[0],
            1.9,
            item.worldPos[2] + 0.65,
          );
          this.xrSpatialPanel.lookAt(this.camera.position);
        }
      }
    }
  }

  public async toggleXRSession(): Promise<void> {
    if (!navigator.xr || !this.xrMode) return;
    const current = this.renderer.xr.getSession();
    if (current) {
      await current.end();
      return;
    }

    const session = await navigator.xr.requestSession(this.xrMode, {
      optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'],
    });
    session.addEventListener('end', () => {
      this.xrSpatialPanel.visible = false;
      this.callbacks.onXrSessionChange(false);
      this.startLoop();
    });

    this.xrSpatialPanel.visible = true;
    this.callbacks.onXrSessionChange(true);
    this.stopNonXrLoop();
    await this.renderer.xr.setSession(session);
    this.renderer.setAnimationLoop(() => {
      this.animateStep(0.016);
      this.renderer.render(this.scene, this.camera);
    });
  }

  private bindEvents() {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('webglcontextlost', this.onContextLost);
    dom.addEventListener('webglcontextrestored', this.onContextRestored);

    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
  }

  private onContextLost = (e: Event) => {
    e.preventDefault();
    this.stopNonXrLoop();
    this.callbacks.onContextLost(true);
  };

  private onContextRestored = () => {
    this.callbacks.onContextLost(false);
    this.startLoop();
  };

  private onPointerDown = (e: PointerEvent) => {
    this.pointerDownPos.set(e.clientX, e.clientY);
  };

  private onPointerMove = (e: PointerEvent) => {
    const now = performance.now();
    if (now - this.lastHoverRaycast < 45) return;
    this.lastHoverRaycast = now;

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.world.hitMeshes, false);

    if (hits.length > 0) {
      const id = hits[0].object.userData.productId as ProductId;
      const handle = this.world.productHandles.get(id);
      if (handle) {
        this.hoveredProductId = id;
        this.renderer.domElement.style.cursor = 'pointer';
        this.hoverRing.visible = true;
        this.hoverRing.position.set(
          handle.group.position.x,
          handle.baseY + 0.025,
          handle.group.position.z,
        );
        this.callbacks.onHoverProduct(id, { x: e.clientX, y: e.clientY });
        return;
      }
    }

    if (this.hoveredProductId !== null) {
      this.hoveredProductId = null;
      this.renderer.domElement.style.cursor = 'grab';
      this.hoverRing.visible = false;
      this.callbacks.onHoverProduct(null);
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    const dist = Math.hypot(
      e.clientX - this.pointerDownPos.x,
      e.clientY - this.pointerDownPos.y,
    );
    if (dist > 6) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.world.hitMeshes, false);
    if (hits.length > 0) {
      const id = hits[0].object.userData.productId as ProductId;
      this.selectProduct(id);
    }
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement ||
      e.target instanceof HTMLSelectElement
    ) {
      return;
    }
    this.keysDown.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keysDown.delete(e.code);
  };

  private onResize = () => {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  public focusZone(zone: CameraZone) {
    const preset = ZONE_CAMERA_PRESETS[zone];
    this.targetCamPos.set(...preset.pos);
    this.targetLookAt.set(...preset.target);
    this.cameraTransitionActive = true;
  }

  public focusProduct(id: ProductId) {
    const handle = this.world.productHandles.get(id);
    if (!handle) return;
    const pos = handle.group.position;
    this.targetLookAt.set(pos.x, pos.y + 0.4, pos.z);
    const zOffset = pos.z < -3.5 ? 4.4 : 4.0;
    const xOffset = pos.x > 4 ? -3.0 : 1.4;
    this.targetCamPos.set(pos.x + xOffset, pos.y + 2.6, pos.z + zOffset);
    this.cameraTransitionActive = true;
  }

  public selectProduct(id: ProductId | null) {
    this.selectedProductId = id;
    if (!id) {
      this.selectionRing.visible = false;
      this.callbacks.onSelectProduct(null);
      drawXRInspectorCanvas(this.xrCanvas, null);
      this.xrCanvasTex.needsUpdate = true;
      return;
    }

    const handle = this.world.productHandles.get(id);
    if (handle) {
      this.selectionRing.visible = true;
      this.selectionRing.position.set(
        handle.group.position.x,
        handle.baseY + 0.03,
        handle.group.position.z,
      );
      const item = this.currentItemsMap.get(id);
      if (item) {
        (this.selectionRing.material as THREE.MeshBasicMaterial).color.setHex(
          STATUS_HEX[item.visualStatus],
        );
        drawXRInspectorCanvas(this.xrCanvas, item);
        this.xrCanvasTex.needsUpdate = true;
      }
    }
    this.callbacks.onSelectProduct(id);
  }

  public setRiskFilter(filter: 'all' | VisualStatus) {
    this.riskFilter = filter;
    this.applyFilterVisibility();
  }

  public setWeatherAtmosphere(weather: WeatherCondition) {
    if (weather === 'heatwave_38') {
      this.keyLight.color.setHex(0xffedd5);
      this.keyLight.intensity = 1.5;
    } else if (weather === 'cool_18') {
      this.keyLight.color.setHex(0xe0f2fe);
      this.keyLight.intensity = 1.2;
    } else if (weather === 'mild_24') {
      this.keyLight.color.setHex(0xf8fafc);
      this.keyLight.intensity = 1.3;
    } else {
      this.keyLight.color.setHex(0xfff4e0);
      this.keyLight.intensity = 1.35;
    }
  }

  public updateInventoryVisuals(items: LiveSkuState[]) {
    this.currentItemsMap.clear();
    for (const item of items) {
      this.currentItemsMap.set(item.id, item);
      const handle: ProductVisualHandle | undefined = this.world.productHandles.get(item.id);
      if (!handle) continue;

      const colorHex = STATUS_HEX[item.visualStatus];
      handle.beaconMaterial.color.setHex(colorHex);
      handle.beaconMaterial.emissive.setHex(colorHex);
      handle.shelfStripMaterial.color.setHex(colorHex);
      handle.shelfStripMaterial.emissive.setHex(colorHex);

      // Show 0 items when out of stock (empty crate!), or proportional units when stocked
      const ratio = Math.max(0, Math.min(1, item.inventory / item.maxCapacity));
      const totalUnits = handle.unitMeshes.length;
      const visibleCount =
        item.inventory <= 0 ? 0 : Math.max(1, Math.round(ratio * totalUnits));

      for (let i = 0; i < totalUnits; i++) {
        handle.unitMeshes[i].visible = i < visibleCount;
      }

      drawProductTagCanvas(handle.tagCanvas, item);
      handle.tagTexture.needsUpdate = true;

      if (this.selectedProductId === item.id) {
        (this.selectionRing.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
        drawXRInspectorCanvas(this.xrCanvas, item);
        this.xrCanvasTex.needsUpdate = true;
      }
    }

    this.applyFilterVisibility();
  }

  private applyFilterVisibility() {
    for (const [id, handle] of this.world.productHandles.entries()) {
      const item = this.currentItemsMap.get(id);
      if (!item) continue;
      const match = this.riskFilter === 'all' || item.visualStatus === this.riskFilter;
      handle.beaconRing.visible = match;
      handle.tagSprite.visible = match;
      handle.group.traverse((child) => {
        if (child !== handle.hitMesh && child instanceof THREE.Mesh) {
          if (child.material instanceof THREE.MeshStandardMaterial) {
            child.material.opacity = match ? 1 : 0.25;
            child.material.transparent = !match;
          }
        }
      });
    }
  }

  private animateStep(dt: number) {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));

    if (this.cameraTransitionActive) {
      const alpha = 1 - Math.exp(-5.5 * safeDt);
      this.camera.position.lerp(this.targetCamPos, alpha);
      this.controls.target.lerp(this.targetLookAt, alpha);
      if (
        this.camera.position.distanceTo(this.targetCamPos) < 0.04 &&
        this.controls.target.distanceTo(this.targetLookAt) < 0.04
      ) {
        this.cameraTransitionActive = false;
      }
    }

    if (this.keysDown.size > 0) {
      const moveSpeed = 7.0 * safeDt;
      this.camera.getWorldDirection(_vec3A);
      _vec3A.y = 0;
      if (_vec3A.lengthSq() > 0.0001) _vec3A.normalize();
      _vec3B.crossVectors(_vec3A, _vec3C.set(0, 1, 0)).normalize();

      let fwd = 0;
      let strafe = 0;
      if (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp')) fwd += 1;
      if (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown')) fwd -= 1;
      if (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight')) strafe += 1;
      if (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft')) strafe -= 1;

      if (fwd !== 0 || strafe !== 0) {
        this.cameraTransitionActive = false;
        _vec3C
          .set(0, 0, 0)
          .addScaledVector(_vec3A, fwd * moveSpeed)
          .addScaledVector(_vec3B, strafe * moveSpeed);

        this.camera.position.add(_vec3C);
        this.controls.target.add(_vec3C);
        this.controls.target.x = THREE.MathUtils.clamp(this.controls.target.x, -11, 11);
        this.controls.target.z = THREE.MathUtils.clamp(this.controls.target.z, -10, 8);
      }
    }

    for (const handle of this.world.productHandles.values()) {
      if (handle.beaconRing.visible) {
        handle.beaconRing.rotation.y += safeDt * 1.4;
      }
    }

    this.controls.update();
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private stopNonXrLoop() {
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
  }

  private startLoop() {
    this.stopNonXrLoop();
    const tick = () => {
      if (this.disposed || this.renderer.xr.isPresenting) return;
      const now = performance.now();
      const dt = (now - this.lastTime) / 1000;
      this.lastTime = now;

      this.animateStep(dt);
      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };
    tick();
  }

  public dispose() {
    this.disposed = true;
    this.stopNonXrLoop();
    this.renderer.setAnimationLoop(null);

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('pointermove', this.onPointerMove);
    dom.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('webglcontextlost', this.onContextLost);
    dom.removeEventListener('webglcontextrestored', this.onContextRestored);

    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);

    this.controls.dispose();
    this.envRT.dispose();

    for (const t of this.textures.disposables) t.dispose();
    for (const t of this.world.disposables.textures) t.dispose();
    for (const g of this.world.disposables.geometries) g.dispose();
    for (const m of this.world.disposables.materials) m.dispose();

    this.xrCanvasTex.dispose();
    this.selectionRing.geometry.dispose();
    (this.selectionRing.material as THREE.Material).dispose();
    this.hoverRing.geometry.dispose();
    (this.hoverRing.material as THREE.Material).dispose();

    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
