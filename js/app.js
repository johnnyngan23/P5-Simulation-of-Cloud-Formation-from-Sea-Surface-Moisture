/**
 * 5A8 雲的形成 — 主應用程式控制器
 * 串連：學生登入系統、海面氣溫探究控制、3D 場景與海面熱點、
 *      右上角微觀粒子放大鏡、觀測數據與棒形圖彈窗、Google Sheets 上載與教師後台
 */
(function (global) {
  'use strict';

  const AppState = {
    student: null,          // { className: '5K' | '5C', studentNo: number }
    temp: 22,
    physics: global.CloudPhysics.compute(22),
    records: [],
    summary: '',
    microOpen: false,
    microMode: 'evaporation',
    activeHotspot: null
  };

  let scene3D = null;
  let microscope = null;
  let teacherDashboard = null;

  /* ==================== Toast 提示工具 ==================== */
  function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(8px)';
      el.style.transition = 'all 0.25s ease';
      setTimeout(() => el.remove(), 260);
    }, 3200);
  }

  /* ==================== 1. 學生登入系統 ==================== */
  function initLoginUI() {
    const classBtns = document.querySelectorAll('.class-btn');
    const noInput = document.getElementById('student-no-input');
    const quickGrid = document.getElementById('quick-no-grid');
    const startBtn = document.getElementById('start-inquiry-btn');
    const errorBox = document.getElementById('login-error');

    let selectedClass = '5K';

    // 快捷學號選取 (1–12 常用快選，亦可直接輸入 1–40)
    quickGrid.innerHTML = '';
    for (let n = 1; n <= 12; n++) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'quick-no-chip';
      chip.textContent = String(n).padStart(2, '0');
      chip.addEventListener('click', () => {
        noInput.value = n;
        quickGrid.querySelectorAll('.quick-no-chip').forEach((c) => c.classList.remove('active'));
        chip.classList.add('active');
        errorBox.classList.add('hidden');
      });
      quickGrid.appendChild(chip);
    }

    classBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        classBtns.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        selectedClass = btn.dataset.class;
      });
    });

    noInput.addEventListener('input', () => {
      errorBox.classList.add('hidden');
      quickGrid.querySelectorAll('.quick-no-chip').forEach((c) => {
        c.classList.toggle('active', Number(c.textContent) === Number(noInput.value));
      });
    });

    function handleLogin() {
      const num = parseInt(noInput.value, 10);
      if (isNaN(num) || num < 1 || num > 40) {
        errorBox.textContent = '請輸入有效的學號（1 至 40 之間的數字）';
        errorBox.classList.remove('hidden');
        noInput.focus();
        return;
      }
      enterInquiryApp({ className: selectedClass, studentNo: num });
    }

    startBtn.addEventListener('click', handleLogin);
    noInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') handleLogin();
    });

    // 若之前已登入，直接恢復狀態
    const saved = global.CloudStorage.getStudentSession();
    if (saved && saved.className && saved.studentNo) {
      enterInquiryApp(saved);
    }
  }

  function enterInquiryApp(student) {
    AppState.student = student;
    global.CloudStorage.setStudentSession(student);

    // 載入此學生的紀錄與觀察小結
    AppState.records = global.CloudStorage.loadStudentRecords(student);
    AppState.summary = global.CloudStorage.loadStudentSummary(student);

    const noPad = String(student.studentNo).padStart(2, '0');
    document.getElementById('display-student-label').textContent = `${student.className} · ${noPad} 號`;
    document.getElementById('records-student-subtitle').textContent = `學生：${student.className} 班 · ${noPad} 號`;
    document.getElementById('observation-summary').value = AppState.summary;

    document.getElementById('login-screen').classList.add('hidden');
    document.getElementById('app-shell').classList.remove('hidden');

    // 初始化 3D 場景與微觀模擬器（只初始化一次）
    if (!scene3D) {
      scene3D = new global.CloudScene3D(
        document.getElementById('scene-canvas'),
        document.getElementById('hotspots-layer'),
        (hotspotId) => handleHotspotSelected(hotspotId)
      );
    }
    if (!microscope) {
      microscope = new global.MicroscopeSimulator(document.getElementById('microscope-canvas'));
    }

    updateTemperature(AppState.temp);
    updateRecordCountBadge();
    showToast(`歡迎 ${student.className} 班 ${noPad} 號同學！請拖動氣溫滑桿開始探究 ☁️`, 'success');
  }

  /* ==================== 2. 海面水氣成雲控制器 ==================== */
  function updateTemperature(newTemp) {
    const temp = Math.max(5, Math.min(38, Math.round(Number(newTemp) || 22)));
    AppState.temp = temp;
    AppState.physics = global.CloudPhysics.compute(temp);
    const p = AppState.physics;

    // 滑桿與數字
    document.getElementById('temp-slider').value = temp;
    const tempValEl = document.getElementById('temp-value');
    tempValEl.textContent = temp;
    tempValEl.style.color = p.tempColor;

    // 快捷鍵狀態
    document.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.temp) === temp);
    });

    // 即時推算指標
    document.getElementById('vapor-value').textContent = p.vaporContent.toFixed(1);
    document.getElementById('vapor-bar').style.width = `${p.vaporPct}%`;

    document.getElementById('thickness-value').textContent = p.cloudThickness.toFixed(1);
    document.getElementById('thickness-bar').style.width = `${p.thicknessPct}%`;

    const badge = document.getElementById('cloud-type-badge');
    badge.textContent = p.cloudType;
    badge.className = `cloud-type-badge ${p.badgeClass}`;
    document.getElementById('cloud-type-desc').textContent = p.description;

    // 同步至 3D 場景與微觀放大鏡
    if (scene3D) scene3D.setPhysics(p);
    if (microscope) microscope.setPhysics(p);
    updateMicroscopeInfoUI();

    // 若熱點解說卡正開啟，同步更新即時數據
    if (AppState.activeHotspot) {
      renderHotspotCard(AppState.activeHotspot);
    }
  }

  /* ==================== 3. 3D 視角與海面觀測熱點 ==================== */
  function setActiveCameraNav(viewName) {
    document.querySelectorAll('.cam-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });
  }

  function handleHotspotSelected(hotspotId) {
    AppState.activeHotspot = hotspotId;
    setActiveCameraNav(hotspotId);
    renderHotspotCard(hotspotId);
    document.getElementById('hotspot-card').classList.remove('hidden');
  }

  function renderHotspotCard(hotspotId) {
    const p = AppState.physics;
    const titleEl = document.getElementById('hotspot-card-title');
    const descEl = document.getElementById('hotspot-card-desc');
    const metricsEl = document.getElementById('hotspot-card-metrics');
    const microBtn = document.getElementById('hotspot-open-micro-btn');

    if (hotspotId === 'ocean') {
      titleEl.textContent = '🌊 海面觀測熱點（蒸發區）';
      descEl.textContent = `目前海面氣溫 ${p.temp}°C，陽光加熱海水促使液態水分子吸收熱能蒸發成水氣。`;
      metricsEl.innerHTML = `
        <span class="hotspot-metric-pill">🌡️ ${p.temp}°C</span>
        <span class="hotspot-metric-pill">💧 ${p.vaporContent} g/m³</span>
        <span class="hotspot-metric-pill">🔥 蒸發 ${Math.round(p.evaporationRate * 100)}%</span>
      `;
      microBtn.textContent = '🔬 觀察蒸發微觀';
      microBtn.dataset.targetMode = 'evaporation';
    } else if (hotspotId === 'convection') {
      titleEl.textContent = '⬆️ 上升氣流熱點（對流區）';
      descEl.textContent =
        p.temp <= 17
          ? '海面溫度偏低，上升氣流較緩慢，水氣主要平緩擴散。'
          : p.temp <= 29
          ? '溫暖潮濕空氣變輕並穩定上升，將水氣帶往高空較冷處。'
          : '炎熱海面引發劇烈熱對流，強勁上升氣流迅速把大量水氣推向高空。';
      metricsEl.innerHTML = `
        <span class="hotspot-metric-pill">⬆️ 對流 ${Math.round(p.updraftStrength * 100)}%</span>
        <span class="hotspot-metric-pill">💧 ${p.vaporContent} g/m³</span>
      `;
      microBtn.textContent = '🔬 觀察蒸發微觀';
      microBtn.dataset.targetMode = 'evaporation';
    } else {
      titleEl.textContent = `☁️ 雲層構造（${p.cloudType}）`;
      descEl.textContent = p.description;
      metricsEl.innerHTML = `
        <span class="hotspot-metric-pill">☁️ ${p.cloudType}</span>
        <span class="hotspot-metric-pill">📏 厚度 ${p.cloudThickness} km</span>
      `;
      microBtn.textContent = '🔬 觀察雲的結構';
      microBtn.dataset.targetMode = 'cloud';
    }
  }

  /* ==================== 4. 右側獨立微觀粒子放大鏡 ==================== */
  function setMicroscopeOpen(open, preferredMode) {
    AppState.microOpen = open;
    const launcher = document.getElementById('microscope-toggle-btn');
    const panel = document.getElementById('microscope-panel');
    const widget = document.getElementById('microscope-widget');

    launcher.classList.toggle('hidden', open);
    panel.classList.toggle('hidden', !open);
    widget.classList.toggle('collapsed', !open);

    if (preferredMode) {
      setMicroscopeMode(preferredMode);
    }
    if (microscope) {
      microscope.setVisible(open);
    }
    if (scene3D) {
      requestAnimationFrame(() => scene3D.resize());
    }
  }

  function setMicroscopeMode(mode) {
    AppState.microMode = mode === 'cloud' ? 'cloud' : 'evaporation';
    document.querySelectorAll('.micro-tab').forEach((t) => {
      const active = t.dataset.mode === AppState.microMode;
      t.classList.toggle('active', active);
      t.setAttribute('aria-selected', String(active));
    });
    if (microscope) microscope.setMode(AppState.microMode);
    updateMicroscopeInfoUI();
  }

  function updateMicroscopeInfoUI() {
    const p = AppState.physics;
    const badge = document.getElementById('micro-badge-overlay');
    const legend = document.getElementById('micro-legend');
    const exp = document.getElementById('micro-explanation');

    if (AppState.microMode === 'evaporation') {
      badge.textContent = `海面氣溫 ${p.temp}°C · 水氣 ${p.vaporContent} g/m³`;
      legend.innerHTML = `
        <span class="legend-item"><span class="legend-dot" style="background:#38bdf8"></span>液態水分子</span>
        <span class="legend-item"><span class="legend-dot" style="background:#7dd3fc"></span>蒸發水氣分子</span>
        <span class="legend-item"><span class="legend-dot" style="background:#fbbf24"></span>太陽熱能</span>
      `;
      exp.textContent = p.microEvapNote;
    } else {
      badge.textContent = `${p.cloudType} · 厚度 ${p.cloudThickness} km`;
      legend.innerHTML = `
        <span class="legend-item"><span class="legend-dot" style="background:#e0f2fe"></span>凝結小水滴</span>
        <span class="legend-item"><span class="legend-dot" style="background:#64748b"></span>凝結核(微塵)</span>
        ${
          p.cloudTypeKey === 'cumulonimbus'
            ? '<span class="legend-item"><span class="legend-dot" style="background:#ffffff"></span>高空冰晶</span>'
            : '<span class="legend-item"><span class="legend-dot" style="background:#fbbf24"></span>上升氣流</span>'
        }
      `;
      exp.textContent = p.microCloudNote;
    }
  }

  /* ==================== 5. 實驗數據紀錄、棒形圖與 Google Sheets 上載 ==================== */
  function recordCurrentExperiment() {
    if (!AppState.student) return;
    const p = AppState.physics;
    const nowTime = new Date().toLocaleTimeString('zh-HK', { hour12: false });

    const existingIdx = AppState.records.findIndex((r) => r.temp === p.temp);
    const entry = {
      temp: p.temp,
      vaporContent: p.vaporContent,
      cloudThickness: p.cloudThickness,
      cloudType: p.cloudType,
      recordedAt: nowTime
    };

    if (existingIdx >= 0) {
      AppState.records[existingIdx] = entry;
      showToast(`📌 已更新 ${p.temp}°C 的實驗數據（${p.cloudType}）`);
    } else {
      AppState.records.push(entry);
      AppState.records.sort((a, b) => a.temp - b.temp);
      showToast(`✅ 已記錄 ${p.temp}°C：水氣 ${p.vaporContent} g/m³，厚度 ${p.cloudThickness} km（${p.cloudType}）`, 'success');
    }

    global.CloudStorage.saveStudentRecords(AppState.student, AppState.records);
    updateRecordCountBadge();
  }

  function updateRecordCountBadge() {
    const count = AppState.records.length;
    document.getElementById('record-count-badge').textContent = count;
    document.getElementById('table-count-span').textContent = count;
  }

  function openRecordsModal(defaultTab = 'chart') {
    document.getElementById('records-modal').classList.remove('hidden');
    document.getElementById('upload-status-msg').textContent = '';
    switchRecordsTab(defaultTab);
    renderRecordsModalContent();
  }

  function switchRecordsTab(tabName) {
    document.querySelectorAll('.modal-tab').forEach((t) => {
      t.classList.toggle('active', t.dataset.tab === tabName);
    });
    document.getElementById('tab-chart').classList.toggle('hidden', tabName !== 'chart');
    document.getElementById('tab-table').classList.toggle('hidden', tabName !== 'table');
  }

  function renderRecordsModalContent() {
    updateRecordCountBadge();
    const sorted = [...AppState.records].sort((a, b) => a.temp - b.temp);

    // 切換空白提示與圖表內容
    const isEmpty = sorted.length === 0;
    document.getElementById('empty-chart-guide').classList.toggle('hidden', !isEmpty);
    document.getElementById('chart-content-area').classList.toggle('hidden', isEmpty);

    if (!isEmpty) {
      global.ChartReport.drawLiveBarChart(document.getElementById('bar-chart-canvas'), sorted);
    }

    // 渲染詳細實驗數據表格
    const tbody = document.getElementById('records-table-body');
    tbody.innerHTML = '';
    if (isEmpty) {
      tbody.innerHTML = `<tr><td colspan="7" style="padding:28px; color:#94a3b8;">尚未有實驗數據紀錄</td></tr>`;
      return;
    }

    sorted.forEach((rec, idx) => {
      const tr = document.createElement('tr');
      const pInfo = global.CloudPhysics.compute(rec.temp);
      tr.innerHTML = `
        <td>${idx + 1}</td>
        <td><strong>${rec.temp} °C</strong></td>
        <td style="color:#7dd3fc;"><strong>${rec.vaporContent}</strong> g/m³</td>
        <td style="color:#a5b4fc;"><strong>${rec.cloudThickness}</strong> km</td>
        <td><span class="cloud-type-badge ${pInfo.badgeClass}">${rec.cloudType}</span></td>
        <td style="color:#94a3b8;">${rec.recordedAt || '-'}</td>
        <td><button type="button" class="row-delete-btn" data-temp="${rec.temp}">刪除</button></td>
      `;
      tr.querySelector('.row-delete-btn').addEventListener('click', () => {
        AppState.records = AppState.records.filter((r) => r.temp !== rec.temp);
        global.CloudStorage.saveStudentRecords(AppState.student, AppState.records);
        renderRecordsModalContent();
        showToast(`已刪除 ${rec.temp}°C 的紀錄`);
      });
      tbody.appendChild(tr);
    });
  }

  function handleDownloadPNG() {
    if (AppState.records.length === 0) {
      showToast('請先記錄至少一筆實驗數據', 'error');
      return;
    }
    const summaryText = document.getElementById('observation-summary').value.trim();
    const pngDataUrl = global.ChartReport.generateReportPNG({
      student: AppState.student,
      records: AppState.records,
      summary: summaryText
    });
    const noPad = String(AppState.student.studentNo).padStart(2, '0');
    const filename = `${AppState.student.className}_${noPad}_5A8雲的形成探究報告.png`;
    global.ChartReport.downloadPNG(pngDataUrl, filename);
    showToast('🖼️ 已下載高清 PNG 探究報告圖片！', 'success');
  }

  async function handleUploadToSheets() {
    if (AppState.records.length === 0) {
      showToast('請先記錄至少一筆實驗數據再上載', 'error');
      return;
    }
    const btn = document.getElementById('upload-sheets-btn');
    const statusEl = document.getElementById('upload-status-msg');
    const summaryText = document.getElementById('observation-summary').value.trim();

    btn.disabled = true;
    btn.innerHTML = '<span>⏳</span> 正在生成 PNG 並上載...';
    statusEl.textContent = '正在合成棒形圖報告並傳送中...';

    try {
      const pngDataUrl = global.ChartReport.generateReportPNG({
        student: AppState.student,
        records: AppState.records,
        summary: summaryText
      });

      const res = await global.CloudStorage.submitReport({
        student: AppState.student,
        records: AppState.records,
        summary: summaryText,
        pngDataUrl
      });

      statusEl.textContent = res.message;
      showToast(res.cloudSynced ? '☁️ 已成功上載到 Google Sheets！' : '✅ 報告已提交至教師後台！', 'success');
    } catch (err) {
      statusEl.textContent = '上載時發生錯誤，請稍後再試。';
      showToast('上載失敗，請檢查網絡連線', 'error');
    } finally {
      btn.disabled = false;
      btn.innerHTML = '<span>☁️</span> 上載到 Google Sheets';
    }
  }

  /* ==================== 6. 綁定全介面事件 ==================== */
  function bindGlobalEvents() {
    // 登出 / 切換學生
    document.getElementById('switch-student-btn').addEventListener('click', () => {
      global.CloudStorage.setStudentSession(null);
      document.getElementById('app-shell').classList.add('hidden');
      document.getElementById('login-screen').classList.remove('hidden');
    });

    // 海面氣溫滑桿與快捷鍵 (10°C, 22°C, 35°C)
    document.getElementById('temp-slider').addEventListener('input', (e) => {
      updateTemperature(e.target.value);
    });
    document.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => updateTemperature(btn.dataset.temp));
    });

    // 3D 視角列控制
    document.querySelectorAll('.cam-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const view = btn.dataset.view;
        setActiveCameraNav(view);
        if (scene3D) scene3D.focusView(view);
        if (view === 'overview') {
          AppState.activeHotspot = null;
          document.getElementById('hotspot-card').classList.add('hidden');
        } else {
          handleHotspotSelected(view);
        }
      });
    });

    // 熱點氣泡關閉與跳轉微觀放大鏡
    document.getElementById('close-hotspot-card').addEventListener('click', () => {
      AppState.activeHotspot = null;
      document.getElementById('hotspot-card').classList.add('hidden');
    });
    document.getElementById('hotspot-open-micro-btn').addEventListener('click', (e) => {
      const targetMode = e.currentTarget.dataset.targetMode || 'evaporation';
      setMicroscopeOpen(true, targetMode);
    });

    // 右上角微觀粒子放大鏡控制
    document.getElementById('microscope-toggle-btn').addEventListener('click', () => {
      setMicroscopeOpen(true);
    });
    document.getElementById('microscope-collapse-btn').addEventListener('click', () => {
      setMicroscopeOpen(false);
    });
    document.querySelectorAll('.micro-tab').forEach((tab) => {
      tab.addEventListener('click', () => setMicroscopeMode(tab.dataset.mode));
    });

    // 數據紀錄與彈窗
    document.getElementById('record-data-btn').addEventListener('click', recordCurrentExperiment);
    document.getElementById('open-records-btn').addEventListener('click', () => openRecordsModal('chart'));
    document.getElementById('quick-chart-btn').addEventListener('click', () => openRecordsModal('chart'));
    document.getElementById('close-records-modal').addEventListener('click', () => {
      document.getElementById('records-modal').classList.add('hidden');
    });
    document.getElementById('back-to-experiment-btn').addEventListener('click', () => {
      document.getElementById('records-modal').classList.add('hidden');
    });

    document.querySelectorAll('.modal-tab').forEach((tab) => {
      tab.addEventListener('click', () => switchRecordsTab(tab.dataset.tab));
    });

    // 觀察小結自動存檔與引導句型按鈕
    const summaryEl = document.getElementById('observation-summary');
    summaryEl.addEventListener('input', () => {
      AppState.summary = summaryEl.value;
      if (AppState.student) {
        global.CloudStorage.saveStudentSummary(AppState.student, AppState.summary);
      }
    });

    document.getElementById('fill-guide-btn').addEventListener('click', () => {
      const template =
        '我觀察到：當海面氣溫升高時，海水蒸發變（快／慢），空氣水氣含量會（增加／減少），雲層厚度會（變厚／變薄）。低溫時容易形成（層狀雲），溫和時形成（積狀雲），高溫時會形成（高大積狀雲）。';
      summaryEl.value = summaryEl.value ? `${summaryEl.value}\n${template}` : template;
      summaryEl.dispatchEvent(new Event('input'));
      summaryEl.focus();
    });

    document.getElementById('clear-all-records-btn').addEventListener('click', () => {
      if (!confirm('確定要清空目前所有的實驗數據紀錄嗎？')) return;
      AppState.records = [];
      global.CloudStorage.saveStudentRecords(AppState.student, []);
      renderRecordsModalContent();
      showToast('已清空全部實驗數據紀錄');
    });

    document.getElementById('download-png-btn').addEventListener('click', handleDownloadPNG);
    document.getElementById('upload-sheets-btn').addEventListener('click', handleUploadToSheets);

    // 教師後台入口（登入頁與主頁皆可進入）
    teacherDashboard = new global.TeacherDashboard(showToast);
    document.getElementById('login-teacher-btn').addEventListener('click', () => teacherDashboard.open());
    document.getElementById('open-teacher-btn').addEventListener('click', () => teacherDashboard.open());
  }

  /* ==================== 啟動 ==================== */
  document.addEventListener('DOMContentLoaded', () => {
    bindGlobalEvents();
    initLoginUI();
  });
})(window);
