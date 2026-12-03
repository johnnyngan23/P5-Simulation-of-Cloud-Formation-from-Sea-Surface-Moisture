/**
 * 5A8 雲的形成 — 3D 宏觀環境與視角控制（含海面觀測熱點）
 * 使用 Three.js 建構：
 *  - 動態波浪海面 + 海面觀測浮標熱點
 *  - 隨海面氣溫 (5°C–38°C) 連續變形的 3D 立體雲群（層狀雲 ↔ 積狀雲 ↔ 高大積狀雲）
 *  - 上升水氣粒子與熱力對流氣流動畫
 *  - 海拔高度標尺 (km)
 *  - 支援滑鼠/觸控拖曳旋轉、滾輪縮放、以及平滑飛行視角與 3D 投影熱點
 *  - 內建離線無 WebGL 時的純 2D Canvas 備援模式，確保任何課室裝置皆可運作
 */
(function (global) {
  'use strict';

  class CloudScene3D {
    constructor(canvas, hotspotsLayer, onHotspotSelect) {
      this.canvas = canvas;
      this.container = canvas.parentElement;
      this.hotspotsLayer = hotspotsLayer;
      this.onHotspotSelect = onHotspotSelect || function () {};
      this.physics = global.CloudPhysics.compute(22);

      // 攝影機球座標控制狀態
      this.orbit = {
        theta: 0.34,
        phi: 1.24,
        radius: 42,
        target: { x: 0, y: 8.5, z: 0 }
      };
      this.desiredOrbit = {
        theta: 0.34,
        phi: 1.24,
        radius: 42,
        target: { x: 0, y: 8.5, z: 0 }
      };

      this.currentView = 'overview';
      this.isDragging = false;
      this.lastPointer = { x: 0, y: 0 };
      this.activePointers = new Map();
      this.lastPinchDist = null;
      this.clockStart = performance.now();
      this.useThree = Boolean(global.THREE) && this._checkWebGL();

      // 3D 熱點定義（移至物件側邊與安全空白處，絕不擋住雲朵正中央）
      this.hotspots = [
        {
          id: 'ocean',
          label: '🌊 海面熱點',
          primary: true,
          pos: { x: 3.5, y: 0.6, z: 7.4 }
        },
        {
          id: 'convection',
          label: '⬆️ 上升氣流',
          primary: false,
          pos: { x: -10.5, y: 4.8, z: 2.0 }
        },
        {
          id: 'cloud',
          label: '☁️ 雲層構造',
          primary: false,
          pos: { x: -13.5, y: 12.2, z: 1.2 }
        }
      ];
      this.hotspotElements = {};

      this._createHotspotDOM();
      this._bindPointerControls();

      if (this.useThree) {
        this._initThreeScene();
      } else {
        this._initFallback2D();
      }

      window.addEventListener('resize', () => this._onResize());
      if (typeof ResizeObserver !== 'undefined' && this.container) {
        this.resizeObserver = new ResizeObserver(() => this._onResize());
        this.resizeObserver.observe(this.container);
      }
      this._animate();
    }

    _getViewportSize() {
      const w = (this.container && this.container.clientWidth) || window.innerWidth || 800;
      const h = (this.container && this.container.clientHeight) || window.innerHeight || 600;
      return { width: Math.max(120, w), height: Math.max(120, h) };
    }

    resize() {
      this._onResize();
    }

    _checkWebGL() {
      try {
        const test = document.createElement('canvas');
        return Boolean(test.getContext('webgl') || test.getContext('experimental-webgl'));
      } catch (e) {
        return false;
      }
    }

    _createHotspotDOM() {
      this.hotspotsLayer.innerHTML = '';
      for (const h of this.hotspots) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'scene-hotspot' + (h.primary ? ' primary-hotspot' : '');
        btn.innerHTML = `<span class="hotspot-pulse"></span><span>${h.label}</span>`;
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.focusView(h.id);
          this.onHotspotSelect(h.id);
        });
        this.hotspotsLayer.appendChild(btn);
        this.hotspotElements[h.id] = btn;
      }
    }

    _bindPointerControls() {
      const dom = this.canvas;
      dom.addEventListener('pointerdown', (e) => {
        this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        dom.setPointerCapture(e.pointerId);
        if (this.activePointers.size === 1) {
          this.isDragging = true;
          this.lastPointer = { x: e.clientX, y: e.clientY };
          this.lastPinchDist = null;
        } else if (this.activePointers.size === 2) {
          this.isDragging = false;
          const pts = Array.from(this.activePointers.values());
          this.lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        }
      });

      dom.addEventListener('pointermove', (e) => {
        if (!this.activePointers.has(e.pointerId)) return;
        this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

        // iPad 雙指捏合縮放
        if (this.activePointers.size === 2) {
          const pts = Array.from(this.activePointers.values());
          const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          if (this.lastPinchDist !== null) {
            const delta = this.lastPinchDist - dist;
            this.desiredOrbit.radius = Math.max(16, Math.min(64, this.desiredOrbit.radius + delta * 0.09));
          }
          this.lastPinchDist = dist;
          return;
        }

        if (!this.isDragging) return;
        const dx = e.clientX - this.lastPointer.x;
        const dy = e.clientY - this.lastPointer.y;
        this.lastPointer = { x: e.clientX, y: e.clientY };

        this.desiredOrbit.theta -= dx * 0.0065;
        this.desiredOrbit.phi = Math.max(0.45, Math.min(1.48, this.desiredOrbit.phi - dy * 0.0055));
      });

      const endDrag = (e) => {
        this.activePointers.delete(e.pointerId);
        if (this.activePointers.size < 2) {
          this.lastPinchDist = null;
        }
        if (this.activePointers.size === 1) {
          const remaining = Array.from(this.activePointers.values())[0];
          this.lastPointer = { x: remaining.x, y: remaining.y };
          this.isDragging = true;
        } else {
          this.isDragging = false;
        }
      };
      dom.addEventListener('pointerup', endDrag);
      dom.addEventListener('pointercancel', endDrag);

      dom.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault();
          this.desiredOrbit.radius = Math.max(16, Math.min(64, this.desiredOrbit.radius + e.deltaY * 0.03));
        },
        { passive: false }
      );
    }

    /**
     * 切換視角預設位置
     */
    focusView(viewName) {
      this.currentView = viewName;
      const thickness = this.physics.cloudThickness;
      const cloudMidY = 9.0 + thickness * 0.65;

      if (viewName === 'ocean') {
        // 🌊 海面觀測熱點：低空貼近海面觀察波浪與蒸發水氣
        this.desiredOrbit = {
          theta: 0.42,
          phi: 1.38,
          radius: 17.5,
          target: { x: 2.2, y: 1.8, z: 4.5 }
        };
      } else if (viewName === 'convection') {
        // ⬆️ 上升氣流：聚焦於海面至雲底間的熱力水氣柱
        this.desiredOrbit = {
          theta: -0.35,
          phi: 1.28,
          radius: 27,
          target: { x: -1.0, y: 6.2, z: 0.5 }
        };
      } else if (viewName === 'cloud') {
        // ☁️ 雲層構造：拉近觀看雲層厚薄與立體結構
        this.desiredOrbit = {
          theta: 0.55,
          phi: 1.12,
          radius: 25 + thickness * 0.9,
          target: { x: 0.5, y: cloudMidY, z: 0 }
        };
      } else {
        // 🌍 全景視角
        this.desiredOrbit = {
          theta: 0.34,
          phi: 1.22,
          radius: 41 + Math.max(0, (thickness - 4) * 1.1),
          target: { x: 0, y: 8.5 + Math.max(0, (thickness - 4) * 0.35), z: 0 }
        };
      }
    }

    setPhysics(physics) {
      this.physics = physics;
      // 動態調整「雲層構造」熱點的高度
      const cloudHotspot = this.hotspots.find((h) => h.id === 'cloud');
      if (cloudHotspot) {
        cloudHotspot.pos.y = 9.5 + physics.cloudThickness * 0.72;
      }
      if (this.currentView === 'cloud' || this.currentView === 'overview') {
        this.desiredOrbit.target.y =
          this.currentView === 'cloud'
            ? 9.0 + physics.cloudThickness * 0.65
            : 8.5 + Math.max(0, (physics.cloudThickness - 4) * 0.35);
      }
    }

    /* ============================================================
       Three.js 3D 場景建構
       ============================================================ */
    _initThreeScene() {
      const THREE = global.THREE;
      const { width, height } = this._getViewportSize();
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        alpha: false
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(width, height, false);

      this.scene = new THREE.Scene();
      this.scene.fog = new THREE.FogExp2(0x7cc8f4, 0.0068);

      this.camera = new THREE.PerspectiveCamera(48, width / height, 0.5, 450);

      // 天空球漸層
      this._buildSkyDome();

      // 燈光系統
      this.hemiLight = new THREE.HemisphereLight(0xdff4ff, 0x0b4b7a, 0.95);
      this.scene.add(this.hemiLight);

      this.sunLight = new THREE.DirectionalLight(0xfff7e2, 1.15);
      this.sunLight.position.set(42, 48, 22);
      this.scene.add(this.sunLight);

      this.fillLight = new THREE.DirectionalLight(0x7dd3fc, 0.35);
      this.fillLight.position.set(-30, 18, -20);
      this.scene.add(this.fillLight);

      // 太陽發光精靈
      this._buildSunSprite();

      // 動態海面
      this._buildOcean();

      // 海面觀測熱點波紋浮標
      this._buildOceanHotspotMarker();

      // 上升水氣粒子與氣流箭頭
      this._buildVaporSystem();

      // 3D 變形體積雲群
      this._buildCloudSystem();

      // 降雨絲線（高大積狀雲時出現）
      this._buildRainStreaks();

      // 海拔高度標尺（km）
      this._buildAltitudeScale();
    }

    _buildSkyDome() {
      const THREE = global.THREE;
      const skyCanvas = document.createElement('canvas');
      skyCanvas.width = 32;
      skyCanvas.height = 256;
      const ctx = skyCanvas.getContext('2d');
      const g = ctx.createLinearGradient(0, 0, 0, 256);
      g.addColorStop(0.0, '#0c4a8a');
      g.addColorStop(0.38, '#2589d8');
      g.addColorStop(0.62, '#7dd3fc');
      g.addColorStop(0.80, '#bae6fd');
      g.addColorStop(1.0, '#0c4a6e');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 32, 256);

      const tex = new THREE.CanvasTexture(skyCanvas);
      const geo = new THREE.SphereGeometry(210, 24, 24);
      const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false });
      this.skyDome = new THREE.Mesh(geo, mat);
      this.scene.add(this.skyDome);
    }

    _buildSunSprite() {
      const THREE = global.THREE;
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 128;
      const ctx = c.getContext('2d');
      const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
      g.addColorStop(0, 'rgba(255, 254, 232, 1)');
      g.addColorStop(0.25, 'rgba(254, 240, 138, 0.92)');
      g.addColorStop(0.6, 'rgba(251, 191, 36, 0.32)');
      g.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);

      const tex = new THREE.CanvasTexture(c);
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, fog: false, depthWrite: false });
      this.sunSprite = new THREE.Sprite(mat);
      this.sunSprite.position.set(55, 52, -45);
      this.sunSprite.scale.set(28, 28, 1);
      this.scene.add(this.sunSprite);
    }

    _buildOcean() {
      const THREE = global.THREE;
      const geo = new THREE.PlaneGeometry(240, 240, 64, 64);
      geo.rotateX(-Math.PI / 2);

      // 儲存原始頂點位置供波浪運算
      const posAttr = geo.attributes.position;
      this.oceanBaseY = new Float32Array(posAttr.count);
      for (let i = 0; i < posAttr.count; i++) {
        this.oceanBaseY[i] = posAttr.getY(i);
      }

      const mat = new THREE.MeshPhongMaterial({
        color: 0x0369a1,
        emissive: 0x042f4b,
        specular: 0xbae6fd,
        shininess: 75,
        flatShading: true
      });
      this.oceanMesh = new THREE.Mesh(geo, mat);
      this.oceanMesh.position.y = 0;
      this.scene.add(this.oceanMesh);
    }

    _buildOceanHotspotMarker() {
      const THREE = global.THREE;
      this.hotspotBeaconGroup = new THREE.Group();
      this.hotspotBeaconGroup.position.set(2.5, 0.32, 5.5);

      const ringGeo = new THREE.RingGeometry(1.1, 1.45, 32);
      ringGeo.rotateX(-Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide
      });
      this.beaconRing1 = new THREE.Mesh(ringGeo, ringMat);
      this.hotspotBeaconGroup.add(this.beaconRing1);

      const ring2Mat = new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide
      });
      this.beaconRing2 = new THREE.Mesh(ringGeo.clone(), ring2Mat);
      this.hotspotBeaconGroup.add(this.beaconRing2);

      // 中央小觀測浮標
      const buoyGeo = new THREE.SphereGeometry(0.45, 16, 12);
      const buoyMat = new THREE.MeshPhongMaterial({
        color: 0xf59e0b,
        emissive: 0x78350f,
        shininess: 60
      });
      this.buoy = new THREE.Mesh(buoyGeo, buoyMat);
      this.buoy.position.y = 0.25;
      this.hotspotBeaconGroup.add(this.buoy);

      this.scene.add(this.hotspotBeaconGroup);
    }

    _makeSoftCircleTexture(rgbaInner, rgbaOuter) {
      const THREE = global.THREE;
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 64;
      const ctx = c.getContext('2d');
      const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
      g.addColorStop(0, rgbaInner);
      g.addColorStop(1, rgbaOuter);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
      return new THREE.CanvasTexture(c);
    }

    _buildVaporSystem() {
      const THREE = global.THREE;
      const count = 260;
      const positions = new Float32Array(count * 3);
      this.vaporMeta = [];

      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const dist = Math.pow(Math.random(), 0.7) * 16;
        const x = Math.cos(angle) * dist;
        const z = Math.sin(angle) * dist * 0.75;
        const y = 0.4 + Math.random() * 10.5;
        positions[i * 3] = x;
        positions[i * 3 + 1] = y;
        positions[i * 3 + 2] = z;

        this.vaporMeta.push({
          baseX: x,
          baseZ: z,
          speed: 1.2 + Math.random() * 1.6,
          phase: Math.random() * Math.PI * 2,
          slot: i / count
        });
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

      const tex = this._makeSoftCircleTexture('rgba(224, 242, 254, 0.95)', 'rgba(56, 189, 248, 0)');
      this.vaporMaterial = new THREE.PointsMaterial({
        size: 1.05,
        map: tex,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      });

      this.vaporPoints = new THREE.Points(geo, this.vaporMaterial);
      this.scene.add(this.vaporPoints);

      // 3 條上升熱對流立體箭頭（顯示上升氣流強度）
      this.updraftArrows = [];
      const arrowMat = new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0.42
      });
      const positionsArr = [
        { x: -4.2, z: 1.8 },
        { x: 0.5, z: -1.5 },
        { x: 4.5, z: 2.2 }
      ];
      for (const p of positionsArr) {
        const grp = new THREE.Group();
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.2, 8), arrowMat.clone());
        const head = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.95, 10), arrowMat.clone());
        head.position.y = 1.45;
        grp.add(shaft, head);
        grp.position.set(p.x, 3 + Math.random() * 4, p.z);
        this.scene.add(grp);
        this.updraftArrows.push({ group: grp, baseX: p.x, baseZ: p.z, offset: Math.random() * 8 });
      }
    }

    /**
     * 3D 變形體積雲群：每個雲團同時擁有 層狀雲 / 積狀雲 / 高大積狀雲 三種目標座標與比例
     */
    _buildCloudSystem() {
      const THREE = global.THREE;
      this.cloudGroup = new THREE.Group();
      this.cloudPuffs = [];

      const puffCount = 68;
      const baseGeo = new THREE.IcosahedronGeometry(1.0, 2);

      // 使用確定性亂數讓雲群構圖美觀均衡
      let seed = 42;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };

      for (let i = 0; i < puffCount; i++) {
        const mat = new THREE.MeshLambertMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.94
        });
        const mesh = new THREE.Mesh(baseGeo, mat);

        // 1) 層狀雲目標 (寬廣平坦薄層)
        const sAngle = rand() * Math.PI * 2;
        const sRad = Math.sqrt(rand()) * 21;
        const stratusPos = {
          x: Math.cos(sAngle) * sRad * 1.25,
          y: 8.8 + (rand() - 0.5) * 1.2,
          z: Math.sin(sAngle) * sRad * 0.72
        };
        const stratusScale = {
          x: 3.4 + rand() * 2.8,
          y: 0.75 + rand() * 0.45,
          z: 2.8 + rand() * 2.2
        };

        // 2) 積狀雲目標 (數團立體蓬鬆棉花球，底部齊平)
        const clusterIdx = i % 3;
        const centers = [
          { x: 0, z: 0, r: 7.5 },
          { x: -11.5, z: -3.0, r: 5.2 },
          { x: 11.2, z: -2.2, r: 5.5 }
        ];
        const c = centers[clusterIdx];
        const hNorm = Math.pow(rand(), 1.35); // 0=雲底, 1=雲頂
        const cAngle = rand() * Math.PI * 2;
        const cRad = (1 - hNorm * 0.65) * c.r * Math.sqrt(rand());
        const cumulusPos = {
          x: c.x + Math.cos(cAngle) * cRad,
          y: 9.0 + hNorm * 5.2,
          z: c.z + Math.sin(cAngle) * cRad * 0.8
        };
        const cSize = 1.9 + (1 - hNorm * 0.35) * 1.8 + rand() * 0.7;
        const cumulusScale = { x: cSize * 1.15, y: cSize * 0.95, z: cSize * 1.05 };

        // 3) 高大積狀雲目標 (雄偉高聳塔狀 + 頂部砧狀展開 + 寬厚雲底)
        const towerLayer = i / puffCount; // 0(底) -> 1(頂)
        const tAngle = rand() * Math.PI * 2;
        let radiusAtHeight;
        if (towerLayer < 0.25) {
          // 厚重雲底
          radiusAtHeight = 11.5 * Math.sqrt(rand());
        } else if (towerLayer < 0.78) {
          // 垂直隆起雲塔
          radiusAtHeight = (6.8 - (towerLayer - 0.25) * 2.4) * Math.sqrt(rand());
        } else {
          // 頂部砧狀雲冠
          radiusAtHeight = (4.5 + (towerLayer - 0.78) * 32) * Math.sqrt(rand());
        }
        const cbPos = {
          x: Math.cos(tAngle) * radiusAtHeight * 1.1,
          y: 8.2 + towerLayer * 16.5 + (rand() - 0.5) * 1.2,
          z: Math.sin(tAngle) * radiusAtHeight * 0.78
        };
        const cbSize = 2.4 + (towerLayer < 0.25 ? 1.6 : 1.1) + rand() * 1.1;
        const cbScale = {
          x: cbSize * (towerLayer > 0.8 ? 1.4 : 1.15),
          y: cbSize * (towerLayer > 0.8 ? 0.72 : 1.08),
          z: cbSize * 1.05
        };

        mesh.position.set(cumulusPos.x, cumulusPos.y, cumulusPos.z);
        mesh.scale.set(cumulusScale.x, cumulusScale.y, cumulusScale.z);
        this.cloudGroup.add(mesh);

        this.cloudPuffs.push({
          mesh,
          stratusPos,
          stratusScale,
          cumulusPos,
          cumulusScale,
          cbPos,
          cbScale,
          towerLayer,
          phase: rand() * Math.PI * 2,
          driftSpeed: 0.4 + rand() * 0.6
        });
      }

      this.scene.add(this.cloudGroup);
    }

    _buildRainStreaks() {
      const THREE = global.THREE;
      const lineCount = 55;
      const positions = new Float32Array(lineCount * 6);
      this.rainData = [];

      for (let i = 0; i < lineCount; i++) {
        const x = (Math.random() - 0.5) * 16;
        const z = (Math.random() - 0.5) * 10;
        const y = Math.random() * 8;
        this.rainData.push({ x, y, z, speed: 9 + Math.random() * 6 });
        positions[i * 6] = x;
        positions[i * 6 + 1] = y;
        positions[i * 6 + 2] = z;
        positions[i * 6 + 3] = x - 0.15;
        positions[i * 6 + 4] = y - 1.1;
        positions[i * 6 + 5] = z;
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      this.rainMat = new THREE.LineBasicMaterial({
        color: 0xbae6fd,
        transparent: true,
        opacity: 0
      });
      this.rainLines = new THREE.LineSegments(geo, this.rainMat);
      this.scene.add(this.rainLines);
    }

    _buildAltitudeScale() {
      const THREE = global.THREE;
      const group = new THREE.Group();
      group.position.set(17.5, 0, -4);

      // 垂直細標尺桿
      const poleGeo = new THREE.CylinderGeometry(0.06, 0.06, 25, 8);
      const poleMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.45 });
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.y = 12.5;
      group.add(pole);

      // 高度標籤 (0, 3, 6, 9, 12 km)
      const marks = [
        { label: '海平面 0 km', y: 0.6 },
        { label: '3 km', y: 11.2 },
        { label: '6 km', y: 16.0 },
        { label: '9 km', y: 20.8 },
        { label: '12 km', y: 25.0 }
      ];

      for (const m of marks) {
        const c = document.createElement('canvas');
        c.width = 160;
        c.height = 44;
        const ctx = c.getContext('2d');
        ctx.fillStyle = 'rgba(15, 23, 42, 0.65)';
        ctx.beginPath();
        ctx.roundRect(4, 6, 152, 32, 14);
        ctx.fill();
        ctx.font = 'bold 20px "Noto Sans TC", sans-serif';
        ctx.fillStyle = '#e0f2fe';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(m.label, 80, 22);

        const tex = new THREE.CanvasTexture(c);
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
        sp.position.set(2.4, m.y, 0);
        sp.scale.set(4.5, 1.25, 1);
        group.add(sp);
      }

      this.scene.add(group);
    }

    _onResize() {
      const { width, height } = this._getViewportSize();
      if (this.useThree && this.renderer && this.camera) {
        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(width, height, false);
      } else if (this.fallbackCtx) {
        this.canvas.width = width;
        this.canvas.height = height;
      }
    }

    _animate() {
      requestAnimationFrame(() => this._animate());
      const t = (performance.now() - this.clockStart) / 1000;

      if (this.useThree) {
        this._updateThree(t);
        this.renderer.render(this.scene, this.camera);
        this._projectHotspots();
      } else {
        this._renderFallback2D(t);
      }
    }

    _updateThree(t) {
      const THREE = global.THREE;
      const p = this.physics;
      const temp = p.temp;

      // 1. 平滑攝影機阻尼插值
      const lerpFactor = 0.08;
      this.orbit.theta += (this.desiredOrbit.theta - this.orbit.theta) * lerpFactor;
      this.orbit.phi += (this.desiredOrbit.phi - this.orbit.phi) * lerpFactor;
      this.orbit.radius += (this.desiredOrbit.radius - this.orbit.radius) * lerpFactor;
      this.orbit.target.x += (this.desiredOrbit.target.x - this.orbit.target.x) * lerpFactor;
      this.orbit.target.y += (this.desiredOrbit.target.y - this.orbit.target.y) * lerpFactor;
      this.orbit.target.z += (this.desiredOrbit.target.z - this.orbit.target.z) * lerpFactor;

      const sinPhi = Math.sin(this.orbit.phi);
      this.camera.position.set(
        this.orbit.target.x + this.orbit.radius * sinPhi * Math.sin(this.orbit.theta),
        Math.max(1.2, this.orbit.target.y + this.orbit.radius * Math.cos(this.orbit.phi)),
        this.orbit.target.z + this.orbit.radius * sinPhi * Math.cos(this.orbit.theta)
      );
      this.camera.lookAt(this.orbit.target.x, this.orbit.target.y, this.orbit.target.z);

      // 2. 海浪動畫 + 海面顏色隨氣溫微調
      const posAttr = this.oceanMesh.geometry.attributes.position;
      const waveAmp = 0.25 + p.evaporationRate * 0.35;
      for (let i = 0; i < posAttr.count; i++) {
        const x = posAttr.getX(i);
        const z = posAttr.getZ(i);
        const wy =
          Math.sin(x * 0.14 + t * 1.8) * waveAmp +
          Math.cos(z * 0.16 + t * 1.45) * (waveAmp * 0.75);
        posAttr.setY(i, wy);
      }
      posAttr.needsUpdate = true;
      this.oceanMesh.geometry.computeVertexNormals();

      // 海面熱點浮標脈動
      const pulse = (t * 0.85) % 1;
      this.beaconRing1.scale.setScalar(0.9 + pulse * 1.5);
      this.beaconRing1.material.opacity = (1 - pulse) * 0.85;
      const pulse2 = (t * 0.85 + 0.5) % 1;
      this.beaconRing2.scale.setScalar(0.9 + pulse2 * 1.5);
      this.beaconRing2.material.opacity = (1 - pulse2) * 0.7;
      this.buoy.position.y = 0.25 + Math.sin(t * 2.6) * 0.18;

      // 3. 計算雲形態權重 (Stratus <-> Cumulus <-> Cumulonimbus)
      let wStratus = 0;
      let wCumulus = 0;
      let wCb = 0;
      if (temp <= 22) {
        const f = Math.max(0, Math.min(1, (temp - 10) / 12));
        wStratus = 1 - f;
        wCumulus = f;
      } else {
        const f = Math.max(0, Math.min(1, (temp - 22) / 13));
        wCumulus = 1 - f;
        wCb = f;
      }

      // 4. 更新每一團 3D 雲朵位置、縮放與明暗色調
      const tmpColor = new THREE.Color();
      const topWhite = new THREE.Color(0xffffff);
      const stratusGray = new THREE.Color(0xdbe4ee);
      const cbDarkBase = new THREE.Color(0x52607a);
      const cbMidTint = new THREE.Color(0xcbd5e1);

      for (const puff of this.cloudPuffs) {
        const tx =
          puff.stratusPos.x * wStratus +
          puff.cumulusPos.x * wCumulus +
          puff.cbPos.x * wCb +
          Math.sin(t * 0.35 * puff.driftSpeed + puff.phase) * 0.55;
        const ty =
          puff.stratusPos.y * wStratus +
          puff.cumulusPos.y * wCumulus +
          puff.cbPos.y * wCb +
          Math.cos(t * 0.45 + puff.phase) * 0.25;
        const tz =
          puff.stratusPos.z * wStratus +
          puff.cumulusPos.z * wCumulus +
          puff.cbPos.z * wCb;

        const sx = puff.stratusScale.x * wStratus + puff.cumulusScale.x * wCumulus + puff.cbScale.x * wCb;
        const sy = puff.stratusScale.y * wStratus + puff.cumulusScale.y * wCumulus + puff.cbScale.y * wCb;
        const sz = puff.stratusScale.z * wStratus + puff.cumulusScale.z * wCumulus + puff.cbScale.z * wCb;

        puff.mesh.position.x += (tx - puff.mesh.position.x) * 0.08;
        puff.mesh.position.y += (ty - puff.mesh.position.y) * 0.08;
        puff.mesh.position.z += (tz - puff.mesh.position.z) * 0.08;

        puff.mesh.scale.x += (sx - puff.mesh.scale.x) * 0.08;
        puff.mesh.scale.y += (sy - puff.mesh.scale.y) * 0.08;
        puff.mesh.scale.z += (sz - puff.mesh.scale.z) * 0.08;

        // 顏色：高大積狀雲雲底較深厚，頂部亮白；層狀雲帶柔和淡灰藍
        if (wCb > 0.1 && puff.towerLayer < 0.35) {
          tmpColor.copy(topWhite).lerp(cbDarkBase, wCb * (1 - puff.towerLayer * 2.2));
        } else if (wCb > 0.1 && puff.towerLayer < 0.65) {
          tmpColor.copy(topWhite).lerp(cbMidTint, wCb * 0.45);
        } else {
          tmpColor.copy(topWhite).lerp(stratusGray, wStratus * 0.85);
        }
        puff.mesh.material.color.lerp(tmpColor, 0.1);
      }

      // 5. 更新上升水氣粒子
      const vAttr = this.vaporPoints.geometry.attributes.position;
      const activeRatio = 0.2 + p.evaporationRate * 0.8;
      const climbSpeed = 0.8 + p.updraftStrength * 3.4;
      const maxH = 8.8 + wCb * 1.5;

      for (let i = 0; i < this.vaporMeta.length; i++) {
        const m = this.vaporMeta[i];
        if (m.slot > activeRatio) {
          // 隱藏未啟用粒子於水面下
          vAttr.setY(i, -50);
          continue;
        }
        let y = vAttr.getY(i);
        if (y < 0) y = 0.3 + Math.random() * maxH;
        y += m.speed * climbSpeed * 0.032;
        if (y > maxH) y = 0.35;

        const swirlX = m.baseX + Math.sin(t * 1.6 + m.phase) * 0.65;
        const swirlZ = m.baseZ + Math.cos(t * 1.4 + m.phase) * 0.65;
        vAttr.setXYZ(i, swirlX, y, swirlZ);
      }
      vAttr.needsUpdate = true;
      this.vaporMaterial.opacity = 0.32 + p.evaporationRate * 0.55;
      this.vaporMaterial.size = 0.78 + p.evaporationRate * 0.65;

      // 6. 上升氣流箭頭動畫
      for (const a of this.updraftArrows) {
        const cy = 1.6 + ((t * (1.2 + p.updraftStrength * 4.5) + a.offset) % 6.8);
        a.group.position.y = cy;
        const scale = 0.55 + p.updraftStrength * 0.95;
        a.group.scale.set(scale, scale, scale);
        const alpha = Math.max(0.06, p.updraftStrength * 0.65 * Math.sin(((cy - 1.6) / 6.8) * Math.PI));
        a.group.children.forEach((child) => {
          child.material.opacity = alpha;
        });
      }

      // 7. 高大積狀雲微弱雨絲（temp >= 31°C 時漸顯）
      const rainStrength = Math.max(0, (temp - 30) / 8);
      this.rainMat.opacity = rainStrength * 0.42;
      if (rainStrength > 0.02) {
        const rAttr = this.rainLines.geometry.attributes.position;
        for (let i = 0; i < this.rainData.length; i++) {
          const r = this.rainData[i];
          r.y -= r.speed * 0.04;
          if (r.y < 0.5) r.y = 8.4;
          rAttr.setXYZ(i * 2, r.x, r.y, r.z);
          rAttr.setXYZ(i * 2 + 1, r.x - 0.14, r.y - 1.15, r.z);
        }
        rAttr.needsUpdate = true;
      }

      // 8. 天空與陽光暖度調整
      const sunScale = 22 + p.evaporationRate * 14;
      this.sunSprite.scale.set(sunScale, sunScale, 1);
      this.sunLight.intensity = 0.9 + p.evaporationRate * 0.45;
    }

    /**
     * 將 3D 熱點座標投影至容器 2D 畫面，更新浮動熱點按鈕位置
     * 當使用者正聚焦某熱點檢視時，隱藏該熱點自身標籤以避免遮擋主體圖像
     */
    _projectHotspots() {
      const THREE = global.THREE;
      const { width: w, height: h } = this._getViewportSize();
      const vec = new THREE.Vector3();

      for (const hs of this.hotspots) {
        const el = this.hotspotElements[hs.id];
        if (!el) continue;

        // 進入近距離觀測視角時隱藏所有畫面上方浮動標籤，確保 3D 圖片 100% 不受文字遮擋
        // （全景視角時顯示熱點提示引導點擊，頂部視角列亦隨時可切換）
        if (this.currentView !== 'overview') {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          continue;
        }

        vec.set(hs.pos.x, hs.pos.y, hs.pos.z);
        vec.project(this.camera);

        if (vec.z > 1) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          continue;
        }

        const x = (vec.x * 0.5 + 0.5) * w;
        const y = (-vec.y * 0.5 + 0.5) * h;
        // 避開右上角微觀放大鏡啟動鍵區域
        const hitsLauncher = x > w - 195 && y < 68;
        const inBounds = x > 48 && x < w - 48 && y > 32 && y < h - 24 && !hitsLauncher;
        el.style.left = `${x}px`;
        el.style.top = `${y}px`;
        el.style.opacity = inBounds ? '1' : '0';
        el.style.pointerEvents = inBounds ? 'auto' : 'none';
      }
    }

    /* ============================================================
       離線 / 無 WebGL 2.5D Canvas 備援渲染器
       ============================================================ */
    _initFallback2D() {
      this.fallbackCtx = this.canvas.getContext('2d');
      const { width, height } = this._getViewportSize();
      this.canvas.width = width;
      this.canvas.height = height;
    }

    _renderFallback2D(t) {
      const ctx = this.fallbackCtx;
      const w = this.canvas.width;
      const h = this.canvas.height;
      const p = this.physics;

      // 天空
      const sky = ctx.createLinearGradient(0, 0, 0, h * 0.7);
      sky.addColorStop(0, '#0c4a8a');
      sky.addColorStop(1, '#7dd3fc');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      // 海洋
      const seaY = h * 0.68;
      const sea = ctx.createLinearGradient(0, seaY, 0, h);
      sea.addColorStop(0, '#0284c7');
      sea.addColorStop(1, '#082f49');
      ctx.fillStyle = sea;
      ctx.fillRect(0, seaY, w, h - seaY);

      // 雲層
      const cx = w * 0.56;
      const cy = h * 0.34;
      ctx.fillStyle = p.cloudTypeKey === 'cumulonimbus' ? '#cbd5e1' : '#ffffff';
      const cloudH = 30 + p.cloudThickness * 16;
      const cloudW = p.cloudTypeKey === 'stratus' ? 380 : 220;
      for (let i = -3; i <= 3; i++) {
        ctx.beginPath();
        ctx.ellipse(cx + i * (cloudW / 7), cy - Math.abs(i) * 4, 65, cloudH * 0.45, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // 固定備援熱點位置
      const fixedMap = {
        ocean: { x: w * 0.56, y: seaY + 26 },
        convection: { x: w * 0.46, y: h * 0.54 },
        cloud: { x: cx, y: cy }
      };
      for (const id of Object.keys(fixedMap)) {
        const el = this.hotspotElements[id];
        if (el) {
          el.style.left = `${fixedMap[id].x}px`;
          el.style.top = `${fixedMap[id].y}px`;
          el.style.opacity = '1';
        }
      }
    }
  }

  global.CloudScene3D = CloudScene3D;
})(window);
