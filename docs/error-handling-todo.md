# 錯誤處理審查

審查範圍：`src/`、`scripts/` 內所有 `try/catch`（約 40 處）。

## 結論

- 沒有「catch 後 throw 新 Error 卻遺失 cause」的錯誤包裝。
- 原先的主要問題是**裸 `catch {}` 直接吞掉錯誤、沒有日誌**，以及多種失敗被歸成同一個 `network` / `unavailable`，真正的錯誤（程式 bug、解析失敗、逾時、快取壞掉）無法從外部分辨。
- 對訪客隱藏 Cloudflare 回應內容是刻意的安全設計（`_monitor.js`），**不需要更改**；原因只寫在伺服器端日誌。

## 已處理

### 第一批（`fix/surface-swallowed-errors`，只加日誌）

| 檔案 | 處理 |
| --- | --- |
| `worker.js` | 上游 WebSocket 握手失敗／無法連線時記錄路徑、狀態與錯誤名稱 |
| `_monitor.js` | 分析查詢、歷史查詢、快取讀寫失敗都記錄分類後的 reason 與錯誤（不含 token） |
| `_game-links.js` | 目錄更新失敗、備援損毀、探測失敗、快取讀寫失敗記錄日誌；使用者主動中止不記錄 |
| `client.user.js` | `io` 攔截失敗與模式儲存失敗，補上實際錯誤 |
| `game-links.js` | 載入、探測失敗記錄日誌；儲存表單時 `error.message` 不再被直接當 i18n key，改為記錄並顯示 `unexpectedError` |
| `monitor/monitor.js` | 空的 `new Error()` 改帶 HTTP 狀態，並記錄失敗原因 |

### 第二批（細分失敗原因、縮小 catch、統一日誌）

| 項目 | 處理 |
| --- | --- |
| `_monitor.js` reason | 起始 reason 改為 `internal`，只有請求真正送出後才是 `network`；逾時（無論在連線或讀取本文時）標為 `timeout`。`monitor.js` 補 `timeout`、`internal` 顯示文字，`network` 不再宣稱「或逾時」 |
| `_monitor.js` 防護 | 原 IIFE 改為 `load()`，外層 `.catch` 記錄 error 並回傳 `unavailable`／`internal`（同樣快取 5 分鐘）；`pending` 不會留下 rejected promise，不再出現未處理的 500。`historyQuery` 移入歷史查詢的 try |
| `gameLinkStatus` | 新增 `ProbeError`（帶明確 `reason`），不再以訊息字串猜原因。`too_large`、`parse`、`network`、`timeout` 各自標示；上游 `Location` 無法解析視為 `redirect`；其他未預期例外標為 `internal` 並以 error 等級記錄 |
| `gameLinks` | 回應新增 `reason`（API 擴充，向下相容，只在使用備援時出現），見 `game-entries.md` |
| `game-links.js` 前端 | `serverText` 補 `network`、`too_large`、`parse`、`internal` 文字（zh／en）。已存設定損毀、形狀不符或內容無效時，記錄原因並顯示 `settingsDiscarded`；儲存空間不可用只記錄，不打擾使用者（儲存時本來就會顯示 `saveFailed`） |
| `client.user.js` | 讀取模式失敗與無法解析的 `io()` 網址改為 `console.debug` 並補註解，行為不變（退回原版直連／不攔截） |
| 日誌規範 | 新增 `src/_log.js`（`logIssue`），全部伺服器端日誌共用，見下節 |
| 測試 | 新增 `tests/error-paths.test.mjs`，並擴充 `game-links`、`relay` 測試：逾時、網路失敗、上游 5xx、非 HTML、過大、解析失敗、無連結、損毀備份、快取丟錯、損毀設定、`internal` 路徑，以及日誌不含 token／帳號／Origin |

## 日誌規範

- 格式：`[scope] event`，第二個參數為單層物件。scope 為 `monitor`、`game-links`、`game-link-status`、`relay`。
- 欄位：`reason`（分類後的原因）、`errorName`、`errorMessage`（截斷至 200 字）；有 `cause` 時加 `causeName`／`causeMessage`；`error` 等級另含 `stack`。
- 等級：預期內的上游問題（逾時、HTTP 錯誤、格式不符）用 `warn`；`internal`（Relay 自身程式錯誤）用 `error`。
- 不得輸出：token、帳號 ID、script 名稱、訪客 Origin、上游原始回應。`gameLinkStatus` 記錄的 `url` 已通過 `canProbe`（僅核准網域，無 query 與帳密）。
- 瀏覽器端（`game-links.js`、`monitor.js`、`client.user.js`）使用 `[Relay]`／`[monitor]`／`[BC Relay Test]` 前綴，不經過 `_log.js`。

## 待辦

1. **確認 Cloudflare 日誌已啟用。** 儲存庫內沒有 `wrangler` 設定，Pages 專案的 observability／日誌保留需在 Cloudflare 管理台確認；未啟用時上述日誌看不到。這項無法在程式碼中處理。
2. **`/api/game-links` 的 `reason` 目前只供診斷。** 頁面狀態列沒有顯示原因；若要顯示，需要另外設計文案。

## 審查後判定為合理、不需修改

- `navigationURL`、`refreshTarget`、`officialOrigin`、`canProbe`、`resolveLocation`：用 `try/catch` 做網址驗證，回傳 `null`／`false`，語意明確。
- `boundedText` 的 `reader.cancel().catch(() => {})`：清理動作，失敗無意義。
- `site-i18n.js` 與 `monitor.js` 對 `localStorage` 的 `catch`：已有註解，並可正常降級。
- `_monitor.js` 的 `try/finally`：只負責清除 `pending`，沒有吞錯。
