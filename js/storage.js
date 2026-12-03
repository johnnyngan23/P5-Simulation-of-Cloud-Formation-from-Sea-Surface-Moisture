/**
 * 5A8 雲的形成 — 數據儲存與 Google Sheets 雲端串接模組
 * 1. 使用 IndexedDB 儲存本機高解析度 PNG 學生報告（避免 localStorage 5MB 上限）
 * 2. 支援串接 Google Apps Script Web App，將數據與 PNG 報告同步至 Google Sheets / Drive
 * 3. 支援透過網址參數 ?api=<AppsScriptURL> 自動套用老師設定，課堂學生免手動設定
 */
(function (global) {
  'use strict';

  const DB_NAME = 'CloudInquiry5A8_DB';
  const DB_VERSION = 1;
  const STORE_NAME = 'submissions';

  const KEY_SHEETS_URL = 'cloud5a8_sheets_webapp_url';
  const KEY_STUDENT_SESSION = 'cloud5a8_student_session';
  const KEY_RECORDS_PREFIX = 'cloud5a8_records_';
  const KEY_SUMMARY_PREFIX = 'cloud5a8_summary_';

  // 已預先綁定老師的 Google Apps Script Web App，所有 iPad 開啟即自動連線（免再手動設定）
  const DEFAULT_SHEETS_URL =
    'https://script.google.com/macros/s/AKfycbyvtjOY_8h2f8v3gtykQT8mBoAX-iKBQATdL7FT81ls9w4Bn6gb2Vlg-ZSjhws0h0Qu7Q/exec';

  // 老師指定的 Google 試算表與 Google Drive PNG 資料夾
  const TARGET_SHEET_URL =
    'https://docs.google.com/spreadsheets/d/1KVizXLHAxhfVQ42Op3mg7_B44aOaCmH5kAgpyHyovQ0/edit?gid=293124863#gid=293124863';
  const TARGET_DRIVE_FOLDER_URL =
    'https://drive.google.com/drive/u/0/folders/1_8Bjm35ICegefiqbVCc8-kbHRHIl3ltO';

  /* ==================== IndexedDB 輔助 ==================== */
  function openDB() {
    return new Promise((resolve, reject) => {
      if (!global.indexedDB) {
        resolve(null);
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function saveLocalSubmission(submission) {
    const db = await openDB();
    if (!db) return submission;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(submission);
      tx.oncomplete = () => resolve(submission);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function getLocalSubmissions() {
    const db = await openDB();
    if (!db) return [];
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async function deleteLocalSubmission(id) {
    const db = await openDB();
    if (!db) return;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function clearLocalSubmissions() {
    const db = await openDB();
    if (!db) return;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  /* ==================== Google Sheets URL 管理 ==================== */
  function initSheetsUrlFromQuery() {
    try {
      const params = new URLSearchParams(window.location.search);
      const apiParam = params.get('api');
      if (apiParam && apiParam.startsWith('http')) {
        localStorage.setItem(KEY_SHEETS_URL, apiParam.trim());
      }
    } catch (e) {
      // ignore
    }
  }

  function getSheetsUrl() {
    return (localStorage.getItem(KEY_SHEETS_URL) || DEFAULT_SHEETS_URL || '').trim();
  }

  function setSheetsUrl(url) {
    const clean = (url || '').trim();
    if (clean) {
      localStorage.setItem(KEY_SHEETS_URL, clean);
    } else {
      localStorage.removeItem(KEY_SHEETS_URL);
    }
    return clean;
  }

  /* ==================== 學生登入與實驗草稿 ==================== */
  function getStudentSession() {
    try {
      const raw = localStorage.getItem(KEY_STUDENT_SESSION);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function setStudentSession(student) {
    if (student) {
      localStorage.setItem(KEY_STUDENT_SESSION, JSON.stringify(student));
    } else {
      localStorage.removeItem(KEY_STUDENT_SESSION);
    }
  }

  function getStudentKey(student) {
    return `${student.className}_${String(student.studentNo).padStart(2, '0')}`;
  }

  function loadStudentRecords(student) {
    try {
      const raw = localStorage.getItem(KEY_RECORDS_PREFIX + getStudentKey(student));
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }

  function saveStudentRecords(student, records) {
    localStorage.setItem(KEY_RECORDS_PREFIX + getStudentKey(student), JSON.stringify(records));
  }

  function loadStudentSummary(student) {
    return localStorage.getItem(KEY_SUMMARY_PREFIX + getStudentKey(student)) || '';
  }

  function saveStudentSummary(student, text) {
    localStorage.setItem(KEY_SUMMARY_PREFIX + getStudentKey(student), text || '');
  }

  /* ==================== Google Sheets 上載與同步 ==================== */
  /**
   * 將學生實驗報告與 PNG 上載至 Google Sheets，同時備份至本機 IndexedDB
   */
  async function submitReport({ student, records, summary, pngDataUrl }) {
    const nowIso = new Date().toISOString();
    const displayTime = new Date().toLocaleString('zh-HK', { hour12: false });
    const id = `${student.className}_${String(student.studentNo).padStart(2, '0')}_${Date.now()}`;

    const submission = {
      id,
      className: student.className,
      studentNo: Number(student.studentNo),
      records,
      summary: (summary || '').trim(),
      pngDataUrl,
      submittedAt: nowIso,
      displayTime,
      source: 'local'
    };

    // 先存一份到本機 IndexedDB，確保教師在同機也能立即檢視
    await saveLocalSubmission(submission);

    const webAppUrl = getSheetsUrl();
    if (!webAppUrl) {
      return {
        ok: true,
        cloudSynced: false,
        submission,
        message: '已儲存至本機教師後台！（提示：老師於後台設定 Google Sheets 網址後即可自動同步至雲端試算表）'
      };
    }

    // 準備傳送給 Google Apps Script 的資料（使用 text/plain 避免 CORS preflight 問題）
    const payload = {
      id,
      className: student.className,
      studentNo: Number(student.studentNo),
      displayTime,
      submittedAt: nowIso,
      summary: submission.summary,
      records,
      pngBase64: pngDataUrl
    };

    try {
      const resp = await fetch(webAppUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload)
      });

      // Apps Script 正常回應 JSON
      let json = null;
      try {
        json = await resp.json();
      } catch (e) {
        json = { status: 'ok' };
      }

      submission.source = 'cloud';
      if (json && json.imageUrl) {
        submission.cloudImageUrl = json.imageUrl;
      }
      await saveLocalSubmission(submission);

      return {
        ok: true,
        cloudSynced: true,
        submission,
        message: '✅ 已成功上載實驗數據與 PNG 報告到 Google Sheets！'
      };
    } catch (err) {
      // 若瀏覽器因跨網域 redirect 擋住回應，嘗試 no-cors 發送一次確保寫入
      try {
        await fetch(webAppUrl, {
          method: 'POST',
          mode: 'no-cors',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(payload)
        });
        submission.source = 'cloud';
        await saveLocalSubmission(submission);
        return {
          ok: true,
          cloudSynced: true,
          submission,
          message: '✅ 已傳送實驗報告至 Google Sheets（已同步儲存於本機）！'
        };
      } catch (err2) {
        return {
          ok: true,
          cloudSynced: false,
          submission,
          message: '⚠️ 暫時無法連線至 Google Sheets，報告已先安全儲存在本機！'
        };
      }
    }
  }

  /**
   * 教師後台：合併載入 Google Sheets 雲端提交與本機 IndexedDB 提交
   */
  async function fetchAllSubmissions() {
    const localList = await getLocalSubmissions();
    const webAppUrl = getSheetsUrl();
    let cloudList = [];
    let cloudStatus = 'not_configured';

    if (webAppUrl) {
      try {
        const sep = webAppUrl.includes('?') ? '&' : '?';
        const resp = await fetch(`${webAppUrl}${sep}action=list&t=${Date.now()}`);
        const data = await resp.json();
        if (data && Array.isArray(data.submissions)) {
          cloudList = data.submissions.map((item) => ({
            id: item.id || `${item.className}_${item.studentNo}_${item.submittedAt}`,
            className: item.className || '5K',
            studentNo: Number(item.studentNo) || 0,
            records: Array.isArray(item.records) ? item.records : [],
            summary: item.summary || '',
            pngDataUrl: item.imageUrl || item.pngBase64 || '',
            cloudImageUrl: item.imageUrl || '',
            fileId: item.fileId || '',
            submittedAt: item.submittedAt || '',
            displayTime: item.displayTime || item.submittedAt || '',
            source: 'cloud'
          }));
          cloudStatus = 'synced';
        }
      } catch (e) {
        cloudStatus = 'error';
      }
    }

    // 依 id 去重合併（本機有完整 DataURL 時優先保留流暢縮放）
    const map = new Map();
    for (const c of cloudList) {
      map.set(c.id, c);
    }
    for (const l of localList) {
      if (map.has(l.id)) {
        const existing = map.get(l.id);
        map.set(l.id, {
          ...existing,
          pngDataUrl: l.pngDataUrl || existing.pngDataUrl,
          source: 'cloud'
        });
      } else {
        map.set(l.id, l);
      }
    }

    return {
      submissions: Array.from(map.values()),
      cloudStatus,
      cloudCount: cloudList.length,
      localCount: localList.length
    };
  }

  /**
   * 當學校 Google Workspace 網域限制 Drive 縮圖直接載入時，
   * 透過 Apps Script (?action=image&fileId=...) 安全取得 Base64 PNG
   */
  const _cloudImageCache = new Map();
  async function fetchCloudImageDataUrl(fileId) {
    if (!fileId) return '';
    if (_cloudImageCache.has(fileId)) return _cloudImageCache.get(fileId);
    const webAppUrl = getSheetsUrl();
    if (!webAppUrl) return '';
    try {
      const sep = webAppUrl.includes('?') ? '&' : '?';
      const resp = await fetch(`${webAppUrl}${sep}action=image&fileId=${encodeURIComponent(fileId)}`);
      const data = await resp.json();
      if (data && data.status === 'ok' && data.dataUrl) {
        _cloudImageCache.set(fileId, data.dataUrl);
        return data.dataUrl;
      }
    } catch (e) {
      // ignore
    }
    return '';
  }

  initSheetsUrlFromQuery();

  global.CloudStorage = {
    TARGET_SHEET_URL,
    TARGET_DRIVE_FOLDER_URL,
    getSheetsUrl,
    setSheetsUrl,
    getStudentSession,
    setStudentSession,
    loadStudentRecords,
    saveStudentRecords,
    loadStudentSummary,
    saveStudentSummary,
    submitReport,
    saveLocalSubmission,
    deleteLocalSubmission,
    clearLocalSubmissions,
    fetchAllSubmissions,
    fetchCloudImageDataUrl
  };
})(window);
