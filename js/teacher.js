/**
 * 5A8 雲的形成 — 教師後台系統模組
 * 密碼：kcobaps1
 * 功能：
 *  - 查看所有同學 (5K / 5C) 上載的 PNG 棒形圖探究報告
 *  - 班別篩選、學號搜尋、排序、匯出 CSV、產生示範學生報告
 *  - 放大解說模式（全螢幕 Lightbox）：支援縮放、拖曳平移、紅筆/黃色螢光筆標註、上下位切換
 *  - Google Sheets Apps Script 連線設定與學生專用自動帶入連結產生器
 */
(function (global) {
  'use strict';

  const TEACHER_PASSWORD = 'kcobaps1';

  class TeacherDashboard {
    constructor(showToast) {
      this.showToast = showToast || function () {};
      this.isAuthenticated = false;
      this.allSubmissions = [];
      this.filteredSubmissions = [];
      this.filterClass = 'ALL';
      this.searchQuery = '';
      this.sortBy = 'newest';

      // Lightbox 放大解說狀態
      this.lbIndex = 0;
      this.lbZoom = 1;
      this.lbPan = { x: 0, y: 0 };
      this.lbTool = 'pan'; // 'pan' | 'red' | 'yellow'
      this.isPanning = false;
      this.isDrawing = false;
      this.panStart = { x: 0, y: 0 };

      this._cacheElements();
      this._bindEvents();
    }

    _cacheElements() {
      // 密碼驗證彈窗
      this.authModal = document.getElementById('teacher-auth-modal');
      this.pwInput = document.getElementById('teacher-password-input');
      this.authError = document.getElementById('teacher-auth-error');
      this.authSubmitBtn = document.getElementById('teacher-login-submit');
      this.authCloseBtn = document.getElementById('close-teacher-auth');

      // 教師主彈窗
      this.modal = document.getElementById('teacher-modal');
      this.closeBtn = document.getElementById('close-teacher-modal');
      this.syncBtn = document.getElementById('teacher-sync-btn');
      this.exportCsvBtn = document.getElementById('teacher-export-csv-btn');
      this.totalCountSpan = document.getElementById('teacher-total-count');
      this.syncBanner = document.getElementById('teacher-sync-banner');
      this.galleryGrid = document.getElementById('teacher-gallery-grid');

      // 篩選控制
      this.filterChips = document.querySelectorAll('.filter-chip');
      this.searchInput = document.getElementById('teacher-search-input');
      this.sortSelect = document.getElementById('teacher-sort-select');
      this.demoBtn = document.getElementById('generate-demo-btn');

      // 分頁
      this.tabs = document.querySelectorAll('.teacher-tab');
      this.paneGallery = document.getElementById('ttab-gallery');
      this.paneSettings = document.getElementById('ttab-settings');

      // Google Sheets 設定
      this.sheetsUrlInput = document.getElementById('sheets-url-input');
      this.saveSheetsUrlBtn = document.getElementById('save-sheets-url-btn');
      this.shareUrlInput = document.getElementById('student-share-url');
      this.copyShareUrlBtn = document.getElementById('copy-share-url-btn');
      this.clearLocalBtn = document.getElementById('clear-local-submissions-btn');

      // 放大解說 Lightbox
      this.lbModal = document.getElementById('lightbox-modal');
      this.lbTitle = document.getElementById('lightbox-title');
      this.lbTime = document.getElementById('lightbox-time');
      this.lbStage = document.getElementById('lightbox-stage');
      this.lbContainer = document.getElementById('lb-canvas-container');
      this.lbImage = document.getElementById('lb-image');
      this.lbDrawCanvas = document.getElementById('lb-draw-canvas');
      this.lbDrawCtx = this.lbDrawCanvas.getContext('2d');
      this.lbZoomLabel = document.getElementById('lb-zoom-label');
      this.lbSummaryPreview = document.getElementById('lb-summary-preview');
      this.lbIndexIndicator = document.getElementById('lb-index-indicator');

      this.lbZoomInBtn = document.getElementById('lb-zoom-in');
      this.lbZoomOutBtn = document.getElementById('lb-zoom-out');
      this.lbZoomResetBtn = document.getElementById('lb-zoom-reset');
      this.lbToolPanBtn = document.getElementById('lb-tool-pan');
      this.lbToolRedBtn = document.getElementById('lb-tool-red');
      this.lbToolYellowBtn = document.getElementById('lb-tool-yellow');
      this.lbClearDrawBtn = document.getElementById('lb-clear-draw');
      this.lbDownloadBtn = document.getElementById('lb-download-btn');
      this.lbCloseBtn = document.getElementById('lb-close-btn');
      this.lbPrevBtn = document.getElementById('lb-prev-btn');
      this.lbNextBtn = document.getElementById('lb-next-btn');
    }

    _bindEvents() {
      // 密碼登入
      this.authSubmitBtn.addEventListener('click', () => this._verifyPassword());
      this.pwInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') this._verifyPassword();
      });
      this.authCloseBtn.addEventListener('click', () => this.authModal.classList.add('hidden'));

      // 主彈窗控制
      this.closeBtn.addEventListener('click', () => this.modal.classList.add('hidden'));
      this.syncBtn.addEventListener('click', () => this.refreshData(true));
      this.exportCsvBtn.addEventListener('click', () => this._exportCSV());
      this.demoBtn.addEventListener('click', () => this._generateDemoReports());

      // 分頁切換
      this.tabs.forEach((tab) => {
        tab.addEventListener('click', () => {
          this.tabs.forEach((t) => t.classList.remove('active'));
          tab.classList.add('active');
          const target = tab.dataset.ttab;
          this.paneGallery.classList.toggle('hidden', target !== 'gallery');
          this.paneSettings.classList.toggle('hidden', target !== 'settings');
          if (target === 'settings') this._refreshSettingsUI();
        });
      });

      // 篩選與搜尋
      this.filterChips.forEach((chip) => {
        chip.addEventListener('click', () => {
          this.filterChips.forEach((c) => c.classList.remove('active'));
          chip.classList.add('active');
          this.filterClass = chip.dataset.filterClass;
          this._renderGallery();
        });
      });

      this.searchInput.addEventListener('input', () => {
        this.searchQuery = this.searchInput.value.trim().toLowerCase();
        this._renderGallery();
      });

      this.sortSelect.addEventListener('change', () => {
        this.sortBy = this.sortSelect.value;
        this._renderGallery();
      });

      // Google Sheets 設定
      this.saveSheetsUrlBtn.addEventListener('click', () => {
        const url = this.sheetsUrlInput.value.trim();
        global.CloudStorage.setSheetsUrl(url);
        this._refreshSettingsUI();
        this.showToast(url ? '✅ 已儲存 Google Sheets 雲端網址！' : '已清除雲端網址設定', 'success');
        if (url) this.refreshData(true);
      });

      this.copyShareUrlBtn.addEventListener('click', () => {
        this.shareUrlInput.select();
        navigator.clipboard?.writeText(this.shareUrlInput.value);
        this.showToast('📋 已複製學生專用連結！可直接張貼至 Google Classroom', 'success');
      });

      this.clearLocalBtn.addEventListener('click', async () => {
        if (!confirm('確定要清除本機快取的所有學生提交紀錄嗎？（不會刪除 Google Sheets 上的雲端資料）')) return;
        await global.CloudStorage.clearLocalSubmissions();
        this.showToast('已清除本機快取紀錄');
        this.refreshData(false);
      });

      // Lightbox 放大解說工具列
      this.lbCloseBtn.addEventListener('click', () => this.closeLightbox());
      this.lbZoomInBtn.addEventListener('click', () => this._setZoom(this.lbZoom + 0.25));
      this.lbZoomOutBtn.addEventListener('click', () => this._setZoom(this.lbZoom - 0.25));
      this.lbZoomResetBtn.addEventListener('click', () => this._resetZoomAndPan());

      this.lbToolPanBtn.addEventListener('click', () => this._setLbTool('pan'));
      this.lbToolRedBtn.addEventListener('click', () => this._setLbTool('red'));
      this.lbToolYellowBtn.addEventListener('click', () => this._setLbTool('yellow'));
      this.lbClearDrawBtn.addEventListener('click', () => this._clearAnnotations());

      this.lbPrevBtn.addEventListener('click', () => this._stepLightbox(-1));
      this.lbNextBtn.addEventListener('click', () => this._stepLightbox(1));
      this.lbDownloadBtn.addEventListener('click', () => this._downloadCurrentLightboxPNG());

      // Lightbox 滑鼠滾輪縮放
      this.lbStage.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault();
          const delta = e.deltaY < 0 ? 0.18 : -0.18;
          this._setZoom(this.lbZoom + delta);
        },
        { passive: false }
      );

      // Lightbox 拖曳移動與畫筆標註
      this.lbDrawCanvas.addEventListener('pointerdown', (e) => this._onStagePointerDown(e));
      window.addEventListener('pointermove', (e) => this._onStagePointerMove(e));
      window.addEventListener('pointerup', () => this._onStagePointerUp());

      // 鍵盤快捷鍵（放大解說用）
      window.addEventListener('keydown', (e) => {
        if (this.lbModal.classList.contains('hidden')) return;
        if (e.key === 'Escape') this.closeLightbox();
        else if (e.key === 'ArrowLeft') this._stepLightbox(-1);
        else if (e.key === 'ArrowRight') this._stepLightbox(1);
        else if (e.key === '+' || e.key === '=') this._setZoom(this.lbZoom + 0.2);
        else if (e.key === '-') this._setZoom(this.lbZoom - 0.2);
      });
    }

    /* ==================== 開啟與認證 ==================== */
    open() {
      if (this.isAuthenticated) {
        this.modal.classList.remove('hidden');
        this._refreshSettingsUI();
        this.refreshData(false);
        return;
      }
      this.pwInput.value = '';
      this.authError.classList.add('hidden');
      this.authModal.classList.remove('hidden');
      setTimeout(() => this.pwInput.focus(), 60);
    }

    _verifyPassword() {
      const val = this.pwInput.value.trim();
      if (val === TEACHER_PASSWORD) {
        this.isAuthenticated = true;
        this.authModal.classList.add('hidden');
        this.modal.classList.remove('hidden');
        this._refreshSettingsUI();
        this.refreshData(true);
        this.showToast('✅ 已進入教師後台系統', 'success');
      } else {
        this.authError.classList.remove('hidden');
        this.pwInput.select();
      }
    }

    /* ==================== 載入與渲染畫廊 ==================== */
    async refreshData(notify) {
      this.syncBtn.disabled = true;
      this.syncBtn.textContent = '🔄 同步中...';

      const result = await global.CloudStorage.fetchAllSubmissions();
      this.allSubmissions = result.submissions || [];
      this.totalCountSpan.textContent = this.allSubmissions.length;

      // 顯示雲端連線狀態橫幅
      if (result.cloudStatus === 'synced') {
        this.syncBanner.classList.remove('hidden');
        this.syncBanner.textContent = `☁️ 已連線 Google Sheets：雲端共 ${result.cloudCount} 份報告，合併本機紀錄總計 ${this.allSubmissions.length} 份。點擊任何圖片即可放大作課堂解說！`;
      } else if (result.cloudStatus === 'error') {
        this.syncBanner.classList.remove('hidden');
        this.syncBanner.textContent = `⚠️ Google Sheets 雲端讀取失敗，目前顯示本機紀錄（${result.localCount} 份）。請確認 Apps Script 已部署為「所有人可存取」。`;
      } else {
        this.syncBanner.classList.remove('hidden');
        this.syncBanner.textContent = `ℹ️ 目前為本機模式（共 ${this.allSubmissions.length} 份報告）。如需同步全班多部裝置的報告，請至「Google Sheets 雲端連線設定」貼上 Web App 網址。`;
      }

      this._renderGallery();

      this.syncBtn.disabled = false;
      this.syncBtn.textContent = '🔄 同步雲端資料';
      if (notify) {
        this.showToast(`已更新全班報告（共 ${this.allSubmissions.length} 份）`);
      }
    }

    _renderGallery() {
      let list = [...this.allSubmissions];

      // 班別篩選
      if (this.filterClass !== 'ALL') {
        list = list.filter((s) => s.className === this.filterClass);
      }

      // 搜尋學號或小結關鍵字
      if (this.searchQuery) {
        list = list.filter((s) => {
          const hay = `${s.className} ${s.studentNo} ${String(s.studentNo).padStart(2, '0')} ${s.summary || ''}`.toLowerCase();
          return hay.includes(this.searchQuery);
        });
      }

      // 排序
      if (this.sortBy === 'student') {
        list.sort((a, b) => {
          if (a.className !== b.className) return a.className.localeCompare(b.className);
          return (Number(a.studentNo) || 0) - (Number(b.studentNo) || 0);
        });
      } else {
        list.sort((a, b) => String(b.submittedAt || '').localeCompare(String(a.submittedAt || '')));
      }

      this.filteredSubmissions = list;
      this.galleryGrid.innerHTML = '';

      if (list.length === 0) {
        this.galleryGrid.innerHTML = `
          <div style="grid-column: 1 / -1; text-align:center; padding: 52px 20px; color:#94a3b8;">
            <div style="font-size:3rem; margin-bottom:10px;">📂</div>
            <h3 style="color:#e2e8f0; margin-bottom:8px;">暫未有符合條件的學生 PNG 報告</h3>
            <p style="margin-bottom:16px;">學生在實驗頁點擊「上載到 Google Sheets」後，報告圖片會即時出現在這裡。</p>
            <p style="font-size:0.86rem;">您也可以點擊右上角「✨ 產生範例報告」立即體驗放大解說與課堂螢光筆功能！</p>
          </div>
        `;
        return;
      }

      list.forEach((sub, idx) => {
        const card = document.createElement('article');
        card.className = 'submission-card';

        const noPad = String(sub.studentNo).padStart(2, '0');
        const sourceClass =
          sub.source === 'cloud' ? 'source-cloud' : sub.source === 'demo' ? 'source-demo' : 'source-local';
        const sourceText =
          sub.source === 'cloud' ? '☁️ 雲端' : sub.source === 'demo' ? '✨ 範例' : '💻 本機';

        card.innerHTML = `
          <div class="submission-thumb-wrap" title="點擊放大作課堂解說">
            <img src="${sub.pngDataUrl}" alt="${sub.className} ${noPad}號 探究報告" loading="lazy" />
            <span class="thumb-hover-badge">🔍 放大解說</span>
          </div>
          <div class="submission-meta">
            <div class="submission-top-row">
              <span class="student-tag">${sub.className} 班 · ${noPad} 號</span>
              <span class="source-pill ${sourceClass}">${sourceText}</span>
            </div>
            <div class="submission-time">${sub.displayTime || sub.submittedAt || ''}</div>
            <div class="submission-summary">${this._escapeHtml(sub.summary || '（未填寫觀察小結）')}</div>
            <div class="submission-actions">
              <button type="button" class="mini-primary-btn full-width zoom-open-btn">🔍 放大解說</button>
            </div>
          </div>
        `;

        const imgEl = card.querySelector('.submission-thumb-wrap img');
        if (imgEl && sub.fileId) {
          imgEl.addEventListener('error', async () => {
            if (imgEl.dataset.fallbackTried) return;
            imgEl.dataset.fallbackTried = '1';
            const dataUrl = await global.CloudStorage.fetchCloudImageDataUrl(sub.fileId);
            if (dataUrl) {
              sub.pngDataUrl = dataUrl;
              imgEl.src = dataUrl;
            }
          });
        }

        const openHandler = () => this.openLightbox(idx);
        card.querySelector('.submission-thumb-wrap').addEventListener('click', openHandler);
        card.querySelector('.zoom-open-btn').addEventListener('click', openHandler);

        this.galleryGrid.appendChild(card);
      });
    }

    _escapeHtml(str) {
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    }

    /* ==================== 產生範例學生報告（方便課前試用） ==================== */
    async _generateDemoReports() {
      const samples = [
        {
          student: { className: '5K', studentNo: 3 },
          temps: [10, 22, 35],
          summary:
            '我發現當海面氣溫由 10°C 升到 35°C 時，海水蒸發越來越快，空氣水氣含量由 7.5 g/m³ 大幅上升至 31.6 g/m³，雲層厚度也由 0.8 km 增厚到 8.2 km，雲的形態依次由層狀雲變成積狀雲，最後變成高大積狀雲！'
        },
        {
          student: { className: '5K', studentNo: 15 },
          temps: [8, 16, 24, 32, 37],
          summary:
            '從棒形圖可以清楚看到：溫度越低（8°C、16°C）只會形成較薄的層狀雲；中等溫度（24°C）會形成像棉花的積狀雲；高溫（32°C、37°C）上升氣流非常強，形成非常厚的高大積狀雲。'
        },
        {
          student: { className: '5C', studentNo: 8 },
          temps: [10, 22, 35],
          summary:
            '海面氣溫越高，水分子吸收越多熱能，蒸發變成水氣的速度越快，高空凝結出更多小水滴，所以雲層更厚更高！'
        }
      ];

      for (const s of samples) {
        const records = s.temps.map((t) => {
          const p = global.CloudPhysics.compute(t);
          return {
            temp: p.temp,
            vaporContent: p.vaporContent,
            cloudThickness: p.cloudThickness,
            cloudType: p.cloudType,
            recordedAt: '範例數據'
          };
        });
        const displayTime = new Date().toLocaleString('zh-HK', { hour12: false });
        const pngDataUrl = global.ChartReport.generateReportPNG({
          student: s.student,
          records,
          summary: s.summary,
          timestamp: displayTime
        });

        await global.CloudStorage.saveLocalSubmission({
          id: `DEMO_${s.student.className}_${s.student.studentNo}`,
          className: s.student.className,
          studentNo: s.student.studentNo,
          records,
          summary: s.summary,
          pngDataUrl,
          submittedAt: new Date().toISOString(),
          displayTime,
          source: 'demo'
        });
      }

      this.showToast('✨ 已產生 3 份範例學生 PNG 報告（5K 及 5C），點擊圖片可體驗放大解說！', 'success');
      this.refreshData(false);
    }

    /* ==================== 設定頁與分享連結 ==================== */
    _refreshSettingsUI() {
      const url = global.CloudStorage.getSheetsUrl();
      this.sheetsUrlInput.value = url;

      const base = window.location.origin + window.location.pathname;
      if (url) {
        this.shareUrlInput.value = `${base}?api=${encodeURIComponent(url)}`;
      } else {
        this.shareUrlInput.value = base;
      }
    }

    /* ==================== 匯出 CSV ==================== */
    _exportCSV() {
      if (this.filteredSubmissions.length === 0) {
        this.showToast('目前沒有可匯出的紀錄', 'error');
        return;
      }
      const headers = ['班別', '學號', '提交時間', '來源', '紀錄數', '實驗數據摘要', '觀察小結'];
      const rows = this.filteredSubmissions.map((s) => {
        const recStr = (s.records || [])
          .map((r) => `${r.temp}°C(${r.vaporContent}g/m³,${r.cloudThickness}km,${r.cloudType})`)
          .join(' | ');
        return [
          s.className,
          s.studentNo,
          s.displayTime || s.submittedAt,
          s.source,
          (s.records || []).length,
          recStr,
          (s.summary || '').replace(/\r?\n/g, ' ')
        ];
      });

      const csvContent =
        '\uFEFF' +
        [headers, ...rows]
          .map((cols) => cols.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(','))
          .join('\r\n');

      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `5A8_雲的形成_學生探究紀錄_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      this.showToast('📥 已匯出全班 CSV 總表', 'success');
    }

    /* ==================== 放大解說 Lightbox（含縮放、平移、課堂畫筆） ==================== */
    openLightbox(index) {
      if (!this.filteredSubmissions.length) return;
      this.lbIndex = Math.max(0, Math.min(this.filteredSubmissions.length - 1, index));
      this.lbModal.classList.remove('hidden');
      this._loadLightboxItem();
    }

    closeLightbox() {
      this.lbModal.classList.add('hidden');
    }

    _stepLightbox(delta) {
      if (!this.filteredSubmissions.length) return;
      this.lbIndex = (this.lbIndex + delta + this.filteredSubmissions.length) % this.filteredSubmissions.length;
      this._loadLightboxItem();
    }

    _loadLightboxItem() {
      const item = this.filteredSubmissions[this.lbIndex];
      if (!item) return;

      const noPad = String(item.studentNo).padStart(2, '0');
      this.lbTitle.textContent = `${item.className} 班 · ${noPad} 號`;
      this.lbTime.textContent = item.displayTime || item.submittedAt || '';
      this.lbSummaryPreview.textContent = `📝 觀察小結：${item.summary || '（未填寫）'}`;
      this.lbIndexIndicator.textContent = `${this.lbIndex + 1} / ${this.filteredSubmissions.length}`;

      this._resetZoomAndPan();
      this._setLbTool('pan');

      this.lbImage.onload = () => {
        this._syncDrawCanvasSize();
      };
      this.lbImage.onerror = async () => {
        if (!item.fileId || this.lbImage.dataset.fallbackId === item.fileId) return;
        this.lbImage.dataset.fallbackId = item.fileId;
        const dataUrl = await global.CloudStorage.fetchCloudImageDataUrl(item.fileId);
        if (dataUrl) {
          item.pngDataUrl = dataUrl;
          this.lbImage.src = dataUrl;
        }
      };
      this.lbImage.dataset.fallbackId = '';
      this.lbImage.src = item.pngDataUrl;
    }

    _syncDrawCanvasSize() {
      const w = this.lbImage.clientWidth || 900;
      const h = this.lbImage.clientHeight || 680;
      this.lbDrawCanvas.width = w;
      this.lbDrawCanvas.height = h;
      this._clearAnnotations();
    }

    _setZoom(z) {
      this.lbZoom = Math.max(0.5, Math.min(3.2, Number(z.toFixed(2))));
      this.lbZoomLabel.textContent = `${Math.round(this.lbZoom * 100)}%`;
      this._applyLbTransform();
    }

    _resetZoomAndPan() {
      this.lbZoom = 1;
      this.lbPan = { x: 0, y: 0 };
      this.lbZoomLabel.textContent = '100%';
      this._applyLbTransform();
    }

    _applyLbTransform() {
      this.lbContainer.style.transform = `translate(${this.lbPan.x}px, ${this.lbPan.y}px) scale(${this.lbZoom})`;
    }

    _setLbTool(tool) {
      this.lbTool = tool;
      this.lbToolPanBtn.classList.toggle('active', tool === 'pan');
      this.lbToolRedBtn.classList.toggle('active', tool === 'red');
      this.lbToolYellowBtn.classList.toggle('active', tool === 'yellow');
      this.lbDrawCanvas.style.cursor = tool === 'pan' ? 'grab' : 'crosshair';
    }

    _clearAnnotations() {
      this.lbDrawCtx.clearRect(0, 0, this.lbDrawCanvas.width, this.lbDrawCanvas.height);
    }

    _getCanvasPoint(e) {
      const rect = this.lbDrawCanvas.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / rect.width) * this.lbDrawCanvas.width,
        y: ((e.clientY - rect.top) / rect.height) * this.lbDrawCanvas.height
      };
    }

    _onStagePointerDown(e) {
      if (this.lbModal.classList.contains('hidden')) return;
      if (this.lbTool === 'pan') {
        this.isPanning = true;
        this.panStart = { x: e.clientX - this.lbPan.x, y: e.clientY - this.lbPan.y };
        this.lbDrawCanvas.style.cursor = 'grabbing';
      } else {
        this.isDrawing = true;
        const pt = this._getCanvasPoint(e);
        const ctx = this.lbDrawCtx;
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (this.lbTool === 'red') {
          ctx.strokeStyle = 'rgba(239, 68, 68, 0.92)';
          ctx.lineWidth = 4;
        } else {
          ctx.strokeStyle = 'rgba(250, 204, 21, 0.42)';
          ctx.lineWidth = 18;
        }
      }
    }

    _onStagePointerMove(e) {
      if (this.isPanning) {
        this.lbPan.x = e.clientX - this.panStart.x;
        this.lbPan.y = e.clientY - this.panStart.y;
        this._applyLbTransform();
      } else if (this.isDrawing) {
        const pt = this._getCanvasPoint(e);
        this.lbDrawCtx.lineTo(pt.x, pt.y);
        this.lbDrawCtx.stroke();
      }
    }

    _onStagePointerUp() {
      if (this.isPanning) {
        this.isPanning = false;
        this.lbDrawCanvas.style.cursor = 'grab';
      }
      if (this.isDrawing) {
        this.isDrawing = false;
        this.lbDrawCtx.closePath();
      }
    }

    _downloadCurrentLightboxPNG() {
      const item = this.filteredSubmissions[this.lbIndex];
      if (!item || !item.pngDataUrl) return;
      const noPad = String(item.studentNo).padStart(2, '0');
      const filename = `${item.className}_${noPad}_雲的形成探究報告.png`;
      if (item.pngDataUrl.startsWith('data:')) {
        global.ChartReport.downloadPNG(item.pngDataUrl, filename);
      } else {
        window.open(item.pngDataUrl, '_blank');
      }
    }
  }

  global.TeacherDashboard = TeacherDashboard;
})(window);
