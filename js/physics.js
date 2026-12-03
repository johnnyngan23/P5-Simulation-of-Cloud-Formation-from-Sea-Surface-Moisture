/**
 * 5A8 雲的形成 — 科學推算物理模型
 * 根據海面氣溫 (5°C – 38°C) 即時計算：
 *  - 空氣水氣含量 (g/m³)
 *  - 雲層厚度 (km)
 *  - 雲的形態 (層狀雲 / 積狀雲 / 高大積狀雲)
 *  - 蒸發速率、上升氣流強度與教學解說
 */
(function (global) {
  'use strict';

  const MIN_TEMP = 5;
  const MAX_TEMP = 38;
  const MAX_VAPOR_SCALE = 40;     // 圖表與進度條上限 (g/m³)
  const MAX_THICKNESS_SCALE = 11; // 圖表與進度條上限 (km)

  /**
   * 根據海面氣溫推算各項氣象與成雲指標
   * @param {number} rawTemp 海面氣溫 (°C)
   */
  function computeCloudPhysics(rawTemp) {
    const temp = Math.max(MIN_TEMP, Math.min(MAX_TEMP, Number(rawTemp) || 22));

    // 1. 飽和水氣壓 (Tetens 公式, hPa) -> 絕對濕度 (g/m³)，取海面平均相對濕度 80%
    const es = 6.1078 * Math.exp((17.27 * temp) / (temp + 237.3));
    const satHumidity = (216.7 * es) / (temp + 273.15);
    const vaporContent = Number((satHumidity * 0.80).toFixed(1));

    // 2. 雲層厚度 (km)：隨海面溫度與熱力對流非線性成長 (0.5 km – 10.2 km)
    const u = (temp - MIN_TEMP) / (MAX_TEMP - MIN_TEMP);
    const thicknessRaw = 0.5 + 1.4 * u + 8.3 * Math.pow(u, 2.65);
    const cloudThickness = Number(thicknessRaw.toFixed(1));

    // 3. 蒸發強度與對流強度 (0.15 ~ 1.0)
    const evaporationRate = Number((0.16 + 0.84 * Math.pow(u, 1.35)).toFixed(2));
    const updraftStrength = Number((0.12 + 0.88 * Math.pow(u, 1.85)).toFixed(2));

    // 4. 雲的形態分類
    let cloudTypeKey = 'cumulus';
    let cloudType = '積狀雲';
    let cloudTypeEn = 'Cumulus';
    let badgeClass = 'type-cumulus';
    let accentColor = '#0284c7';
    let chipBg = '#e0f2fe';
    let chipBorder = '#38bdf8';
    let description =
      '海面溫暖，水氣蒸發加快並隨上升氣流向上凝結，形成底部較平、頂部蓬鬆如棉花的積狀雲。';
    let microEvapNote =
      '海面水分子吸收較多熱能，振動加快，越來越多水分子脫離水面蒸發到空氣中。';
    let microCloudNote =
      '適量上升氣流把水氣帶往高空遇冷凝結成小水滴，小水滴聚集形成立體蓬鬆的積狀雲。';

    if (temp <= 17) {
      cloudTypeKey = 'stratus';
      cloudType = '層狀雲';
      cloudTypeEn = 'Stratus';
      badgeClass = 'type-stratus';
      accentColor = '#475569';
      chipBg = '#f1f5f9';
      chipBorder = '#94a3b8';
      description =
        '海面氣溫較低，海水蒸發較慢、上升氣流較弱，水氣平緩鋪展凝結成薄而寬廣的層狀雲。';
      microEvapNote =
        '低溫時水分子熱能較少、運動較緩慢，只有少量表層水分子能脫離海面蒸發成為水氣。';
      microCloudNote =
        '氣流平緩，凝結出的小水滴體積較細小且均勻地水平散佈，形成平坦較薄的層狀雲。';
    } else if (temp >= 30) {
      cloudTypeKey = 'cumulonimbus';
      cloudType = '高大積狀雲';
      cloudTypeEn = 'Cumulonimbus';
      badgeClass = 'type-cumulonimbus';
      accentColor = '#4f46e5';
      chipBg = '#eef2ff';
      chipBorder = '#818cf8';
      description =
        '海面非常炎熱，海水劇烈蒸發產生大量水氣，強烈上升氣流把雲層推向高空，形成高大厚重的積狀雲（甚至發展成雷雨雲）。';
      microEvapNote =
        '高溫提供大量熱能，水分子劇烈運動並迅速衝出海面，空氣中充滿高密度的水氣分子！';
      microCloudNote =
        '劇烈上升氣流使大量小水滴密集碰撞合併變大，高空極冷處更會凝結出少量冰晶，雲體既厚又重！';
    }

    // 溫度顯示顏色（淺色底高對比配色）
    let tempColor = '#0284c7';
    if (temp >= 18 && temp <= 29) tempColor = '#d97706';
    if (temp >= 30) tempColor = '#dc2626';

    return {
      temp,
      vaporContent,
      cloudThickness,
      evaporationRate,
      updraftStrength,
      cloudTypeKey,
      cloudType,
      cloudTypeEn,
      badgeClass,
      accentColor,
      chipBg,
      chipBorder,
      description,
      microEvapNote,
      microCloudNote,
      tempColor,
      vaporPct: Math.min(100, Math.round((vaporContent / MAX_VAPOR_SCALE) * 100)),
      thicknessPct: Math.min(100, Math.round((cloudThickness / MAX_THICKNESS_SCALE) * 100))
    };
  }

  global.CloudPhysics = {
    MIN_TEMP,
    MAX_TEMP,
    MAX_VAPOR_SCALE,
    MAX_THICKNESS_SCALE,
    compute: computeCloudPhysics
  };
})(window);
