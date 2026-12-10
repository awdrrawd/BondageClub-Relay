# 錯誤處理與日誌規範

範圍：`src/`、`scripts/` 內所有 `try/catch`。審查結論：

- 沒有「catch 後 throw 新 Error 卻遺失 cause」的錯誤包裝。
- 不使用裸 `catch {}` 吞錯：失敗須記錄，並依原因分類，不把程式 bug、解析失敗、逾時、快取損壞都歸成同一個 `network`／`unavailable`。
- 對訪客隱藏 Cloudflare 回應內容是刻意的安全設計（`_monitor.js`），原因只寫在伺服器端日誌，不需要更改。

## 失敗原因分類

- `reason` 是分類後的原因；API、日誌與前端文字都依它對應，不以錯誤訊息字串猜測。
- `_game-links.js` 的 `ProbeError` 帶明確 `reason`；其他未預期例外一律視為 `internal`（Relay 自身程式錯誤）。只有請求真正送出後的傳輸失敗才算 `network`；逾時（無論在連線或讀取本文時）標為 `timeout`。
- 各 API 的 `reason` 清單見 [入口設計](game-entries.md)（`/api/game-links`、`/api/game-link-status`）；監看頁的顯示文字見 `src/monitor/monitor.js` 的 `reasons`。
- `_monitor.js` 以 `load()` 包住查詢，外層 `.catch` 記錄 error 並回傳 `unavailable`／`internal`（同樣快取 5 分鐘）；`pending` 不會留下 rejected promise，不會出現未處理的 500。
- `game-links.js`（前端）只在 `error.message` 是自家驗證用的 i18n key（`tooMany`、`invalidURL`、`invalidVersion`）時顯示該訊息，其餘例外記錄後顯示 `unexpectedError`。已存設定損毀、形狀不符或內容無效時記錄原因並顯示 `settingsDiscarded`；儲存空間不可用只記錄，不打擾使用者（儲存時本來就會顯示 `saveFailed`）。
- `client.user.js`：讀取模式失敗與無法解析的 `io()` 網址以 `console.debug` 記錄，行為不變（退回原版直連／不攔截）。

## 日誌規範

- 格式：`[scope] event`，第二個參數為單層物件。scope 為 `monitor`、`game-links`、`game-link-status`、`relay`；伺服器端日誌一律經 `src/_log.js` 的 `logIssue`。
- 欄位：`reason`（分類後的原因）、`errorName`、`errorMessage`（截斷至 200 字）；有 `cause` 時加 `causeName`／`causeMessage`；`error` 等級另含 `stack`。
- 等級：預期內的上游問題（逾時、HTTP 錯誤、格式不符）用 `warn`；`internal`（Relay 自身程式錯誤）用 `error`。
- 不得輸出：token、帳號 ID、script 名稱、訪客 Origin、上游原始回應。`gameLinkStatus` 記錄的 `url` 已通過 `canProbe`（僅核准網域，無 query 與帳密）。
- 瀏覽器端（`game-links.js`、`monitor.js`、`client.user.js`）使用 `[Relay]`／`[monitor]`／`[BC Relay Test]` 前綴，不經過 `_log.js`。

## 測試

`tests/error-paths.test.mjs`（並搭配 `game-links`、`relay` 測試）涵蓋逾時、網路失敗、上游 5xx、非 HTML、過大、解析失敗、無連結、損毀備份、快取丟錯、損毀設定與 `internal` 路徑，並驗證日誌不含 token、帳號與 Origin。

## 待辦

1. **確認 Cloudflare 日誌已啟用。** 儲存庫內沒有 `wrangler` 設定，Pages 專案的 observability／日誌保留需在 Cloudflare 管理台確認；未啟用時上述日誌看不到。這項無法在程式碼中處理。
2. **`/api/game-links` 的 `reason` 目前只供診斷。** 頁面狀態列沒有顯示原因；若要顯示，需要另外設計文案。

## 審查後判定為合理、不需修改

- `navigationURL`、`refreshTarget`、`officialOrigin`、`canProbe`、`resolveLocation`：用 `try/catch` 做網址驗證，回傳 `null`／`false`，語意明確。
- `boundedText` 的 `reader.cancel().catch(() => {})`：清理動作，失敗無意義。
- `site-i18n.js` 與 `monitor.js` 對 `localStorage` 的 `catch`：已有註解，並可正常降級。
- `_monitor.js` 的 `try/finally`：只負責清除 `pending`，沒有吞錯。
