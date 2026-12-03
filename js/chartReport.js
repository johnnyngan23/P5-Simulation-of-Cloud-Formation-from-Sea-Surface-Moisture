/**
 * 5A8 雲的形成 — 雙軸棒形圖與高清 PNG 報告生成器
 * 橫軸：海面氣溫 (°C)
 * 左縱軸：雲層厚度 (km)
 * 右縱軸：空氣水氣含量 (g/m³)
 * 棒形圖上方清晰標示相應「雲的形態」（層狀雲 / 積狀雲 / 高大積狀雲）及向量雲朵圖示
 */
(function (global) {
  'use strict';

  const FONT_FAMILY = '"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif';

  function roundRectPath(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  /**
   * 繪製三種雲形態的迷你向量小圖示
   */
  function drawMiniCloudIcon(ctx, cx, cy, typeKey, color) {
    ctx.save();
    ctx.fillStyle = color;
    if (typeKey === 'stratus') {
      // 扁平層狀雲
      roundRectPath(ctx, cx - 12, cy - 3, 24, 6, 3);
      ctx.fill();
      roundRectPath(ctx, cx - 9, cy + 4, 18, 4, 2);
      ctx.globalAlpha = 0.7;
      ctx.fill();
    } else if (typeKey === 'cumulus') {
      // 棉花狀積狀雲
      ctx.beginPath();
      ctx.arc(cx - 6, cy + 2, 5, 0, Math.PI * 2);
      ctx.arc(cx, cy - 1, 6.5, 0, Math.PI * 2);
      ctx.arc(cx + 6.5, cy + 2, 4.8, 0, Math.PI * 2);
      ctx.fillRect(cx - 7, cy + 2, 14, 5);
      ctx.fill();
    } else {
      // 高大積狀雲（高聳塔狀）
      ctx.beginPath();
      ctx.arc(cx - 6, cy + 4, 4.5, 0, Math.PI * 2);
      ctx.arc(cx + 6, cy + 4, 4.5, 0, Math.PI * 2);
      ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
      ctx.arc(cx - 1, cy - 5, 5.2, 0, Math.PI * 2);
      ctx.arc(cx + 3, cy - 4, 4.2, 0, Math.PI * 2);
      ctx.fillRect(cx - 7, cy + 3.5, 14, 4.5);
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * 核心繪製函數：在指定的矩形區域內繪製雙軸分組棒形圖（含雲形態標註）
   */
  function renderBarChartInRect(ctx, records, rect) {
    const sorted = [...records].sort((a, b) => a.temp - b.temp);
    const { x: ox, y: oy, w: rw, h: rh } = rect;

    // 內邊距
    const padLeft = 78;
    const padRight = 82;
    const padTop = 76;
    const padBottom = 68;

    const plotX = ox + padLeft;
    const plotY = oy + padTop;
    const plotW = rw - padLeft - padRight;
    const plotH = rh - padTop - padBottom;

    // 背景
    ctx.fillStyle = '#ffffff';
    roundRectPath(ctx, ox, oy, rw, rh, 14);
    ctx.fill();

    // 圖表主標題與圖例
    ctx.fillStyle = '#0f172a';
    ctx.font = `900 18px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('海面氣溫與雲層厚度、空氣水氣含量及雲的形態關係圖', ox + 22, oy + 14);

    // 圖例 (右上角)
    const legendY = oy + 20;
    const legendRight = ox + rw - 20;

    // 圖例 2：空氣水氣含量
    ctx.font = `700 13px ${FONT_FAMILY}`;
    ctx.textAlign = 'right';
    ctx.fillStyle = '#0369a1';
    ctx.fillText('空氣水氣含量 (g/m³)', legendRight, legendY);
    const w2 = ctx.measureText('空氣水氣含量 (g/m³)').width;
    roundRectPath(ctx, legendRight - w2 - 20, legendY + 1, 14, 14, 3);
    ctx.fillStyle = '#0ea5e9';
    ctx.fill();

    // 圖例 1：雲層厚度
    const l1Right = legendRight - w2 - 36;
    ctx.fillStyle = '#4338ca';
    ctx.fillText('雲層厚度 (km)', l1Right, legendY);
    const w1 = ctx.measureText('雲層厚度 (km)').width;
    roundRectPath(ctx, l1Right - w1 - 20, legendY + 1, 14, 14, 3);
    ctx.fillStyle = '#6366f1';
    ctx.fill();

    if (sorted.length === 0) {
      ctx.fillStyle = '#64748b';
      ctx.font = `600 16px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('尚無實驗數據，請先於主畫面記錄不同海面氣溫的結果', plotX + plotW / 2, plotY + plotH / 2);
      return;
    }

    // 雙縱軸最大值
    const maxThickness = 12; // 左軸 0 ~ 12 km (間隔 2 km)
    const maxVapor = 42;     // 右軸 0 ~ 42 g/m³ (間隔 7 g/m³)
    const gridSteps = 6;

    // 繪製水平網格線與雙縱軸刻度
    ctx.lineWidth = 1;
    for (let i = 0; i <= gridSteps; i++) {
      const frac = i / gridSteps;
      const y = plotY + plotH - frac * plotH;

      ctx.strokeStyle = i === 0 ? '#64748b' : '#e2e8f0';
      ctx.beginPath();
      ctx.moveTo(plotX, y);
      ctx.lineTo(plotX + plotW, y);
      ctx.stroke();

      // 左 Y 軸刻度 (雲層厚度 km)
      const thickTick = Math.round((maxThickness / gridSteps) * i);
      ctx.fillStyle = '#4338ca';
      ctx.font = `700 12px ${FONT_FAMILY}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${thickTick}`, plotX - 10, y);

      // 右 Y 軸刻度 (空氣水氣含量 g/m³)
      const vaporTick = Math.round((maxVapor / gridSteps) * i);
      ctx.fillStyle = '#0369a1';
      ctx.textAlign = 'left';
      ctx.fillText(`${vaporTick}`, plotX + plotW + 10, y);
    }

    // 左右軸主線
    ctx.strokeStyle = '#6366f1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(plotX, plotY);
    ctx.lineTo(plotX, plotY + plotH);
    ctx.stroke();

    ctx.strokeStyle = '#0ea5e9';
    ctx.beginPath();
    ctx.moveTo(plotX + plotW, plotY);
    ctx.lineTo(plotX + plotW, plotY + plotH);
    ctx.stroke();

    // 左軸標題 (旋轉)
    ctx.save();
    ctx.translate(ox + 22, plotY + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = '#4338ca';
    ctx.font = `800 13px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('雲層厚度 (km)', 0, 0);
    ctx.restore();

    // 右軸標題 (旋轉)
    ctx.save();
    ctx.translate(ox + rw - 20, plotY + plotH / 2);
    ctx.rotate(Math.PI / 2);
    ctx.fillStyle = '#0369a1';
    ctx.font = `800 13px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('空氣水氣含量 (g/m³)', 0, 0);
    ctx.restore();

    // X 軸標題
    ctx.fillStyle = '#0f172a';
    ctx.font = `800 14px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText('海面氣溫 (°C)', plotX + plotW / 2, plotY + plotH + 38);

    // 繪製分組棒條
    const groupCount = sorted.length;
    const slotW = plotW / groupCount;
    const barGap = Math.max(6, Math.min(14, slotW * 0.08));
    const barW = Math.max(18, Math.min(44, (slotW * 0.56 - barGap) / 2));

    sorted.forEach((rec, idx) => {
      const centerX = plotX + slotW * (idx + 0.5);
      const thickH = Math.max(4, (rec.cloudThickness / maxThickness) * plotH);
      const vaporH = Math.max(4, (rec.vaporContent / maxVapor) * plotH);

      const bar1X = centerX - barGap / 2 - barW;
      const bar1Y = plotY + plotH - thickH;

      const bar2X = centerX + barGap / 2;
      const bar2Y = plotY + plotH - vaporH;

      // 棒條 1：雲層厚度 (藍紫漸層)
      const grad1 = ctx.createLinearGradient(0, bar1Y, 0, plotY + plotH);
      grad1.addColorStop(0, '#818cf8');
      grad1.addColorStop(1, '#4f46e5');
      ctx.fillStyle = grad1;
      roundRectPath(ctx, bar1X, bar1Y, barW, thickH, 6);
      ctx.fill();

      // 棒條 2：空氣水氣含量 (天青漸層)
      const grad2 = ctx.createLinearGradient(0, bar2Y, 0, plotY + plotH);
      grad2.addColorStop(0, '#38bdf8');
      grad2.addColorStop(1, '#0284c7');
      ctx.fillStyle = grad2;
      roundRectPath(ctx, bar2X, bar2Y, barW, vaporH, 6);
      ctx.fill();

      // 棒條數值標籤
      ctx.font = `800 11.5px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = '#3730a3';
      ctx.fillText(`${rec.cloudThickness}km`, bar1X + barW / 2, bar1Y - 4);

      ctx.fillStyle = '#0369a1';
      ctx.fillText(`${rec.vaporContent}`, bar2X + barW / 2, bar2Y - 4);

      // 橫軸氣溫標籤
      ctx.fillStyle = '#0f172a';
      ctx.font = `900 14px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(`${rec.temp}°C`, centerX, plotY + plotH + 12);

      // 在棒條上方繪製「相應雲的形態」膠囊徽章 + 迷你雲圖示
      const topBarY = Math.min(bar1Y, bar2Y);
      const badgeW = Math.min(Math.max(92, slotW * 0.86), 118);
      const badgeH = 30;
      const badgeY = Math.max(plotY - 26, topBarY - 56);
      const badgeX = centerX - badgeW / 2;

      const pInfo = global.CloudPhysics.compute(rec.temp);

      // 連接虛線（若徽章與柱頂有一點距離）
      if (topBarY - (badgeY + badgeH) > 18) {
        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = pInfo.chipBorder;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(centerX, badgeY + badgeH);
        ctx.lineTo(centerX, topBarY - 18);
        ctx.stroke();
        ctx.restore();
      }

      // 徽章底框
      ctx.fillStyle = pInfo.chipBg;
      ctx.strokeStyle = pInfo.chipBorder;
      ctx.lineWidth = 1.6;
      roundRectPath(ctx, badgeX, badgeY, badgeW, badgeH, 15);
      ctx.fill();
      ctx.stroke();

      // 迷你雲圖示 + 雲形態文字
      drawMiniCloudIcon(ctx, badgeX + 18, badgeY + badgeH / 2, pInfo.cloudTypeKey, pInfo.accentColor);
      ctx.fillStyle = pInfo.accentColor;
      ctx.font = `900 12px ${FONT_FAMILY}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(rec.cloudType, badgeX + 34, badgeY + badgeH / 2 + 0.5);
    });
  }

  /**
   * 即時渲染彈窗中的棒形圖 Canvas
   */
  function drawLiveBarChart(canvas, records) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = 960;
    const cssH = 490;
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    renderBarChartInRect(ctx, records, { x: 0, y: 0, w: cssW, h: cssH });
  }

  /**
   * 支援中文字符的 Canvas 自動換行文字繪製
   */
  function drawWrappedText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
    const paragraphs = String(text || '').split(/\r?\n/);
    let curY = y;
    let linesDrawn = 0;

    for (const para of paragraphs) {
      let line = '';
      for (const ch of para) {
        const testLine = line + ch;
        if (ctx.measureText(testLine).width > maxWidth && line.length > 0) {
          ctx.fillText(line, x, curY);
          line = ch;
          curY += lineHeight;
          linesDrawn++;
          if (linesDrawn >= maxLines) return;
        } else {
          line = testLine;
        }
      }
      if (line) {
        ctx.fillText(line, x, curY);
        curY += lineHeight;
        linesDrawn++;
        if (linesDrawn >= maxLines) return;
      }
    }
  }

  /**
   * 生成完整高清 PNG 探究報告海報 (1400 x 1060)
   * 包含：學生資料、雙軸棒形圖（含雲形態標示）、實驗數據摘要、觀察小結
   * @returns {string} PNG DataURL
   */
  function generateReportPNG({ student, records, summary, timestamp }) {
    const W = 1400;
    const H = 1060;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    // 整體淺藍科學簡報底色
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, '#f0f9ff');
    bgGrad.addColorStop(1, '#e0f2fe');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // 1. 頂部標題橫幅
    const headerGrad = ctx.createLinearGradient(0, 0, W, 118);
    headerGrad.addColorStop(0, '#0c4a6e');
    headerGrad.addColorStop(0.55, '#0284c7');
    headerGrad.addColorStop(1, '#2563eb');
    ctx.fillStyle = headerGrad;
    ctx.fillRect(0, 0, W, 118);

    ctx.fillStyle = '#bae6fd';
    ctx.font = `700 16px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('小學五年級科學科 · 單元 5A8 雲的形成 · 互動探究學習報告', 40, 22);

    ctx.fillStyle = '#ffffff';
    ctx.font = `900 34px ${FONT_FAMILY}`;
    ctx.fillText('☁️ 海面水氣成雲 — 觀測棒形圖與探究小結', 38, 52);

    // 右上角學生資訊卡片
    const cardW = 340;
    const cardX = W - cardW - 36;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    roundRectPath(ctx, cardX, 20, cardW, 78, 14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const classStr = student ? student.className : '5K';
    const noStr = student ? String(student.studentNo).padStart(2, '0') : '01';
    const timeStr = timestamp || new Date().toLocaleString('zh-HK', { hour12: false });

    ctx.fillStyle = '#ffffff';
    ctx.font = `900 24px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.fillText(`班別：${classStr}　學號：${noStr} 號`, cardX + 20, 32);

    ctx.fillStyle = '#e0f2fe';
    ctx.font = `500 14px ${FONT_FAMILY}`;
    ctx.fillText(`提交時間：${timeStr}`, cardX + 20, 68);

    // 2. 中央雙軸棒形圖卡片
    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.10)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 8;
    renderBarChartInRect(ctx, records, { x: 38, y: 140, w: W - 76, h: 525 });
    ctx.restore();

    // 3. 下方左側：實驗數據摘要表
    const sorted = [...records].sort((a, b) => a.temp - b.temp).slice(0, 7);
    const leftBoxX = 38;
    const boxY = 688;
    const boxH = 334;
    const leftBoxW = 630;

    ctx.fillStyle = '#ffffff';
    roundRectPath(ctx, leftBoxX, boxY, leftBoxW, boxH, 16);
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = `900 19px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(`📋 實驗觀測數據紀錄（共 ${records.length} 筆）`, leftBoxX + 22, boxY + 18);

    // 表頭
    const cols = [
      { label: '海面氣溫', x: leftBoxX + 24, w: 120 },
      { label: '空氣水氣含量', x: leftBoxX + 150, w: 155 },
      { label: '雲層厚度', x: leftBoxX + 315, w: 120 },
      { label: '雲的形態', x: leftBoxX + 445, w: 160 }
    ];
    ctx.fillStyle = '#f1f5f9';
    roundRectPath(ctx, leftBoxX + 18, boxY + 52, leftBoxW - 36, 34, 8);
    ctx.fill();

    ctx.fillStyle = '#334155';
    ctx.font = `800 14px ${FONT_FAMILY}`;
    cols.forEach((c) => {
      ctx.fillText(c.label, c.x, boxY + 62);
    });

    // 資料列
    sorted.forEach((r, i) => {
      const rowY = boxY + 96 + i * 32;
      if (i % 2 === 1) {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(leftBoxX + 18, rowY - 5, leftBoxW - 36, 30);
      }
      ctx.fillStyle = '#0f172a';
      ctx.font = `700 14px ${FONT_FAMILY}`;
      ctx.fillText(`${r.temp} °C`, cols[0].x, rowY);
      ctx.fillStyle = '#0369a1';
      ctx.fillText(`${r.vaporContent} g/m³`, cols[1].x, rowY);
      ctx.fillStyle = '#4338ca';
      ctx.fillText(`${r.cloudThickness} km`, cols[2].x, rowY);

      const pInfo = global.CloudPhysics.compute(r.temp);
      ctx.fillStyle = pInfo.accentColor;
      ctx.font = `800 14px ${FONT_FAMILY}`;
      ctx.fillText(r.cloudType, cols[3].x, rowY);
    });

    // 4. 下方右側：學生觀察小結卡片
    const rightBoxX = leftBoxX + leftBoxW + 24;
    const rightBoxW = W - rightBoxX - 38;

    ctx.fillStyle = '#ffffff';
    roundRectPath(ctx, rightBoxX, boxY, rightBoxW, boxH, 16);
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // 小結標題帶
    ctx.fillStyle = '#0ea5e9';
    roundRectPath(ctx, rightBoxX, boxY, rightBoxW, 52, 16);
    ctx.fill();
    ctx.fillRect(rightBoxX, boxY + 26, rightBoxW, 26);

    ctx.fillStyle = '#ffffff';
    ctx.font = `900 19px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('📝 觀察小結與科學探究發現', rightBoxX + 22, boxY + 26);

    const summaryText =
      (summary && summary.trim()) ||
      '（學生尚未填寫文字小結）';

    ctx.fillStyle = '#1e293b';
    ctx.font = `500 18px ${FONT_FAMILY}`;
    ctx.textBaseline = 'top';
    drawWrappedText(ctx, summaryText, rightBoxX + 24, boxY + 72, rightBoxW - 48, 32, 7);

    // 頁尾小字
    ctx.fillStyle = '#64748b';
    ctx.font = `500 13px ${FONT_FAMILY}`;
    ctx.textAlign = 'right';
    ctx.fillText('5A8 雲的形成互動科學探究平台', W - 40, H - 24);

    return canvas.toDataURL('image/png');
  }

  /**
   * 觸發瀏覽器下載 PNG 檔案
   */
  function downloadPNG(dataUrl, filename) {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  global.ChartReport = {
    drawLiveBarChart,
    generateReportPNG,
    downloadPNG
  };
})(window);
