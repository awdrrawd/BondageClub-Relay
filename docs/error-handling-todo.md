# 錯誤處理審查：待辦項目

審查範圍：`src/`、`scripts/` 內所有 `try/catch`（約 40 處）。

## 結論

- 沒有「catch 後 throw 新 Error 卻遺失 cause」的錯誤包裝。
- 主要問題是**裸 `catch {}` 直接吞掉錯誤、完全沒有日誌**，加上多種失敗被歸成同一個 `network` / `unavailable`，導致真正的錯誤（程式 bug、解析失敗、逾時、快取壞掉）無法從外部分辨。
- 對訪客隱藏 Cloudflare 回應內容是刻意的安全設計（`_monitor.js`），**不需要更改**；只需要在伺服器端日誌留下原因。

## 已在 `fix/surface-swallowed-errors` 處理（低風險：僅加日誌，不改回應內容）

| 檔案 | 處理 |
| --- | --- |
| `worker.js` | 上游 WebSocket 握手失敗／無法連線時記錄路徑、狀態與錯誤名稱 |
| `_monitor.js` | 分析查詢、歷史查詢、快取讀寫失敗都記錄分類後的 reason 與錯誤（不含 token） |
| `_game-links.js` | 目錄更新失敗、備援損毀、探測失敗、快取讀寫失敗記錄日誌；使用者主動中止不記錄 |
| `client.user.js` | `io` 攔截失敗與模式儲存失敗，原本只顯示固定文字，現在補上實際錯誤 |
| `game-links.js` | 載入、探測失敗記錄日誌；儲存表單時 `error.message` 不再被直接當 i18n key（非預期錯誤原本會顯示原始訊息或空白），改為記錄並顯示新增的 `unexpectedError` |
| `monitor/monitor.js` | 空的 `new Error()` 改帶 HTTP 狀態，並記錄失敗原因 |

## 待辦（會改變行為或回應格式，需另外評估）

1. **`_monitor.js` 初始 reason 為 `network`**：逾時、DNS 錯誤與程式例外都被標成 `network`。建議加入 `timeout`，並同步 `monitor.js` 顯示文字與測試。
2. **`_monitor.js` 的 IIFE 在 try 外仍可能拋錯**（`crypto.subtle.digest`、`historyQuery`）：會變成未處理的 500，且 `pending` 狀態需確認被清除。建議包進 try 並回傳 `unavailable`。
3. **`gameLinkStatus` 的 `catch` 把所有錯誤標成 `network`**：`Page too large`、HTMLRewriter 解析錯誤、`new URL` 例外都被誤標。建議新增 `too_large`／`parse` reason，並在 `game-links.js` 的 `serverText` 與 i18n 補對應文字。
4. **`gameLinks` 的 `catch` 合併所有失敗**（HTTP 非 2xx、非 HTML、找不到連結、逾時）：回應只有 `mode`，無法得知原因。建議在回應增加 `reason` 欄位（屬 API 擴充）。
5. **`game-links.js` 的 `readSaved`／`writeSaved` 與載入已存設定的 `catch`**：JSON 損毀或設定無效時靜默改用預設值，使用者不知道自己的設定被丟棄。建議提示使用者。
6. **`client.user.js` 第 32、59 行的 `catch {}`**：讀取模式失敗與網址解析失敗仍靜默。多半合理（退回原版直連），但建議至少 `console.debug` 並補註解。
7. **測試**：目前沒有任何測試驗證錯誤路徑的日誌或分類。建議以 spy `console.warn`／`console.error` 補上：快取丟錯、上游 5xx、逾時、解析失敗、損毀 JSON。
8. **日誌規範**：統一前綴與欄位，確認不輸出 token、帳號 ID、Origin；並確認 Cloudflare 的 observability／日誌保留設定已啟用，否則新增的日誌看不到。

## 審查後判定為合理、不需修改

- `navigationURL`、`refreshTarget`、`officialOrigin`、`canProbe`：用 `try/catch` 做網址驗證，回傳 `null`／`false`，語意明確。
- `boundedText` 的 `reader.cancel().catch(() => {})`：清理動作，失敗無意義。
- `site-i18n.js` 與 `monitor.js` 對 `localStorage` 的 `catch`：已有註解，並可正常降級。
- `_monitor.js` 的 `try/finally`：只負責清除 `pending`，沒有吞錯。
