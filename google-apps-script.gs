/**
 * =========================================================================
 * 5A8 雲的形成 — Google Sheets & Google Drive 專屬串接腳本 (Apps Script)
 * =========================================================================
 * 已為您預先填妥目標試算表與資料夾 ID：
 *  - Google 試算表 ID：1KVizXLHAxhfVQ42Op3mg7_B44aOaCmH5kAgpyHyovQ0 (分頁 gid: 293124863)
 *  - Google Drive PNG 資料夾 ID：1_8Bjm35ICegefiqbVCc8-kbHRHIl3ltO
 *
 * 部署步驟（只需做一次，約 1 分鐘）：
 *  1. 開啟您的 Google 試算表 → 上方選單「擴充功能」→「Apps Script」。
 *  2. 全選並刪除原本內容，貼上本檔案的全部程式碼，按 Ctrl+S 儲存。
 *  3. 點擊右上角「部署」→「新增部署作業」→ 類型選「網頁應用程式」。
 *  4. 執行身分選「我」，誰可以存取選「所有人」，按「部署」並完成授權。
 *  5. 複製產生的「網頁應用程式網址」（結尾為 /exec），
 *     貼入「5A8 雲的形成」教師後台（密碼 kcobaps1）→「Google Sheets 雲端連線設定」，
 *     或直接發給助手幫您寫入網頁預設值！
 */

const SPREADSHEET_ID = '1KVizXLHAxhfVQ42Op3mg7_B44aOaCmH5kAgpyHyovQ0';
const TARGET_SHEET_GID = 293124863;
const FALLBACK_SHEET_NAME = '學生探究報告';
const DRIVE_FOLDER_ID = '1_8Bjm35ICegefiqbVCc8-kbHRHIl3ltO';

const HEADERS = [
  '紀錄ID',
  '提交時間',
  '班別',
  '學號',
  '記錄筆數',
  '實驗數據JSON',
  '觀察小結',
  'PNG圖片預覽連結',
  'GoogleDrive檔案ID'
];

function getTargetSheet_() {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const allSheets = ss.getSheets();
  let sheet = null;

  // 1. 優先尋找指定 gid=293124863 的工作表分頁
  for (let i = 0; i < allSheets.length; i++) {
    if (allSheets[i].getSheetId() === TARGET_SHEET_GID) {
      sheet = allSheets[i];
      break;
    }
  }

  // 2. 若找不到指定 gid，改用名稱或建立新分頁
  if (!sheet) {
    sheet = ss.getSheetByName(FALLBACK_SHEET_NAME) || ss.insertSheet(FALLBACK_SHEET_NAME);
  }

  // 3. 若第一列是空白，自動補上標題列
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function getTargetFolder_() {
  try {
    return DriveApp.getFolderById(DRIVE_FOLDER_ID);
  } catch (err) {
    // 備援：若資料夾權限異常，自動於根目錄建立備用資料夾
    const folders = DriveApp.getFoldersByName('5A8_雲的形成_學生PNG報告');
    return folders.hasNext() ? folders.next() : DriveApp.createFolder('5A8_雲的形成_學生PNG報告');
  }
}

/**
 * 接收學生網頁提交的數據與 PNG 報告圖片
 */
function doPost(e) {
  try {
    const rawBody = e && e.postData ? e.postData.contents : '{}';
    const data = JSON.parse(rawBody);

    const id = data.id || ('SUB_' + Date.now());
    const className = data.className || '';
    const studentNo = String(data.studentNo || '').padStart(2, '0');
    const displayTime = data.displayTime || Utilities.formatDate(new Date(), 'Asia/Hong_Kong', 'yyyy/MM/dd HH:mm:ss');
    const summary = data.summary || '';
    const records = Array.isArray(data.records) ? data.records : [];
    const pngBase64 = data.pngBase64 || '';

    let imageUrl = '';
    let fileId = '';

    // 1. 將 Base64 PNG 儲存至您指定的 Google Drive 資料夾
    if (pngBase64 && pngBase64.indexOf('base64,') !== -1) {
      const base64Content = pngBase64.split('base64,')[1];
      const bytes = Utilities.base64Decode(base64Content);
      const timeTag = Utilities.formatDate(new Date(), 'Asia/Hong_Kong', 'yyyyMMdd_HHmmss');
      const fileName = `${className}_${studentNo}_雲的形成報告_${timeTag}.png`;
      const blob = Utilities.newBlob(bytes, 'image/png', fileName);

      const folder = getTargetFolder_();
      const file = folder.createFile(blob);
      fileId = file.getId();

      // 嘗試開放檢視連結（兼容學校 Google Workspace 網域限制，不會中斷上載）
      try {
        file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      } catch (shareErr1) {
        try {
          file.setSharing(DriveApp.Access.DOMAIN_WITH_LINK, DriveApp.Permission.VIEW);
        } catch (shareErr2) {
          // 即使網域停用外部共用，教師後台仍可透過 ?action=image 安全讀取
        }
      }

      imageUrl = `https://drive.google.com/thumbnail?id=${fileId}&sz=w1600`;
    }

    // 2. 寫入您指定的 Google 試算表分頁
    const sheet = getTargetSheet_();
    sheet.appendRow([
      id,
      displayTime,
      className,
      Number(data.studentNo) || studentNo,
      records.length,
      JSON.stringify(records),
      summary,
      imageUrl,
      fileId
    ]);

    return ContentService.createTextOutput(
      JSON.stringify({
        status: 'ok',
        id: id,
        imageUrl: imageUrl,
        fileId: fileId
      })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({
        status: 'error',
        message: String(err)
      })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * 供教師後台同步讀取：
 *  - ?action=list（預設）：回傳所有同學提交列表
 *  - ?action=image&fileId=xxx：以 Apps Script 權限讀取 Drive PNG 並回傳 Base64（解決學校網域圖片權限問題）
 */
function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) ? e.parameter.action : 'list';

    if (action === 'image' && e.parameter.fileId) {
      const file = DriveApp.getFileById(e.parameter.fileId);
      const blob = file.getBlob();
      const b64 = Utilities.base64Encode(blob.getBytes());
      const mime = blob.getContentType() || 'image/png';
      return ContentService.createTextOutput(
        JSON.stringify({
          status: 'ok',
          fileId: e.parameter.fileId,
          dataUrl: `data:${mime};base64,${b64}`
        })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    const sheet = getTargetSheet_();
    const values = sheet.getDataRange().getValues();
    const submissions = [];

    for (let i = 1; i < values.length; i++) {
      const row = values[i];
      if (!row[0] && !row[2]) continue;

      let parsedRecords = [];
      try {
        parsedRecords = JSON.parse(row[5] || '[]');
      } catch (err) {
        parsedRecords = [];
      }

      const fileId = String(row[8] || '');
      const imageUrl = String(row[7] || (fileId ? `https://drive.google.com/thumbnail?id=${fileId}&sz=w1600` : ''));

      submissions.push({
        id: String(row[0] || ('ROW_' + i)),
        displayTime: String(row[1] || ''),
        submittedAt: String(row[1] || ''),
        className: String(row[2] || ''),
        studentNo: Number(row[3]) || 0,
        recordCount: Number(row[4]) || parsedRecords.length,
        records: parsedRecords,
        summary: String(row[6] || ''),
        imageUrl: imageUrl,
        fileId: fileId
      });
    }

    return ContentService.createTextOutput(
      JSON.stringify({
        status: 'ok',
        count: submissions.length,
        submissions: submissions
      })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({
        status: 'error',
        message: String(err)
      })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}
