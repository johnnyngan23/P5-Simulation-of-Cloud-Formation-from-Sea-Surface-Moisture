/**
 * 5A8 雲的形成 — 右上角「微觀粒子放大鏡」2D Canvas 模擬器
 * 支援兩種微觀模式即時切換：
 *  1. evaporation (蒸發模擬)：呈現海面液態水分子受熱振動、脫離水面變成上升水氣分子。
 *  2. cloud (雲的結構)：呈現高空凝結核、小水滴、碰撞合併、冰晶(高溫高層)與上升氣流。
 */
(function (global) {
  'use strict';

  class MicroscopeSimulator {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.mode = 'evaporation'; // 'evaporation' | 'cloud'
      this.physics = global.CloudPhysics.compute(22);
      this.isVisible = false;
      this.rafId = null;
      this.lastTime = 0;

      // 蒸發粒子池
      this.liquidMolecules = [];
      this.vaporMolecules = [];
      this.heatArrows = [];

      // 雲結構粒子池
      this.cloudDroplets = [];
      this.iceCrystals = [];
      this.updraftStreams = [];

      this._initParticles();
      this._resizeCanvas();
      window.addEventListener('resize', () => this._resizeCanvas());
    }

    _resizeCanvas() {
      const rect = this.canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = rect.width > 0 ? rect.width : 340;
      const cssH = rect.height > 0 ? rect.height : 225;
      this.width = cssW;
      this.height = cssH;
      this.canvas.width = Math.round(cssW * dpr);
      this.canvas.height = Math.round(cssH * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    _initParticles() {
      // 液態水分子 (底部 40% 區域)
      this.liquidMolecules = [];
      for (let i = 0; i < 46; i++) {
        this.liquidMolecules.push({
          baseX: 14 + ((i % 11) / 10) * 312 + (Math.random() - 0.5) * 14,
          baseY: 152 + Math.floor(i / 11) * 17 + (Math.random() - 0.5) * 6,
          phase: Math.random() * Math.PI * 2,
          speed: 0.8 + Math.random() * 0.7
        });
      }

      // 蒸發水氣分子
      this.vaporMolecules = [];
      for (let i = 0; i < 42; i++) {
        this.vaporMolecules.push(this._makeVaporParticle(true));
      }

      // 雲小水滴
      this.cloudDroplets = [];
      for (let i = 0; i < 65; i++) {
        this.cloudDroplets.push({
          x: Math.random() * 340,
          y: Math.random() * 225,
          vx: (Math.random() - 0.5) * 18,
          vy: (Math.random() - 0.5) * 12,
          baseR: 3.2 + Math.random() * 4.2,
          hasNucleus: Math.random() < 0.55,
          phase: Math.random() * Math.PI * 2
        });
      }

      // 高空冰晶（高大積狀雲頂部才出現）
      this.iceCrystals = [];
      for (let i = 0; i < 14; i++) {
        this.iceCrystals.push({
          x: Math.random() * 340,
          y: 12 + Math.random() * 64,
          rot: Math.random() * Math.PI,
          vrot: (Math.random() - 0.5) * 1.4,
          size: 4 + Math.random() * 3.5
        });
      }

      // 氣流箭頭線
      this.updraftStreams = [];
      for (let i = 0; i < 7; i++) {
        this.updraftStreams.push({
          x: 26 + i * 48 + (Math.random() - 0.5) * 12,
          y: Math.random() * 225,
          len: 28 + Math.random() * 18
        });
      }
    }

    _makeVaporParticle(randomY) {
      return {
        x: 16 + Math.random() * 308,
        y: randomY ? 12 + Math.random() * 130 : 142 + Math.random() * 8,
        vx: (Math.random() - 0.5) * 26,
        vy: -(18 + Math.random() * 30),
        wobble: Math.random() * Math.PI * 2,
        opacity: randomY ? 0.5 + Math.random() * 0.5 : 0.95
      };
    }

    setPhysics(physics) {
      this.physics = physics;
    }

    setMode(mode) {
      this.mode = mode === 'cloud' ? 'cloud' : 'evaporation';
    }

    setVisible(visible) {
      this.isVisible = visible;
      if (visible) {
        this._resizeCanvas();
        if (!this.rafId) {
          this.lastTime = performance.now();
          this._loop(this.lastTime);
        }
      } else if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    }

    _loop(now) {
      if (!this.isVisible) return;
      const dt = Math.min(0.05, (now - this.lastTime) / 1000);
      this.lastTime = now;

      this._draw(dt, now / 1000);
      this.rafId = requestAnimationFrame((t) => this._loop(t));
    }

    _draw(dt, t) {
      const ctx = this.ctx;
      const w = this.width;
      const h = this.height;
      ctx.clearRect(0, 0, w, h);

      if (this.mode === 'evaporation') {
        this._drawEvaporation(ctx, w, h, dt, t);
      } else {
        this._drawCloudStructure(ctx, w, h, dt, t);
      }

      // 放大鏡邊緣微光圈質感
      const vignette = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.65);
      vignette.addColorStop(0, 'rgba(0,0,0,0)');
      vignette.addColorStop(1, 'rgba(2, 6, 23, 0.38)');
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, w, h);
    }

    /**
     * 模式 1：海面水分子蒸發微觀模擬
     */
    _drawEvaporation(ctx, w, h, dt, t) {
      const p = this.physics;
      const waterLine = h * 0.63;
      const heatFactor = p.evaporationRate; // 0.16 ~ 1.0

      // 空氣背景（隨氣溫微調暖度）
      const skyGrad = ctx.createLinearGradient(0, 0, 0, waterLine);
      if (p.temp >= 30) {
        skyGrad.addColorStop(0, '#1e293b');
        skyGrad.addColorStop(1, '#3b2530');
      } else if (p.temp >= 18) {
        skyGrad.addColorStop(0, '#0f2544');
        skyGrad.addColorStop(1, '#163b5c');
      } else {
        skyGrad.addColorStop(0, '#0c1c36');
        skyGrad.addColorStop(1, '#102d4a');
      }
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, waterLine);

      // 太陽熱能光束箭頭（高溫更明顯）
      const rayAlpha = 0.08 + heatFactor * 0.24;
      ctx.save();
      ctx.strokeStyle = `rgba(251, 191, 36, ${rayAlpha.toFixed(2)})`;
      ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        const rx = w * (0.18 + i * 0.22);
        const shift = (t * (18 + heatFactor * 36) + i * 19) % 45;
        ctx.beginPath();
        ctx.moveTo(rx + 18, 12 + shift);
        ctx.lineTo(rx - 4, 48 + shift);
        ctx.stroke();
      }
      ctx.restore();

      // 海水液體區（帶動態波浪表面）
      const seaGrad = ctx.createLinearGradient(0, waterLine, 0, h);
      seaGrad.addColorStop(0, '#0284c7');
      seaGrad.addColorStop(1, '#082f49');
      ctx.fillStyle = seaGrad;
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 8) {
        const waveY = waterLine + Math.sin(x * 0.045 + t * (2 + heatFactor * 3.5)) * (2.2 + heatFactor * 2.5);
        ctx.lineTo(x, waveY);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();

      // 水面高光邊線
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.72)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 8) {
        const waveY = waterLine + Math.sin(x * 0.045 + t * (2 + heatFactor * 3.5)) * (2.2 + heatFactor * 2.5);
        if (x === 0) ctx.moveTo(x, waveY);
        else ctx.lineTo(x, waveY);
      }
      ctx.stroke();

      // 繪製液態水分子 (H₂O 振動速度隨氣溫升高)
      const vibAmp = 1.2 + heatFactor * 5.2;
      const vibFreq = 4 + heatFactor * 14;
      for (const m of this.liquidMolecules) {
        const mx = (m.baseX / 340) * w + Math.sin(t * vibFreq * m.speed + m.phase) * vibAmp;
        const my = (m.baseY / 225) * h + Math.cos(t * vibFreq * m.speed + m.phase * 1.3) * (vibAmp * 0.7);
        this._drawH2O(ctx, mx, my, 4.4, false, heatFactor);
      }

      // 繪製上升蒸發的水氣分子（顯示數量隨溫度增加）
      const activeVaporCount = Math.max(5, Math.round(5 + heatFactor * (this.vaporMolecules.length - 5)));
      const speedMul = 0.55 + heatFactor * 1.9;

      for (let i = 0; i < activeVaporCount; i++) {
        const v = this.vaporMolecules[i];
        v.x += (v.vx * 0.45 + Math.sin(t * 3 + v.wobble) * 14) * dt;
        v.y += v.vy * speedMul * dt;

        if (v.x < 10) v.x = w - 10;
        if (v.x > w - 10) v.x = 10;
        if (v.y < -12) {
          v.x = 16 + Math.random() * (w - 32);
          v.y = waterLine + 4;
        }

        // 逃逸軌跡短虛尾
        ctx.strokeStyle = `rgba(125, 211, 252, ${(0.22 + heatFactor * 0.25).toFixed(2)})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(v.x, v.y + 5);
        ctx.lineTo(v.x, v.y + 14 + heatFactor * 8);
        ctx.stroke();

        this._drawH2O(ctx, v.x, v.y, 4.0, true, heatFactor);
      }

      // 區域文字標籤
      ctx.font = 'bold 11px "Noto Sans TC", sans-serif';
      ctx.fillStyle = 'rgba(224, 242, 254, 0.9)';
      ctx.textAlign = 'right';
      ctx.fillText('↑ 水氣分子（氣態）', w - 10, 44);
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.fillText('海面液態水分子（受熱振動）', 10, h - 10);
    }

    /**
     * 繪製單個 H2O 分子小模型（氧原子 + 兩個氫原子）
     */
    _drawH2O(ctx, x, y, r, isGas, heatFactor) {
      // 氧原子
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      if (isGas) {
        ctx.fillStyle = heatFactor > 0.72 ? '#fde047' : '#7dd3fc';
      } else {
        ctx.fillStyle = '#38bdf8';
      }
      ctx.fill();

      // 兩個氫原子
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x - r * 0.85, y - r * 0.62, r * 0.48, 0, Math.PI * 2);
      ctx.arc(x + r * 0.85, y - r * 0.62, r * 0.48, 0, Math.PI * 2);
      ctx.fill();
    }

    /**
     * 模式 2：雲的結構微觀模擬（小水滴、凝結核、上升氣流與冰晶）
     */
    _drawCloudStructure(ctx, w, h, dt, t) {
      const p = this.physics;
      const updraft = p.updraftStrength; // 0.12 ~ 1.0

      // 雲內背景色隨雲型變化
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      if (p.cloudTypeKey === 'stratus') {
        bg.addColorStop(0, '#334155');
        bg.addColorStop(1, '#475569');
      } else if (p.cloudTypeKey === 'cumulus') {
        bg.addColorStop(0, '#1d4ed8');
        bg.addColorStop(1, '#38bdf8');
      } else {
        bg.addColorStop(0, '#1e1b4b');
        bg.addColorStop(0.55, '#312e81');
        bg.addColorStop(1, '#475569');
      }
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // 氣流箭頭（層狀雲為水平緩慢氣流；積狀雲與高大積狀雲為上升對流）
      ctx.save();
      const isHorizontal = p.cloudTypeKey === 'stratus';
      ctx.strokeStyle = isHorizontal
        ? 'rgba(226, 232, 240, 0.25)'
        : `rgba(251, 191, 36, ${(0.22 + updraft * 0.35).toFixed(2)})`;
      ctx.lineWidth = isHorizontal ? 1.5 : 2;

      for (const s of this.updraftStreams) {
        if (isHorizontal) {
          s.x += 22 * dt;
          if (s.x > w + 30) s.x = -30;
          ctx.beginPath();
          ctx.moveTo(s.x - 22, s.y);
          ctx.lineTo(s.x + 12, s.y);
          ctx.lineTo(s.x + 6, s.y - 4);
          ctx.moveTo(s.x + 12, s.y);
          ctx.lineTo(s.x + 6, s.y + 4);
          ctx.stroke();
        } else {
          s.y -= (28 + updraft * 85) * dt;
          if (s.y < -30) s.y = h + 25;
          ctx.beginPath();
          ctx.moveTo(s.x, s.y + s.len);
          ctx.lineTo(s.x, s.y);
          ctx.lineTo(s.x - 4, s.y + 7);
          ctx.moveTo(s.x, s.y);
          ctx.lineTo(s.x + 4, s.y + 7);
          ctx.stroke();
        }
      }
      ctx.restore();

      // 小水滴數量、大小與碰撞活躍度隨雲型變化
      let activeDroplets = 26;
      let sizeScale = 0.72;
      if (p.cloudTypeKey === 'cumulus') {
        activeDroplets = 44;
        sizeScale = 1.0;
      } else if (p.cloudTypeKey === 'cumulonimbus') {
        activeDroplets = this.cloudDroplets.length;
        sizeScale = 1.32;
      }

      for (let i = 0; i < activeDroplets; i++) {
        const d = this.cloudDroplets[i];
        if (isHorizontal) {
          d.x += (12 + Math.sin(d.phase) * 4) * dt;
          d.y += Math.sin(t * 1.5 + d.phase) * 5 * dt;
        } else {
          d.x += (d.vx * (0.6 + updraft) + Math.sin(t * 2.5 + d.phase) * 10) * dt;
          d.y += (-12 - updraft * 45 + Math.cos(t * 2 + d.phase) * 14) * dt;
        }

        if (d.x < -12) d.x = w + 12;
        if (d.x > w + 12) d.x = -12;
        if (d.y < -12) d.y = h + 12;
        if (d.y > h + 12) d.y = -12;

        const r = d.baseR * sizeScale;

        // 半透明小水滴（附立體高光）
        const grad = ctx.createRadialGradient(d.x - r * 0.3, d.y - r * 0.3, r * 0.15, d.x, d.y, r);
        grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
        grad.addColorStop(0.65, 'rgba(186, 230, 253, 0.72)');
        grad.addColorStop(1, 'rgba(14, 165, 233, 0.45)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(d.x, d.y, r, 0, Math.PI * 2);
        ctx.fill();

        // 凝結核（微塵點）
        if (d.hasNucleus) {
          ctx.fillStyle = 'rgba(71, 85, 105, 0.85)';
          ctx.beginPath();
          ctx.arc(d.x + r * 0.12, d.y + r * 0.12, Math.max(1.2, r * 0.22), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 若是高大積狀雲，高空低溫層顯示六角形冰晶
      if (p.cloudTypeKey === 'cumulonimbus') {
        ctx.save();
        ctx.strokeStyle = 'rgba(224, 242, 254, 0.92)';
        ctx.lineWidth = 1.4;
        for (const ice of this.iceCrystals) {
          ice.rot += ice.vrot * dt;
          ice.x += Math.sin(t + ice.rot) * 10 * dt;
          if (ice.x < 10) ice.x = w - 10;
          if (ice.x > w - 10) ice.x = 10;
          this._drawSnowflake(ctx, ice.x, ice.y, ice.size, ice.rot);
        }
        ctx.restore();
      }

      // 狀態標籤
      ctx.font = 'bold 11px "Noto Sans TC", sans-serif';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      const label =
        p.cloudTypeKey === 'stratus'
          ? '水平氣流 · 細小水滴均勻層疊'
          : p.cloudTypeKey === 'cumulus'
          ? '上升氣流 · 小水滴聚集膨脹'
          : '強烈對流 · 密集大水滴 + 高空冰晶';
      ctx.fillText(label, 10, h - 10);
    }

    _drawSnowflake(ctx, x, y, r, rot) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      for (let i = 0; i < 3; i++) {
        ctx.rotate(Math.PI / 3);
        ctx.beginPath();
        ctx.moveTo(-r, 0);
        ctx.lineTo(r, 0);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  global.MicroscopeSimulator = MicroscopeSimulator;
})(window);
